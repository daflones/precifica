-- ============================================================================
-- 0005 — MOTOR FINANCEIRO V2
-- Despesas por forma de incidência, metas globais 20%/12%, custo por canal,
-- rateio de fixas por cenário de referência e novo motor de precificação.
-- Tudo aditivo: nenhuma tabela recriada, nenhum preço praticado alterado.
--
-- ROLLBACK das metas (se necessário):
--   update precifica.restaurantes r
--      set meta_lucro_pct = h.valor_anterior
--     from precifica.metas_historico h
--    where h.restaurante_id = r.id and h.campo = 'meta_lucro_pct'
--      and h.origem = 'migration_0005';
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) DESPESAS por forma de incidência + escopo por produto
--    forma: mensal | percentual | por_unidade | por_pedido
--    tipo é preservado (fixa = mensal; demais = variavel) por compatibilidade.
-- ----------------------------------------------------------------------------
alter table precifica.despesas
  add column if not exists forma text not null default 'mensal'
    check (forma in ('mensal','percentual','por_unidade','por_pedido')),
  add column if not exists valor_unidade numeric(14,4) check (valor_unidade is null or valor_unidade >= 0),
  add column if not exists valor_pedido numeric(14,4) check (valor_pedido is null or valor_pedido >= 0),
  add column if not exists produto_id uuid references precifica.produtos(id) on delete cascade;

update precifica.despesas set forma = 'percentual' where tipo = 'variavel';

alter table precifica.despesas
  add constraint despesas_forma_tipo_ck check ((forma = 'mensal') = (tipo = 'fixa'));

create index if not exists despesas_escopo_idx
  on precifica.despesas (restaurante_id, canal_id, produto_id) where ativo;

-- ----------------------------------------------------------------------------
-- 2) FICHA: componente aplicável só a um canal (ex.: embalagem delivery)
-- ----------------------------------------------------------------------------
alter table precifica.ficha_itens
  add column if not exists canal_id uuid references precifica.canais_venda(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 3) METAS GLOBAIS + config do restaurante
--    Decisão do proprietário: M = 20% e Mmin = 12% para TODOS os restaurantes.
--    O valor anterior fica em metas_historico para auditoria/rollback.
-- ----------------------------------------------------------------------------
create table if not exists precifica.metas_historico (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  campo text not null,
  valor_anterior numeric,
  valor_novo numeric,
  origem text not null default 'app',
  alterado_em timestamptz not null default now()
);
alter table precifica.metas_historico enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where policyname = 'metas_historico_tenant') then
    create policy metas_historico_tenant on precifica.metas_historico
      for all to authenticated
      using (restaurante_id in (select precifica.meus_restaurantes()))
      with check (restaurante_id in (select precifica.meus_restaurantes()));
  end if;
end $$;

alter table precifica.restaurantes
  add column if not exists margem_min_pct numeric(7,4) not null default 12,
  add column if not exists cmv_meta_pct numeric(7,4),
  add column if not exists itens_por_pedido numeric(9,2) not null default 1 check (itens_por_pedido > 0);

insert into precifica.metas_historico (restaurante_id, campo, valor_anterior, valor_novo, origem)
  select id, 'meta_lucro_pct', meta_lucro_pct, 20, 'migration_0005'
  from precifica.restaurantes where meta_lucro_pct is distinct from 20;

update precifica.restaurantes set meta_lucro_pct = 20;

-- ----------------------------------------------------------------------------
-- 4) RATEIO DE DESPESAS FIXAS por cenário de referência (cenário principal)
--    f_unitaria = total_fixas x participacao_na_receita / quantidade_projetada
--    Não referencia vw_produtos_precificacao (evita ciclo com o motor).
--    Produtos fora do cenário recebem provisório (df% x preço de referência)
--    marcado como fonte = 'provisorio' — nunca apresentado como validado.
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_rateio_fixas with (security_invoker = true) as
with ref as (
  select id as cenario_id, restaurante_id
  from precifica.cenarios_projecao where principal
), itens as (
  select ci.restaurante_id, ci.produto_id, ci.canal_id, ci.quantidade,
         ci.quantidade * coalesce(ci.preco_simulado, pcp.preco, p.preco_praticado, 0) as receita
  from precifica.cenario_itens ci
  join ref on ref.cenario_id = ci.cenario_id and ref.restaurante_id = ci.restaurante_id
  join precifica.produtos p on p.id = ci.produto_id
  left join precifica.produto_canal_precos pcp
         on pcp.produto_id = ci.produto_id and pcp.canal_id = ci.canal_id
), tot as (
  select restaurante_id, sum(receita) as receita_total from itens group by restaurante_id
)
select i.restaurante_id, i.produto_id, i.canal_id, i.quantidade as qtd_ref,
       i.receita as receita_ref, i.receita / t.receita_total as participacao,
       x.total_despesas_fixas * (i.receita / t.receita_total) / nullif(i.quantidade, 0) as f_unitaria,
       'cenario'::text as fonte
