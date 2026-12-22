-- ============================================================================
-- 0006 — OUTROS CUSTOS por produto + PONTO DE EQUILÍBRIO operacional
-- Aditiva: nada recriado, nenhum preço praticado alterado.
--
-- Outros custos (embalagem, descartável, brinde, outro) entram em C do canal
-- quando restaurantes.outros_custos_no_cmv = true (premissa padrão §3.2/§3.7);
-- se false, entram como custo direto fora do CMV (soma em U do canal).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) TABELAS
-- ----------------------------------------------------------------------------
create table if not exists precifica.produto_outros_custos (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  produto_id uuid not null references precifica.produtos(id) on delete cascade,
  nome text not null,
  categoria text not null default 'outro' check (categoria in ('embalagem','descartavel','brinde','outro')),
  insumo_id uuid references precifica.insumos(id) on delete set null,
  quantidade numeric(14,6),
  valor_unitario numeric(14,4) check (valor_unitario is null or valor_unitario >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (insumo_id is not null or valor_unitario is not null)
);

-- N:N — sem linha = aplica a TODOS os canais
create table if not exists precifica.produto_outros_custos_canais (
  outro_custo_id uuid not null references precifica.produto_outros_custos(id) on delete cascade,
  canal_id uuid not null references precifica.canais_venda(id) on delete cascade,
  primary key (outro_custo_id, canal_id)
);

alter table precifica.produto_outros_custos enable row level security;
alter table precifica.produto_outros_custos_canais enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where policyname = 'produto_outros_custos_tenant') then
    create policy produto_outros_custos_tenant on precifica.produto_outros_custos
      for all to authenticated
      using (restaurante_id in (select precifica.meus_restaurantes()))
      with check (restaurante_id in (select precifica.meus_restaurantes()));
  end if;
  if not exists (select 1 from pg_policies where policyname = 'produto_outros_custos_canais_tenant') then
    create policy produto_outros_custos_canais_tenant on precifica.produto_outros_custos_canais
      for all to authenticated
      using (exists (select 1 from precifica.produto_outros_custos o
                     where o.id = outro_custo_id
                       and o.restaurante_id in (select precifica.meus_restaurantes())))
      with check (exists (select 1 from precifica.produto_outros_custos o
                     where o.id = outro_custo_id
                       and o.restaurante_id in (select precifica.meus_restaurantes())));
  end if;
end $$;

-- Validação de tenant: insumo e produto do outro custo; canal da junção no mesmo restaurante
create or replace function precifica.validar_outro_custo_tenant()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.insumo_id is not null and not exists (
    select 1 from precifica.insumos i where i.id = new.insumo_id and i.restaurante_id = new.restaurante_id
  ) then
    raise exception 'Insumo não pertence ao restaurante';
  end if;
  if not exists (
    select 1 from precifica.produtos p where p.id = new.produto_id and p.restaurante_id = new.restaurante_id
  ) then
    raise exception 'Produto não pertence ao restaurante';
  end if;
  return new;
end $$;

drop trigger if exists outros_custos_tenant_trg on precifica.produto_outros_custos;
create trigger outros_custos_tenant_trg before insert or update on precifica.produto_outros_custos
  for each row execute function precifica.validar_outro_custo_tenant();

create or replace function precifica.validar_outro_custo_canal()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1
    from precifica.produto_outros_custos o
    join precifica.canais_venda c on c.id = new.canal_id and c.restaurante_id = o.restaurante_id
    where o.id = new.outro_custo_id
  ) then
    raise exception 'Canal não pertence ao restaurante do custo';
  end if;
  return new;
end $$;

drop trigger if exists outros_custos_canais_trg on precifica.produto_outros_custos_canais;
create trigger outros_custos_canais_trg before insert or update on precifica.produto_outros_custos_canais
  for each row execute function precifica.validar_outro_custo_canal();

-- ----------------------------------------------------------------------------
-- 2) FLAG de decisão §3.7: outros custos no CMV (padrão true = como a ficha)
-- ----------------------------------------------------------------------------
alter table precifica.restaurantes
  add column if not exists outros_custos_no_cmv boolean not null default true;

-- ----------------------------------------------------------------------------
-- 3) MOTOR: C do canal inclui outros custos aplicáveis + PE por item
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_produto_motor with (security_invoker = true) as
with pares as (
  select p.id as produto_id, p.restaurante_id, cast(null as uuid) as canal_id
  from precifica.produtos p
  union all
  select p.id, p.restaurante_id, c.id
  from precifica.produtos p
  join precifica.canais_venda c on c.restaurante_id = p.restaurante_id and c.ativo
),
custo_canal as (
  select pa.produto_id, pa.canal_id,
         sum(fi.quantidade * case
               when fi.insumo_id is not null then coalesce(i.custo_unitario, 0)
               else coalesce(precifica.custo_unitario_pre_preparo(fi.pre_preparo_id), 0)
             end) as custo_total,
         count(*) as qtd_itens,
         count(*) filter (where coalesce(case
               when fi.insumo_id is not null then i.custo_unitario
               else precifica.custo_unitario_pre_preparo(fi.pre_preparo_id)
             end, 0) <= 0) as itens_sem_custo
  from pares pa
  join precifica.ficha_itens fi on fi.produto_id = pa.produto_id
        and (fi.canal_id is null or fi.canal_id = pa.canal_id)
  left join precifica.insumos i on i.id = fi.insumo_id
  group by pa.produto_id, pa.canal_id
),
outros as (
  select pa.produto_id, pa.canal_id,
         sum(case when po.insumo_id is not null
                  then coalesce(i.custo_unitario, 0) * coalesce(po.quantidade, 1)
                  else coalesce(po.valor_unitario, 0) end
              * (po.insumo_id is null or not exists (
                  select 1 from precifica.ficha_itens fi
                  where fi.produto_id = pa.produto_id and fi.insumo_id = po.insumo_id
                    and (fi.canal_id is null or fi.canal_id = pa.canal_id)))::int) as custo_total,
         count(*) as qtd,
         count(*) filter (where case when po.insumo_id is not null
                  then coalesce(i.custo_unitario, 0) * coalesce(po.quantidade, 1)
                  else coalesce(po.valor_unitario, 0) end <= 0) as sem_custo,
         count(*) filter (where po.insumo_id is not null and exists (
                  select 1 from precifica.ficha_itens fi
                  where fi.produto_id = pa.produto_id and fi.insumo_id = po.insumo_id
                    and (fi.canal_id is null or fi.canal_id = pa.canal_id))) as duplicados
  from pares pa
  join precifica.produto_outros_custos po
    on po.produto_id = pa.produto_id and po.ativo
   and (not exists (select 1 from precifica.produto_outros_custos_canais pc where pc.outro_custo_id = po.id)
        or exists (select 1 from precifica.produto_outros_custos_canais pc
                    where pc.outro_custo_id = po.id and pc.canal_id = pa.canal_id))
  left join precifica.insumos i on i.id = po.insumo_id
  group by pa.produto_id, pa.canal_id
),
desp as (
  select pa.produto_id, pa.canal_id,
         coalesce(sum(d.valor_unidade) filter (where d.forma = 'por_unidade'), 0) as u_unidade,
         coalesce(sum(d.valor_pedido) filter (where d.forma = 'por_pedido'), 0) as k_pedido,
         coalesce(sum(d.percentual) filter (where d.forma = 'percentual' and d.canal_id is null), 0) as v_geral,
         coalesce(sum(d.percentual) filter (where d.forma = 'percentual' and d.canal_id is not null), 0) as t_canal_desp
  from pares pa
  join precifica.despesas d
    on d.restaurante_id = pa.restaurante_id
   and d.ativo
   and (d.canal_id is null or d.canal_id = pa.canal_id)
   and (d.produto_id is null or d.produto_id = pa.produto_id)
  group by pa.produto_id, pa.canal_id
),
calc as (
  select pa.produto_id, pa.canal_id, pa.restaurante_id,
         p.nome, p.rendimento_porcoes, p.preco_praticado as preco_base, p.ativo, p.categoria_id,
         cv.nome as canal_nome,
         (coalesce(cc.custo_total, 0) / nullif(p.rendimento_porcoes, 0)
           + case when r.outros_custos_no_cmv then coalesce(oc.custo_total, 0) else 0 end) as c_direto,
         coalesce(cc.qtd_itens, 0) as qtd_itens,
         coalesce(cc.itens_sem_custo, 0) + coalesce(oc.sem_custo, 0) as itens_sem_custo,
         coalesce(d.u_unidade, 0)
           + case when r.outros_custos_no_cmv then 0 else coalesce(oc.custo_total, 0) end as u_unidade,
         coalesce(d.k_pedido, 0) / nullif(r.itens_por_pedido, 0) as k_unidade,
         coalesce(d.v_geral, 0) / 100.0 as v,
         (coalesce(d.t_canal_desp, 0) + coalesce(cv.comissao_pct, 0) + coalesce(cv.taxa_pagamento_pct, 0)) / 100.0 as t,
         coalesce(rf.f_unitaria, x.df_pct * coalesce(p.preco_praticado, 0) / 100.0) as f_unitaria,
         coalesce(rf.fonte, 'provisorio') as rateio_fonte,
         r.meta_lucro_pct / 100.0 as m, r.margem_min_pct / 100.0 as mmin, r.cmv_meta_pct / 100.0 as g,
         coalesce(pcp.preco, p.preco_praticado) as preco_praticado,
         pcp.preco as preco_canal_definido,
         coalesce(oc.custo_total, 0) as outros_custos_unit,
         coalesce(oc.qtd, 0) as outros_custos_qtd,
         coalesce(oc.duplicados, 0) > 0 as outros_custos_dup,
         rf.qtd_ref,
         case when coalesce(pcp.preco, p.preco_praticado, 0) > 0
              then x.faturamento_medio_mensal / coalesce(pcp.preco, p.preco_praticado) end as q_ref_implicita
  from pares pa
  join precifica.produtos p on p.id = pa.produto_id
  join precifica.restaurantes r on r.id = pa.restaurante_id
  join precifica.vw_restaurante_indices x on x.restaurante_id = pa.restaurante_id
  left join precifica.canais_venda cv on cv.id = pa.canal_id
  left join custo_canal cc on cc.produto_id = pa.produto_id and cc.canal_id is not distinct from pa.canal_id
  left join outros oc on oc.produto_id = pa.produto_id and oc.canal_id is not distinct from pa.canal_id
  left join desp d on d.produto_id = pa.produto_id and d.canal_id is not distinct from pa.canal_id
  left join precifica.produto_canal_precos pcp on pcp.produto_id = pa.produto_id and pcp.canal_id = pa.canal_id
  left join precifica.vw_rateio_fixas rf on rf.produto_id = pa.produto_id and rf.canal_id is not distinct from pa.canal_id
)
select c.produto_id, c.canal_id, c.restaurante_id, c.nome, c.rendimento_porcoes, c.preco_base,
       c.ativo, c.categoria_id, c.canal_nome, c.c_direto, c.qtd_itens, c.itens_sem_custo,
       c.u_unidade, c.k_unidade, c.v, c.t, c.f_unitaria, c.rateio_fonte,
       c.m, c.mmin, c.g, c.preco_praticado, c.preco_canal_definido,
       c.c_direto + c.f_unitaria + c.u_unidade + c.k_unidade as b,
       c.v + c.t as taxa_pct_total,
       case when 1 - c.v - c.t - c.m > 0
            then ceil((c.c_direto + c.f_unitaria + c.u_unidade + c.k_unidade)
                      / (1 - c.v - c.t - c.m) * 100) / 100 end as p_meta,
       case when 1 - c.v - c.t - c.mmin > 0
            then ceil((c.c_direto + c.f_unitaria + c.u_unidade + c.k_unidade)
                      / (1 - c.v - c.t - c.mmin) * 100) / 100 end as p_min,
       case when 1 - c.v - c.t > 0
            then ceil((c.c_direto + c.f_unitaria + c.u_unidade + c.k_unidade)
                      / (1 - c.v - c.t) * 100) / 100 end as p_eq,
       case when c.g > 0 and c.c_direto > 0 then ceil(c.c_direto / c.g * 100) / 100 end as p_cmv,
       (c.mmin > c.m or c.mmin <= 0) as config_invalida,
       (1 - c.v - c.t - c.mmin <= 0) as meta_inviavel,
       c.outros_custos_unit, c.outros_custos_qtd, c.outros_custos_dup,
       c.qtd_ref, c.q_ref_implicita