from itens i
join tot t on t.restaurante_id = i.restaurante_id and t.receita_total > 0
join precifica.vw_restaurante_indices x on x.restaurante_id = i.restaurante_id;

-- ----------------------------------------------------------------------------
-- 5) MOTOR — uma linha por produto x canal (canal_id NULL = base/geral)
--    B = C + F + U + K ; t = V + T
--    Pmeta = B/(1-t-M) ; Pmin = B/(1-t-Mmin) ; Peq = B/(1-t) ; Pcmv = C/G
--    Todos arredondados para cima em centavos; cada limite validado sozinho.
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
         coalesce(cc.custo_total, 0) / nullif(p.rendimento_porcoes, 0) as c_direto,
         coalesce(cc.qtd_itens, 0) as qtd_itens,
         coalesce(cc.itens_sem_custo, 0) as itens_sem_custo,
         coalesce(d.u_unidade, 0) as u_unidade,
         coalesce(d.k_pedido, 0) / nullif(r.itens_por_pedido, 0) as k_unidade,
         coalesce(d.v_geral, 0) / 100.0 as v,
         (coalesce(d.t_canal_desp, 0) + coalesce(cv.comissao_pct, 0) + coalesce(cv.taxa_pagamento_pct, 0)) / 100.0 as t,
         coalesce(rf.f_unitaria, x.df_pct * coalesce(p.preco_praticado, 0) / 100.0) as f_unitaria,
         coalesce(rf.fonte, 'provisorio') as rateio_fonte,
         r.meta_lucro_pct / 100.0 as m, r.margem_min_pct / 100.0 as mmin, r.cmv_meta_pct / 100.0 as g,
         coalesce(pcp.preco, p.preco_praticado) as preco_praticado,
         pcp.preco as preco_canal_definido
  from pares pa
  join precifica.produtos p on p.id = pa.produto_id
  join precifica.restaurantes r on r.id = pa.restaurante_id
  join precifica.vw_restaurante_indices x on x.restaurante_id = pa.restaurante_id
  left join precifica.canais_venda cv on cv.id = pa.canal_id
  left join custo_canal cc on cc.produto_id = pa.produto_id and cc.canal_id is not distinct from pa.canal_id
  left join desp d on d.produto_id = pa.produto_id and d.canal_id is not distinct from pa.canal_id
  left join precifica.produto_canal_precos pcp on pcp.produto_id = pa.produto_id and pcp.canal_id = pa.canal_id
  left join precifica.vw_rateio_fixas rf on rf.produto_id = pa.produto_id and rf.canal_id is not distinct from pa.canal_id
)
select c.*,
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
       (1 - c.v - c.t - c.mmin <= 0) as meta_inviavel
from calc c;

-- Psugerido = max(Pmeta, Pcmv) e resultados no preço praticado do canal
create or replace view precifica.vw_produto_motor_calc with (security_invoker = true) as
select m.*,
       case when m.meta_inviavel or m.config_invalida then null
            when m.p_meta is not null or m.p_cmv is not null
            then greatest(coalesce(m.p_meta, 0), coalesce(m.p_cmv, 0))
       end as p_sugerido,
       m.b + coalesce(m.preco_praticado, 0) * m.taxa_pct_total as custo_total_no_preco,
       coalesce(m.preco_praticado, 0) - m.c_direto - m.u_unidade - m.k_unidade
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as mc,
       coalesce(m.preco_praticado, 0) - m.b
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as lucro_estimado
from precifica.vw_produto_motor m;