from calc c;

create or replace view precifica.vw_produto_motor_calc with (security_invoker = true) as
select m.produto_id, m.canal_id, m.restaurante_id, m.nome, m.rendimento_porcoes, m.preco_base,
       m.ativo, m.categoria_id, m.canal_nome, m.c_direto, m.qtd_itens, m.itens_sem_custo,
       m.u_unidade, m.k_unidade, m.v, m.t, m.f_unitaria, m.rateio_fonte,
       m.m, m.mmin, m.g, m.preco_praticado, m.preco_canal_definido,
       m.b, m.taxa_pct_total, m.p_meta, m.p_min, m.p_eq, m.p_cmv, m.config_invalida, m.meta_inviavel,
       case when m.meta_inviavel or m.config_invalida then null
            when m.p_meta is not null or m.p_cmv is not null
            then greatest(coalesce(m.p_meta, 0), coalesce(m.p_cmv, 0))
       end as p_sugerido,
       m.b + coalesce(m.preco_praticado, 0) * m.taxa_pct_total as custo_total_no_preco,
       coalesce(m.preco_praticado, 0) - m.c_direto - m.u_unidade - m.k_unidade
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as mc,
       coalesce(m.preco_praticado, 0) - m.b
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as lucro_estimado,
       -- ponto de equilíbrio do item: fixas atribuídas no cenário / MC unitária
       coalesce(m.qtd_ref, m.q_ref_implicita) as q_ref,
       case when m.preco_praticado is not null
                 and m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                     - m.preco_praticado * m.taxa_pct_total > 0
            then ceil(m.f_unitaria * coalesce(m.qtd_ref, m.q_ref_implicita)
                 / (m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                    - m.preco_praticado * m.taxa_pct_total))
       end as pe_unidades_mes,
       m.outros_custos_unit, m.outros_custos_qtd, m.outros_custos_dup,
       m.qtd_ref as q_ref_cenario, m.q_ref_implicita
from precifica.vw_produto_motor m;

-- ----------------------------------------------------------------------------
-- 4) RESUMO DO CENÁRIO: PE do restaurante, margem de segurança, metas
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_cenarios_resumo with (security_invoker = true) as
select c.id as cenario_id, c.restaurante_id, c.nome, c.principal,
       coalesce(sum(l.receita), 0) as receita,
       coalesce(sum(l.cmv), 0) as cmv,
       coalesce(sum(l.despesas_variaveis), 0) as despesas_variaveis,
       coalesce(sum(l.margem_contribuicao), 0) as margem_contribuicao,
       coalesce(x.total_despesas_fixas, 0) as despesas_fixas,
       coalesce(sum(l.margem_contribuicao), 0) - coalesce(x.total_despesas_fixas, 0) as lucro_estimado,
       case when sum(l.receita) > 0
            then (sum(l.margem_contribuicao) - coalesce(x.total_despesas_fixas, 0)) / sum(l.receita) * 100 end as margem_liquida_pct,
       case when sum(l.receita) > 0 and sum(l.margem_contribuicao) > 0
            then coalesce(x.total_despesas_fixas, 0) / (sum(l.margem_contribuicao) / sum(l.receita)) end as ponto_equilibrio,
       case when sum(l.receita) > 0
            then sum(l.margem_contribuicao) / sum(l.receita) end as mc_ponderada,
       case when sum(l.receita) > 0 and sum(l.margem_contribuicao) > 0
            then (sum(l.receita) - coalesce(x.total_despesas_fixas, 0) / (sum(l.margem_contribuicao) / sum(l.receita)))
                 / sum(l.receita) * 100 end as margem_seguranca_pct,
       case when sum(l.receita) > 0 and sum(l.margem_contribuicao) / sum(l.receita) > r.meta_lucro_pct / 100.0
            then coalesce(x.total_despesas_fixas, 0) / (sum(l.margem_contribuicao) / sum(l.receita) - r.meta_lucro_pct / 100.0) end as receita_meta_lucro,
       case when sum(l.receita) > 0 and sum(l.margem_contribuicao) / sum(l.receita) > r.margem_min_pct / 100.0
            then coalesce(x.total_despesas_fixas, 0) / (sum(l.margem_contribuicao) / sum(l.receita) - r.margem_min_pct / 100.0) end as receita_meta_min
from precifica.cenarios_projecao c
join precifica.restaurantes r on r.id = c.restaurante_id
left join precifica.vw_cenario_itens_calc l on l.cenario_id = c.id
left join precifica.vw_restaurante_indices x on x.restaurante_id = c.restaurante_id
group by c.id, c.restaurante_id, c.nome, c.principal, x.total_despesas_fixas, r.meta_lucro_pct, r.margem_min_pct;