-- ----------------------------------------------------------------------------
-- 6) vw_produtos_precificacao reflete o motor no canal base (canal_id NULL).
--    Mesmas colunas/ordem de antes; colunas novas apenas ao final.
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_produtos_precificacao with (security_invoker = true) as
select p.id as produto_id, p.restaurante_id, p.categoria_id, p.nome, p.rendimento_porcoes,
       p.preco_praticado, p.ativo,
       coalesce(m.qtd_itens, 0) as qtd_itens,
       coalesce(m.c_direto, 0) * nullif(p.rendimento_porcoes, 0) as custo_total,
       m.c_direto as custo_porcao,
       m.v * 100 as dv_pct,
       coalesce(x.df_pct, 0) as df_pct,
       m.m * 100 as lucro_pct,
       (m.v + m.t + m.m) * 100 as soma_pct,
       m.p_sugerido as preco_sugerido,
       case when m.c_direto > 0 then m.p_sugerido / m.c_direto end as markup,
       case when coalesce(p.preco_praticado, 0) > 0 and m.c_direto > 0
            then m.c_direto / p.preco_praticado * 100 end as cmv_pct,
       m.mc as margem_contribuicao,
       m.lucro_estimado as lucro_liquido_unit,
       case when coalesce(p.preco_praticado, 0) > 0 then m.mc / p.preco_praticado * 100 end as margem_contribuicao_pct,
       case when coalesce(p.preco_praticado, 0) > 0 then m.lucro_estimado / p.preco_praticado * 100 end as lucro_liquido_pct,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_sugerido is not null
            then greatest(0, (1 - m.p_sugerido / p.preco_praticado) * 100) end as desconto_max_seguro_pct,
       case
         when coalesce(m.qtd_itens, 0) = 0 then 'sem_ficha'
         when m.itens_sem_custo > 0 then 'dados_incompletos'
         when coalesce(p.preco_praticado, 0) <= 0 then 'sem_preco'
         when m.meta_inviavel or m.config_invalida then 'inviavel'
         when m.p_min is not null and p.preco_praticado < m.p_min then 'abaixo_minimo'
         when m.p_meta is not null and p.preco_praticado < m.p_meta then 'abaixo_meta'
         else 'ok'
       end as status,
       -- colunas novas do motor
       m.p_meta as preco_meta, m.p_min as preco_minimo, m.p_eq as preco_equilibrio, m.p_cmv,
       m.b as custo_base, m.f_unitaria, m.u_unidade, m.k_unidade,
       m.rateio_fonte, m.itens_sem_custo,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_min is not null
            then greatest(0, (1 - m.p_min / p.preco_praticado) * 100) end as desconto_min_pct
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;

-- ----------------------------------------------------------------------------
-- 7) PROJEÇÃO: custo por canal + despesas U/K por unidade + taxa do canal.
--    Fixas continuam deduzidas uma única vez em vw_cenarios_resumo.
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_cenario_itens_calc with (security_invoker = true) as
select l.*, (l.receita - l.cmv - l.despesas_variaveis) as margem_contribuicao
from (
  select ci.id as cenario_item_id, ci.restaurante_id, ci.cenario_id, ci.produto_id,
         pr.nome as produto_nome, ci.canal_id, ci.quantidade,
         coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0) as preco,
         ci.quantidade * coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0) as receita,
         ci.quantidade * coalesce(m.c_direto, pr.custo_porcao, 0) as cmv,
         ci.quantidade * coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0)
           * (coalesce(m.v, 0) + coalesce(m.t, 0))
         + ci.quantidade * (coalesce(m.u_unidade, 0) + coalesce(m.k_unidade, 0)) as despesas_variaveis
  from precifica.cenario_itens ci
  join precifica.vw_produtos_precificacao pr on pr.produto_id = ci.produto_id
  left join precifica.vw_produto_motor m on m.produto_id = ci.produto_id and m.canal_id is not distinct from ci.canal_id
  left join precifica.produto_canal_precos pcp on pcp.produto_id = ci.produto_id and pcp.canal_id = ci.canal_id
) l;

-- ----------------------------------------------------------------------------
-- 8) Dashboard: novos status contados corretamente
-- ----------------------------------------------------------------------------
create or replace view precifica.vw_dashboard_kpis with (security_invoker = true) as
select r.id as restaurante_id,
       count(p.produto_id) as qtd_produtos,
       count(*) filter (where p.status in ('abaixo_meta','abaixo_minimo')) as produtos_abaixo_meta,
       count(*) filter (where p.status in ('sem_ficha','sem_preco','dados_incompletos','inviavel')) as produtos_incompletos,
       avg(p.cmv_pct) filter (where p.status in ('ok','abaixo_meta')) as cmv_medio_pct,
       avg(p.margem_contribuicao_pct) filter (where p.status in ('ok','abaixo_meta')) as margem_media_pct,
       (select cr.lucro_estimado from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as lucro_estimado_principal,
       (select cr.ponto_equilibrio from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as ponto_equilibrio_principal
from precifica.restaurantes r
left join precifica.vw_produtos_precificacao p on p.restaurante_id = r.id and p.ativo
group by r.id;

-- ----------------------------------------------------------------------------
-- 9) preco_sugerido_canal agora usa o motor (max(Pmeta, Pcmv) do canal)
-- ----------------------------------------------------------------------------
create or replace function precifica.preco_sugerido_canal(p_produto uuid, p_canal uuid)
returns numeric language sql stable as $$
  select m.p_sugerido
  from precifica.vw_produto_motor_calc m
  where m.produto_id = p_produto and m.canal_id = p_canal
$$;
