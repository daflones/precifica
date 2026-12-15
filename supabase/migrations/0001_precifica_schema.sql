-- Precifica - schema aplicado no projeto Supabase compartilhado (SeekerAi)
-- em schema dedicado 'precifica' para nao afetar as tabelas do SeekerAi.

create schema if not exists precifica;

grant usage on schema precifica to anon, authenticated, service_role;

alter default privileges in schema precifica grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema precifica grant execute on functions to authenticated, service_role;
alter default privileges in schema precifica grant usage, select on sequences to authenticated, service_role;

-- ============================================================================
-- PRECIFICA - Schema para Supabase (PostgreSQL 15+)
-- ----------------------------------------------------------------------------
-- COMO USAR: cole TODO este arquivo no SQL Editor do Supabase e execute uma vez
-- em um projeto novo/vazio.
--
-- CONVENCOES
--  * Multi-tenant: toda tabela de negocio tem restaurante_id + RLS ativado.
--  * Percentuais sao guardados em "pontos percentuais" (12.5 = 12,5%).
--  * Dinheiro em numeric (nunca float).
--  * Quantidades de ficha tecnica ficam SEMPRE na unidade de uso do insumo
--    (g, ml ou un) ou na unidade de rendimento do pre-preparo. A tela pode
--    exibir kg/L e converter (veja converter_quantidade()).
--  * Fator de correcao (FC) = peso bruto / peso limpo (>= 1). Ex.: 1 kg de file
--    rende 0,8 kg limpo => FC = 1,25. Custo de uso = (preco / qtd) x FC.
--  * Despesas variaveis cadastradas sao percentuais globais; a comissao do canal
--    de venda (iFood etc.) e adicional e usada so no preco por canal e na projecao.
-- ============================================================================

create extension if not exists pg_trgm with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. FUNCOES UTILITARIAS
-- ----------------------------------------------------------------------------
create or replace function precifica.set_atualizado_em()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

-- Converte quantidades entre unidades compativeis (g/kg, ml/l). Retorna NULL se incompativel.
create or replace function precifica.converter_quantidade(p_qtd numeric, p_de text, p_para text)
returns numeric language sql immutable as $$
  select case
    when lower(trim(p_de)) = lower(trim(p_para)) then p_qtd
    when lower(trim(p_de)) = 'kg' and lower(trim(p_para)) = 'g'  then p_qtd * 1000
    when lower(trim(p_de)) = 'g'  and lower(trim(p_para)) = 'kg' then p_qtd / 1000
    when lower(trim(p_de)) = 'l'  and lower(trim(p_para)) = 'ml' then p_qtd * 1000
    when lower(trim(p_de)) = 'ml' and lower(trim(p_para)) = 'l'  then p_qtd / 1000
    else null
  end
$$;

-- ----------------------------------------------------------------------------
-- 2. RESTAURANTES E ACESSO
-- ----------------------------------------------------------------------------
create table precifica.restaurantes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cnpj text,
  faturamento_medio_mensal numeric(14,2) not null default 0 check (faturamento_medio_mensal >= 0),
  meta_lucro_pct numeric(7,4) not null default 15 check (meta_lucro_pct >= 0 and meta_lucro_pct < 100),
  dias_alerta_insumo_desatualizado int not null default 30 check (dias_alerta_insumo_desatualizado > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table precifica.membros (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null default 'editor' check (papel in ('dono','admin','editor','leitor')),
  criado_em timestamptz not null default now(),
  unique (restaurante_id, user_id)
);
create index membros_user_idx on precifica.membros (user_id);

-- Restaurantes aos quais o usuario logado pertence (usada em todas as policies de RLS)
create or replace function precifica.meus_restaurantes()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select restaurante_id from precifica.membros where user_id = auth.uid()
$$;

-- ----------------------------------------------------------------------------
-- 3. CADASTROS BASE
-- ----------------------------------------------------------------------------
create table precifica.categorias (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  tipo text not null check (tipo in ('produto','insumo')),
  nome text not null,
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  unique (restaurante_id, tipo, nome)
);

create table precifica.fornecedores (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  cnpj text,
  contato text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index fornecedores_cnpj_uq on precifica.fornecedores (restaurante_id, cnpj) where cnpj is not null;

-- ----------------------------------------------------------------------------
-- 4. INSUMOS
-- ----------------------------------------------------------------------------
create table precifica.insumos (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  categoria_id uuid references precifica.categorias(id) on delete set null,
  fornecedor_id uuid references precifica.fornecedores(id) on delete set null,
  unidade_compra text not null default 'un',                 -- ex.: caixa, saco, kg, un (texto livre)
  unidade_uso text not null default 'un' check (unidade_uso in ('g','ml','un')),
  qtd_por_embalagem numeric(14,4) not null default 1 check (qtd_por_embalagem > 0), -- em unidade_uso
  preco_compra numeric(14,4) not null default 0 check (preco_compra >= 0),          -- preco de 1 unidade_compra
  fator_correcao numeric(6,3) not null default 1 check (fator_correcao >= 1),
  custo_unitario numeric(14,6) generated always as (preco_compra / qtd_por_embalagem * fator_correcao) stored,
  preco_atualizado_em timestamptz not null default now(),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index insumos_rest_nome_idx on precifica.insumos (restaurante_id, nome);
create index insumos_nome_trgm_idx on precifica.insumos using gin (nome extensions.gin_trgm_ops);

-- ----------------------------------------------------------------------------
-- 5. PRE-PREPAROS
-- ----------------------------------------------------------------------------
create table precifica.pre_preparos (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  descricao text,
  unidade_rendimento text not null default 'g' check (unidade_rendimento in ('g','ml','un')),
  rendimento_qtd numeric(14,4) not null default 1 check (rendimento_qtd > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table precifica.pre_preparo_itens (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  pre_preparo_id uuid not null references precifica.pre_preparos(id) on delete cascade,
  insumo_id uuid references precifica.insumos(id) on delete restrict,
  sub_pre_preparo_id uuid references precifica.pre_preparos(id) on delete restrict,
  quantidade numeric(14,4) not null default 0 check (quantidade >= 0),
  ordem int not null default 0,
  check (num_nonnulls(insumo_id, sub_pre_preparo_id) = 1)
);
create index pp_itens_pp_idx on precifica.pre_preparo_itens (pre_preparo_id);
create index pp_itens_insumo_idx on precifica.pre_preparo_itens (insumo_id);
create index pp_itens_sub_idx on precifica.pre_preparo_itens (sub_pre_preparo_id);

-- Impede ciclos (pre-preparo que contem ele mesmo, direta ou indiretamente)
create or replace function precifica.trg_pre_preparo_itens_ciclo()
returns trigger language plpgsql as $$
begin
  if new.sub_pre_preparo_id is null then
    return new;
  end if;
  if new.sub_pre_preparo_id = new.pre_preparo_id then
    raise exception 'Um pré-preparo não pode conter ele mesmo';
  end if;
  if exists (
    with recursive filhos as (
      select sub_pre_preparo_id as id
      from precifica.pre_preparo_itens
      where pre_preparo_id = new.sub_pre_preparo_id and sub_pre_preparo_id is not null
      union
      select i.sub_pre_preparo_id
      from precifica.pre_preparo_itens i
      join filhos f on i.pre_preparo_id = f.id
      where i.sub_pre_preparo_id is not null
    )
    select 1 from filhos where id = new.pre_preparo_id
  ) then
    raise exception 'Referência circular entre pré-preparos';
  end if;
  return new;
end $$;

create trigger pre_preparo_itens_ciclo
  before insert or update on precifica.pre_preparo_itens
  for each row execute function precifica.trg_pre_preparo_itens_ciclo();

-- Custo em cascata: insumo -> pre-preparo -> pre-preparo -> produto
create or replace function precifica.custo_total_pre_preparo(p_id uuid)
returns numeric language plpgsql stable as $$
declare
  v_total numeric;
begin
  select coalesce(sum(
           it.quantidade * case
             when it.insumo_id is not null then i.custo_unitario
             else precifica.custo_unitario_pre_preparo(it.sub_pre_preparo_id)
           end), 0)
    into v_total
    from precifica.pre_preparo_itens it
    left join precifica.insumos i on i.id = it.insumo_id
   where it.pre_preparo_id = p_id;
  return v_total;
end $$;

create or replace function precifica.custo_unitario_pre_preparo(p_id uuid)
returns numeric language sql stable as $$
  select precifica.custo_total_pre_preparo(p_id)
         / nullif((select rendimento_qtd from precifica.pre_preparos where id = p_id), 0)
$$;

-- ----------------------------------------------------------------------------
-- 6. PRODUTOS E FICHA TECNICA
-- ----------------------------------------------------------------------------
create table precifica.produtos (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  categoria_id uuid references precifica.categorias(id) on delete set null,
  nome text not null,
  descricao text,
  rendimento_porcoes numeric(10,2) not null default 1 check (rendimento_porcoes > 0),
  preco_praticado numeric(14,2) check (preco_praticado is null or preco_praticado >= 0),
  meta_lucro_pct numeric(7,4) check (meta_lucro_pct is null or (meta_lucro_pct >= 0 and meta_lucro_pct < 100)), -- sobrescreve a meta do restaurante
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index produtos_rest_cat_idx on precifica.produtos (restaurante_id, categoria_id);

create table precifica.ficha_itens (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  produto_id uuid not null references precifica.produtos(id) on delete cascade,
  insumo_id uuid references precifica.insumos(id) on delete restrict,
  pre_preparo_id uuid references precifica.pre_preparos(id) on delete restrict,
  quantidade numeric(14,4) not null default 0 check (quantidade >= 0),
  ordem int not null default 0,
  check (num_nonnulls(insumo_id, pre_preparo_id) = 1)
);
create index ficha_produto_idx on precifica.ficha_itens (produto_id);
create index ficha_insumo_idx on precifica.ficha_itens (insumo_id);
create index ficha_pp_idx on precifica.ficha_itens (pre_preparo_id);

-- ----------------------------------------------------------------------------
-- 7. DESPESAS E CANAIS DE VENDA
-- ----------------------------------------------------------------------------
create table precifica.despesas (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  tipo text not null check (tipo in ('fixa','variavel')),
  categoria text,                                                   -- aluguel, folha, energia, imposto, taxa de cartao...
  valor numeric(14,2) check (valor is null or valor >= 0),          -- fixa: R$ por mes
  percentual numeric(7,4) check (percentual is null or (percentual >= 0 and percentual < 100)), -- variavel: % do faturamento
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check ((tipo = 'fixa' and valor is not null) or (tipo = 'variavel' and percentual is not null))
);
create index despesas_rest_tipo_idx on precifica.despesas (restaurante_id, tipo);

create table precifica.canais_venda (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  comissao_pct numeric(7,4) not null default 0 check (comissao_pct >= 0 and comissao_pct < 100),
  taxa_pagamento_pct numeric(7,4) not null default 0 check (taxa_pagamento_pct >= 0 and taxa_pagamento_pct < 100),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (restaurante_id, nome)
);

-- ----------------------------------------------------------------------------
-- 8. IMPORTACOES (rascunho + revisao)
-- ----------------------------------------------------------------------------
create table precifica.importacoes (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  tipo text not null check (tipo in ('nota_fiscal','ficha_produto','ficha_preparo')),
  formato text not null check (formato in ('xml','imagem','pdf','texto')),
  arquivo_path text,                 -- caminho no bucket "importacoes": {restaurante_id}/{arquivo}
  arquivo_hash text,
  texto_original text,               -- quando o formato e texto
  status text not null default 'processando'
    check (status in ('processando','em_revisao','confirmada','descartada','erro')),
  erro_msg text,
  -- cabecalho de nota fiscal
  fornecedor_id uuid references precifica.fornecedores(id) on delete set null,
  fornecedor_nome text,
  fornecedor_cnpj text,
  numero_nota text,
  chave_acesso text,
  data_emissao date,
  valor_total numeric(14,2),
  -- cabecalho de ficha: {"nome","categoria","categoria_id","rendimento","unidade_rendimento"}
  cabecalho jsonb,
  dados_extraidos jsonb,             -- resposta bruta da IA / parser (auditoria)
  resultado_id uuid,                 -- produto ou pre-preparo criado na confirmacao
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  confirmado_em timestamptz
);
create index importacoes_rest_status_idx on precifica.importacoes (restaurante_id, tipo, status);
create unique index importacoes_chave_uq on precifica.importacoes (restaurante_id, chave_acesso)
  where chave_acesso is not null and status in ('processando','em_revisao','confirmada');

create table precifica.importacao_itens (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  importacao_id uuid not null references precifica.importacoes(id) on delete cascade,
  ordem int not null default 0,
  descricao_original text not null,  -- nota: descricao do item; ficha: nome do ingrediente
  codigo_fornecedor text,
  quantidade numeric(14,4),
  unidade text,                      -- nota: unidade de compra; ficha: unidade do ingrediente
  valor_unitario numeric(14,4),      -- nota: preco por unidade de compra
  valor_total numeric(14,4),
  qtd_por_embalagem numeric(14,4),   -- nota: quantidade em unidade de uso por unidade de compra
  insumo_id uuid references precifica.insumos(id) on delete set null,       -- vinculo proposto/escolhido
  pre_preparo_id uuid references precifica.pre_preparos(id) on delete set null, -- so em fichas
  acao text not null default 'vincular' check (acao in ('vincular','criar','ignorar')),
  status_linha text not null default 'atencao' check (status_linha in ('vinculado','atencao','novo')),
  confianca numeric(4,3),
  dados_novo_insumo jsonb,           -- {"nome","categoria_id","unidade_compra","unidade_uso","qtd_por_embalagem","fator_correcao"}
  criado_em timestamptz not null default now(),
  check (num_nonnulls(insumo_id, pre_preparo_id) <= 1)
);
create index imp_itens_imp_idx on precifica.importacao_itens (importacao_id);

-- Memoria de vinculos "codigo do fornecedor X = insumo Y"
create table precifica.fornecedor_de_para (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  fornecedor_id uuid not null references precifica.fornecedores(id) on delete cascade,
  codigo_fornecedor text not null,
  descricao_fornecedor text,
  insumo_id uuid not null references precifica.insumos(id) on delete cascade,
  qtd_por_embalagem numeric(14,4),
  criado_em timestamptz not null default now(),
  unique (restaurante_id, fornecedor_id, codigo_fornecedor)
);

-- ----------------------------------------------------------------------------
-- 9. HISTORICO DE PRECOS DE INSUMOS (preenchido por trigger)
-- ----------------------------------------------------------------------------
create table precifica.insumo_precos_historico (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  insumo_id uuid not null references precifica.insumos(id) on delete cascade,
  data date not null default current_date,
  preco_compra numeric(14,4) not null,
  qtd_por_embalagem numeric(14,4) not null,
  fator_correcao numeric(6,3) not null,
  custo_unitario numeric(14,6) not null,
  fornecedor_id uuid references precifica.fornecedores(id) on delete set null,
  origem text not null default 'manual' check (origem in ('manual','nota','inicial')),
  importacao_id uuid references precifica.importacoes(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index preco_hist_insumo_idx on precifica.insumo_precos_historico (insumo_id, criado_em desc);

create or replace function precifica.trg_insumos_before()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  if tg_op = 'INSERT' then
    new.preco_atualizado_em := now();
  else
    if new.preco_compra is distinct from old.preco_compra
       or new.qtd_por_embalagem is distinct from old.qtd_por_embalagem then
      new.preco_atualizado_em := now();
    end if;
  end if;
  return new;
end $$;

create or replace function precifica.trg_insumos_historico()
returns trigger language plpgsql as $$
declare
  v_origem text;
  v_imp uuid;
begin
  if tg_op = 'INSERT' then
    if new.preco_compra = 0 then
      return new;
    end if;
  else
    if new.preco_compra is not distinct from old.preco_compra
       and new.qtd_por_embalagem is not distinct from old.qtd_por_embalagem
       and new.fator_correcao is not distinct from old.fator_correcao then
      return new;
    end if;
  end if;

  v_origem := coalesce(nullif(current_setting('app.origem_preco', true), ''), 'manual');
  v_imp := nullif(current_setting('app.importacao_id', true), '')::uuid;

  insert into precifica.insumo_precos_historico
    (restaurante_id, insumo_id, preco_compra, qtd_por_embalagem, fator_correcao, custo_unitario,
     fornecedor_id, origem, importacao_id)
  values
    (new.restaurante_id, new.id, new.preco_compra, new.qtd_por_embalagem, new.fator_correcao,
     new.custo_unitario, new.fornecedor_id, v_origem, v_imp);
  return new;
end $$;

create trigger insumos_before
  before insert or update on precifica.insumos
  for each row execute function precifica.trg_insumos_before();

create trigger insumos_historico
  after insert or update on precifica.insumos
  for each row execute function precifica.trg_insumos_historico();

-- ----------------------------------------------------------------------------
-- 10. PROJECAO DE FATURAMENTO
-- ----------------------------------------------------------------------------
create table precifica.cenarios_projecao (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  nome text not null,
  observacao text,
  principal boolean not null default false,
  canal_padrao_id uuid references precifica.canais_venda(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index cenario_principal_uq on precifica.cenarios_projecao (restaurante_id) where principal;

create table precifica.cenario_itens (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  cenario_id uuid not null references precifica.cenarios_projecao(id) on delete cascade,
  produto_id uuid not null references precifica.produtos(id) on delete cascade,
  canal_id uuid references precifica.canais_venda(id) on delete set null,
  quantidade numeric(14,2) not null default 0 check (quantidade >= 0),
  preco_simulado numeric(14,2) check (preco_simulado is null or preco_simulado >= 0), -- NULL = usa o preco praticado
  criado_em timestamptz not null default now()
);
create index cenario_itens_cenario_idx on precifica.cenario_itens (cenario_id);

-- ----------------------------------------------------------------------------
-- 11. TRIGGERS DE atualizado_em
-- ----------------------------------------------------------------------------
do $do$
declare t text;
begin
  foreach t in array array['restaurantes','fornecedores','pre_preparos','produtos','despesas','cenarios_projecao'] loop
    execute format(
      'create trigger %1$I_atualizado_em before update on precifica.%1$I
         for each row execute function precifica.set_atualizado_em()', t);
  end loop;
end $do$;

-- ----------------------------------------------------------------------------
-- 12. VIEWS DE CALCULO (security_invoker => respeitam o RLS do usuario)
-- ----------------------------------------------------------------------------

-- Indices de rateio do restaurante: DF%, DV% e markup base
create or replace view precifica.vw_restaurante_indices with (security_invoker = true) as
select x.*,
       case when (x.dv_pct + x.df_pct + x.meta_lucro_pct) < 100
            then 100.0 / (100 - (x.dv_pct + x.df_pct + x.meta_lucro_pct)) end as markup_base
from (
  select r.id as restaurante_id,
         r.faturamento_medio_mensal,
         r.meta_lucro_pct,
         coalesce(f.total, 0) as total_despesas_fixas,
         case when r.faturamento_medio_mensal > 0
              then coalesce(f.total, 0) / r.faturamento_medio_mensal * 100 else 0 end as df_pct,
         coalesce(v.total, 0) as dv_pct
  from precifica.restaurantes r
  left join (select restaurante_id, sum(valor) as total
               from precifica.despesas where tipo = 'fixa' and ativo group by restaurante_id) f
         on f.restaurante_id = r.id
  left join (select restaurante_id, sum(percentual) as total
               from precifica.despesas where tipo = 'variavel' and ativo group by restaurante_id) v
         on v.restaurante_id = r.id
) x;

-- Custo e indicadores de preco por produto (por porcao)
create or replace view precifica.vw_produtos_precificacao with (security_invoker = true) as
with base as (
  select p.id as produto_id, p.restaurante_id, p.categoria_id, p.nome, p.rendimento_porcoes,
         p.preco_praticado, p.ativo,
         coalesce(c.qtd_itens, 0) as qtd_itens,
         coalesce(c.custo_total, 0) as custo_total,
         coalesce(c.custo_total, 0) / nullif(p.rendimento_porcoes, 0) as custo_porcao,
         coalesce(x.dv_pct, 0) as dv_pct,
         coalesce(x.df_pct, 0) as df_pct,
         coalesce(p.meta_lucro_pct, x.meta_lucro_pct, 0) as lucro_pct
  from precifica.produtos p
  left join lateral (
    select count(*) as qtd_itens,
           sum(fi.quantidade * case
                 when fi.insumo_id is not null then i.custo_unitario
                 else precifica.custo_unitario_pre_preparo(fi.pre_preparo_id)
               end) as custo_total
    from precifica.ficha_itens fi
    left join precifica.insumos i on i.id = fi.insumo_id
    where fi.produto_id = p.id
  ) c on true
  left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id
), calc as (
  select b.*, (b.dv_pct + b.df_pct + b.lucro_pct) as soma_pct from base b
), preco as (
  select c.*,
         case when c.soma_pct < 100 then c.custo_porcao / (1 - c.soma_pct / 100) end as preco_sugerido,
         case when c.soma_pct < 100 then 100.0 / (100 - c.soma_pct) end as markup,
         case when coalesce(c.preco_praticado, 0) > 0
              then c.custo_porcao / c.preco_praticado * 100 end as cmv_pct,
         case when coalesce(c.preco_praticado, 0) > 0
              then c.preco_praticado - c.custo_porcao - c.preco_praticado * c.dv_pct / 100 end as margem_contribuicao,
         case when coalesce(c.preco_praticado, 0) > 0
              then c.preco_praticado - c.custo_porcao - c.preco_praticado * (c.dv_pct + c.df_pct) / 100 end as lucro_liquido_unit
  from calc c
)
select p.*,
       case when p.preco_praticado > 0 then p.margem_contribuicao / p.preco_praticado * 100 end as margem_contribuicao_pct,
       case when p.preco_praticado > 0 then p.lucro_liquido_unit / p.preco_praticado * 100 end as lucro_liquido_pct,
       case when p.preco_praticado > 0 and p.preco_sugerido is not null
            then greatest(0, (1 - p.preco_sugerido / p.preco_praticado) * 100) end as desconto_max_seguro_pct,
       case
         when p.qtd_itens = 0 then 'sem_ficha'
         when coalesce(p.preco_praticado, 0) <= 0 then 'sem_preco'
         when p.lucro_liquido_unit / p.preco_praticado * 100 < p.lucro_pct then 'abaixo_meta'
         else 'ok'
       end as status
from preco p;

-- Custo de cada pre-preparo
create or replace view precifica.vw_pre_preparos_custo with (security_invoker = true) as
select pp.id as pre_preparo_id, pp.restaurante_id, pp.nome, pp.unidade_rendimento, pp.rendimento_qtd,
       precifica.custo_total_pre_preparo(pp.id) as custo_total,
       precifica.custo_unitario_pre_preparo(pp.id) as custo_unitario
from precifica.pre_preparos pp;

-- Variacao do ultimo preco de cada insumo (compara com o registro anterior do historico)
create or replace view precifica.vw_insumos_variacao with (security_invoker = true) as
select i.id as insumo_id, i.restaurante_id, i.nome, i.custo_unitario, i.preco_atualizado_em,
       h.custo_anterior,
       case when h.custo_anterior > 0
            then (i.custo_unitario - h.custo_anterior) / h.custo_anterior * 100 end as variacao_pct
from precifica.insumos i
left join lateral (
  select ph.custo_unitario as custo_anterior
  from precifica.insumo_precos_historico ph
  where ph.insumo_id = i.id
  order by ph.criado_em desc
  limit 1 offset 1
) h on true;

-- Insumos sem atualizacao de preco alem do prazo configurado
create or replace view precifica.vw_insumos_desatualizados with (security_invoker = true) as
select i.id as insumo_id, i.restaurante_id, i.nome, i.preco_atualizado_em,
       extract(day from now() - i.preco_atualizado_em)::int as dias_sem_atualizar
from precifica.insumos i
join precifica.restaurantes r on r.id = i.restaurante_id
where i.ativo and i.preco_atualizado_em < now() - make_interval(days => r.dias_alerta_insumo_desatualizado);

-- Quantos produtos sao afetados por um insumo (direto ou via pre-preparos)
create or replace function precifica.produtos_afetados_por_insumo(p_insumo uuid)
returns int language sql stable as $$
  with recursive pps as (
    select pre_preparo_id from precifica.pre_preparo_itens where insumo_id = p_insumo
    union
    select i.pre_preparo_id
    from precifica.pre_preparo_itens i
    join pps on i.sub_pre_preparo_id = pps.pre_preparo_id
  )
  select count(distinct produto_id)::int
  from precifica.ficha_itens
  where insumo_id = p_insumo
     or pre_preparo_id in (select pre_preparo_id from pps)
$$;

-- Preco sugerido considerando a comissao/taxa de um canal de venda
create or replace function precifica.preco_sugerido_canal(p_produto uuid, p_canal uuid)
returns numeric language sql stable as $$
  select case
           when v.soma_pct + c.comissao_pct + c.taxa_pagamento_pct < 100
           then v.custo_porcao / (1 - (v.soma_pct + c.comissao_pct + c.taxa_pagamento_pct) / 100)
         end
  from precifica.vw_produtos_precificacao v, precifica.canais_venda c
  where v.produto_id = p_produto and c.id = p_canal
$$;

-- Insumos parecidos com um texto (usado na tela de revisao para sugerir vinculos)
create or replace function precifica.buscar_insumos_similares(p_restaurante uuid, p_texto text, p_limite int default 5)
returns table (insumo_id uuid, nome text, score real) language sql stable as $$
  select i.id, i.nome, extensions.similarity(i.nome, p_texto)
  from precifica.insumos i
  where i.restaurante_id = p_restaurante and i.ativo
  order by 3 desc
  limit p_limite
$$;

-- Projecao: calculo por linha
create or replace view precifica.vw_cenario_itens_calc with (security_invoker = true) as
select l.*, (l.receita - l.cmv - l.despesas_variaveis) as margem_contribuicao
from (
  select ci.id as cenario_item_id, ci.restaurante_id, ci.cenario_id, ci.produto_id,
         pr.nome as produto_nome, ci.canal_id, ci.quantidade,
         coalesce(ci.preco_simulado, pr.preco_praticado, 0) as preco,
         ci.quantidade * coalesce(ci.preco_simulado, pr.preco_praticado, 0) as receita,
         ci.quantidade * coalesce(pr.custo_porcao, 0) as cmv,
         ci.quantidade * coalesce(ci.preco_simulado, pr.preco_praticado, 0)
           * (pr.dv_pct + coalesce(cv.comissao_pct, 0) + coalesce(cv.taxa_pagamento_pct, 0)) / 100 as despesas_variaveis
  from precifica.cenario_itens ci
  join precifica.vw_produtos_precificacao pr on pr.produto_id = ci.produto_id
  left join precifica.canais_venda cv on cv.id = ci.canal_id
) l;

-- Projecao: totais por cenario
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
            then coalesce(x.total_despesas_fixas, 0) / (sum(l.margem_contribuicao) / sum(l.receita)) end as ponto_equilibrio
from precifica.cenarios_projecao c
left join precifica.vw_cenario_itens_calc l on l.cenario_id = c.id
left join precifica.vw_restaurante_indices x on x.restaurante_id = c.restaurante_id
group by c.id, c.restaurante_id, c.nome, c.principal, x.total_despesas_fixas;

-- KPIs do Dashboard (media simples; use o cenario principal para ponderar quando houver)
create or replace view precifica.vw_dashboard_kpis with (security_invoker = true) as
select r.id as restaurante_id,
       count(p.produto_id) as qtd_produtos,
       count(*) filter (where p.status = 'abaixo_meta') as produtos_abaixo_meta,
       count(*) filter (where p.status in ('sem_ficha','sem_preco')) as produtos_incompletos,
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
-- 13. FUNCOES (RPC) DO APP
-- ----------------------------------------------------------------------------

-- Onboarding: cria o restaurante, vincula o usuario como dono e semeia padroes
create or replace function precifica.criar_restaurante(p_nome text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  insert into precifica.restaurantes (nome) values (p_nome) returning id into v_id;
  insert into precifica.membros (restaurante_id, user_id, papel) values (v_id, auth.uid(), 'dono');
  insert into precifica.canais_venda (restaurante_id, nome) values
    (v_id, 'Salão'), (v_id, 'Delivery próprio'), (v_id, 'iFood');
  insert into precifica.categorias (restaurante_id, tipo, nome, ordem) values
    (v_id, 'produto', 'Entradas', 1), (v_id, 'produto', 'Pratos principais', 2),
    (v_id, 'produto', 'Sobremesas', 3), (v_id, 'produto', 'Bebidas', 4),
    (v_id, 'insumo', 'Carnes', 1), (v_id, 'insumo', 'Hortifruti', 2),
    (v_id, 'insumo', 'Laticínios', 3), (v_id, 'insumo', 'Mercearia', 4),
    (v_id, 'insumo', 'Bebidas', 5), (v_id, 'insumo', 'Embalagens', 6);
  return v_id;
end $$;

-- Confirma a revisao de uma NOTA FISCAL: cria insumos novos, atualiza custos,
-- grava historico (via trigger) e memoriza vinculos fornecedor -> insumo.
create or replace function precifica.confirmar_importacao_nota(p_importacao_id uuid)
returns jsonb language plpgsql as $$
declare
  v_imp precifica.importacoes%rowtype;
  v_item record;
  v_insumo_id uuid;
  v_forn_id uuid;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  select * into v_imp from precifica.importacoes where id = p_importacao_id for update;
  if not found then
    raise exception 'Importação não encontrada';
  end if;
  if v_imp.tipo <> 'nota_fiscal' then
    raise exception 'Esta importação não é uma nota fiscal';
  end if;
  if v_imp.status <> 'em_revisao' then
    raise exception 'A importação não está em revisão (status: %)', v_imp.status;
  end if;

  v_forn_id := v_imp.fornecedor_id;
  if v_forn_id is null and coalesce(v_imp.fornecedor_nome, '') <> '' then
    if v_imp.fornecedor_cnpj is not null then
      select id into v_forn_id from precifica.fornecedores
       where restaurante_id = v_imp.restaurante_id and cnpj = v_imp.fornecedor_cnpj;
    end if;
    if v_forn_id is null then
      insert into precifica.fornecedores (restaurante_id, nome, cnpj)
      values (v_imp.restaurante_id, v_imp.fornecedor_nome, v_imp.fornecedor_cnpj)
      returning id into v_forn_id;
    end if;
  end if;

  perform set_config('app.origem_preco', 'nota', true);
  perform set_config('app.importacao_id', p_importacao_id::text, true);

  for v_item in
    select * from precifica.importacao_itens
     where importacao_id = p_importacao_id and acao <> 'ignorar'
     order by ordem
  loop
    v_insumo_id := v_item.insumo_id;

    if v_item.acao = 'criar' then
      insert into precifica.insumos
        (restaurante_id, nome, categoria_id, fornecedor_id, unidade_compra, unidade_uso,
         qtd_por_embalagem, preco_compra, fator_correcao)
      values
        (v_imp.restaurante_id,
         coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
         nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
         v_forn_id,
         coalesce(v_item.dados_novo_insumo->>'unidade_compra', v_item.unidade, 'un'),
         coalesce(v_item.dados_novo_insumo->>'unidade_uso', 'un'),
         coalesce(v_item.qtd_por_embalagem, nullif(v_item.dados_novo_insumo->>'qtd_por_embalagem', '')::numeric, 1),
         coalesce(v_item.valor_unitario, 0),
         coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1))
      returning id into v_insumo_id;
      update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
      v_criados := v_criados + 1;
    elsif v_insumo_id is not null and v_item.valor_unitario is not null then
      update precifica.insumos
         set preco_compra = v_item.valor_unitario,
             qtd_por_embalagem = coalesce(v_item.qtd_por_embalagem, qtd_por_embalagem),
             fornecedor_id = coalesce(v_forn_id, fornecedor_id)
       where id = v_insumo_id;
      v_atualizados := v_atualizados + 1;
    end if;

    if v_forn_id is not null and v_item.codigo_fornecedor is not null and v_insumo_id is not null then
      insert into precifica.fornecedor_de_para
        (restaurante_id, fornecedor_id, codigo_fornecedor, descricao_fornecedor, insumo_id, qtd_por_embalagem)
      values
        (v_imp.restaurante_id, v_forn_id, v_item.codigo_fornecedor, v_item.descricao_original,
         v_insumo_id, v_item.qtd_por_embalagem)
      on conflict (restaurante_id, fornecedor_id, codigo_fornecedor)
      do update set insumo_id = excluded.insumo_id,
                    descricao_fornecedor = excluded.descricao_fornecedor,
                    qtd_por_embalagem = coalesce(excluded.qtd_por_embalagem, precifica.fornecedor_de_para.qtd_por_embalagem);
    end if;
  end loop;

  update precifica.importacoes
     set status = 'confirmada', confirmado_em = now(), fornecedor_id = v_forn_id
   where id = p_importacao_id;

  return jsonb_build_object('insumos_criados', v_criados, 'insumos_atualizados', v_atualizados);
end $$;

-- Confirma a revisao de uma FICHA (produto ou pre-preparo)
create or replace function precifica.confirmar_importacao_ficha(p_importacao_id uuid)
returns jsonb language plpgsql as $$
declare
  v_imp precifica.importacoes%rowtype;
  v_item record;
  v_nome text;
  v_cat_id uuid;
  v_dono_id uuid;
  v_insumo_id uuid;
  v_un text;
  v_qtd numeric;
  v_ordem int := 0;
  v_criados int := 0;
begin
  select * into v_imp from precifica.importacoes where id = p_importacao_id for update;
  if not found then
    raise exception 'Importação não encontrada';
  end if;
  if v_imp.tipo not in ('ficha_produto','ficha_preparo') then
    raise exception 'Esta importação não é uma ficha técnica';
  end if;
  if v_imp.status <> 'em_revisao' then
    raise exception 'A importação não está em revisão (status: %)', v_imp.status;
  end if;

  v_nome := coalesce(nullif(trim(v_imp.cabecalho->>'nome'), ''), 'Sem nome');

  if v_imp.tipo = 'ficha_produto' then
    v_cat_id := nullif(v_imp.cabecalho->>'categoria_id', '')::uuid;
    if v_cat_id is null and nullif(trim(v_imp.cabecalho->>'categoria'), '') is not null then
      select id into v_cat_id from precifica.categorias
       where restaurante_id = v_imp.restaurante_id and tipo = 'produto'
         and lower(nome) = lower(trim(v_imp.cabecalho->>'categoria'));
      if v_cat_id is null then
        insert into precifica.categorias (restaurante_id, tipo, nome)
        values (v_imp.restaurante_id, 'produto', trim(v_imp.cabecalho->>'categoria'))
        returning id into v_cat_id;
      end if;
    end if;
    insert into precifica.produtos (restaurante_id, categoria_id, nome, rendimento_porcoes)
    values (v_imp.restaurante_id, v_cat_id, v_nome,
            coalesce(nullif(v_imp.cabecalho->>'rendimento', '')::numeric, 1))
    returning id into v_dono_id;
  else
    insert into precifica.pre_preparos (restaurante_id, nome, unidade_rendimento, rendimento_qtd)
    values (v_imp.restaurante_id, v_nome,
            coalesce(nullif(v_imp.cabecalho->>'unidade_rendimento', ''), 'g'),
            coalesce(nullif(v_imp.cabecalho->>'rendimento', '')::numeric, 1))
    returning id into v_dono_id;
  end if;

  for v_item in
    select * from precifica.importacao_itens
     where importacao_id = p_importacao_id and acao <> 'ignorar'
     order by ordem
  loop
    v_insumo_id := v_item.insumo_id;

    if v_item.acao = 'criar' and v_item.pre_preparo_id is null then
      insert into precifica.insumos
        (restaurante_id, nome, categoria_id, unidade_compra, unidade_uso, qtd_por_embalagem, preco_compra, fator_correcao)
      values
        (v_imp.restaurante_id,
         coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
         nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
         coalesce(v_item.dados_novo_insumo->>'unidade_uso',
                  case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                       when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
         coalesce(v_item.dados_novo_insumo->>'unidade_uso',
                  case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                       when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
         1, 0,
         coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1))
      returning id into v_insumo_id;
      update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
      v_criados := v_criados + 1;
    end if;

    if v_insumo_id is null and v_item.pre_preparo_id is null then
      continue;
    end if;

    if v_insumo_id is not null then
      select unidade_uso into v_un from precifica.insumos where id = v_insumo_id;
    else
      select unidade_rendimento into v_un from precifica.pre_preparos where id = v_item.pre_preparo_id;
    end if;
    v_qtd := coalesce(precifica.converter_quantidade(v_item.quantidade, v_item.unidade, v_un),
                      v_item.quantidade, 0);
    v_ordem := v_ordem + 1;

    if v_imp.tipo = 'ficha_produto' then
      insert into precifica.ficha_itens (restaurante_id, produto_id, insumo_id, pre_preparo_id, quantidade, ordem)
      values (v_imp.restaurante_id, v_dono_id, v_insumo_id, v_item.pre_preparo_id, v_qtd, v_ordem);
    else
      insert into precifica.pre_preparo_itens (restaurante_id, pre_preparo_id, insumo_id, sub_pre_preparo_id, quantidade, ordem)
      values (v_imp.restaurante_id, v_dono_id, v_insumo_id, v_item.pre_preparo_id, v_qtd, v_ordem);
    end if;
  end loop;

  update precifica.importacoes
     set status = 'confirmada', confirmado_em = now(), resultado_id = v_dono_id
   where id = p_importacao_id;

  return jsonb_build_object('id', v_dono_id, 'tipo', v_imp.tipo, 'itens', v_ordem, 'insumos_criados', v_criados);
end $$;

-- ----------------------------------------------------------------------------
-- 14. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
alter table precifica.restaurantes enable row level security;
alter table precifica.membros enable row level security;

create policy restaurantes_select on precifica.restaurantes
  for select to authenticated using (id in (select precifica.meus_restaurantes()));
create policy restaurantes_update on precifica.restaurantes
  for update to authenticated
  using (id in (select precifica.meus_restaurantes()))
  with check (id in (select precifica.meus_restaurantes()));

create policy membros_select on precifica.membros
  for select to authenticated using (restaurante_id in (select precifica.meus_restaurantes()));

do $do$
declare t text;
begin
  foreach t in array array[
    'categorias','fornecedores','insumos','insumo_precos_historico','pre_preparos','pre_preparo_itens',
    'produtos','ficha_itens','despesas','canais_venda','importacoes','importacao_itens',
    'fornecedor_de_para','cenarios_projecao','cenario_itens'
  ] loop
    execute format('alter table precifica.%I enable row level security', t);
    execute format(
      'create policy "%1$s_tenant" on precifica.%1$I for all to authenticated
         using (restaurante_id in (select precifica.meus_restaurantes()))
         with check (restaurante_id in (select precifica.meus_restaurantes()))', t);
  end loop;
end $do$;

-- ----------------------------------------------------------------------------
-- 15. STORAGE (bucket privado para notas e fichas) + REALTIME
--     Convencao de caminho: {restaurante_id}/{nome-do-arquivo}
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('importacoes', 'importacoes', false)
on conflict (id) do nothing;

create policy importacoes_storage_tenant on storage.objects
  for all to authenticated
  using (bucket_id = 'importacoes'
         and (storage.foldername(name))[1] in (select r::text from precifica.meus_restaurantes() r))
  with check (bucket_id = 'importacoes'
         and (storage.foldername(name))[1] in (select r::text from precifica.meus_restaurantes() r));

do $do$
begin
  alter publication supabase_realtime add table precifica.importacoes;
exception when others then
  raise notice 'Nao foi possivel adicionar importacoes ao Realtime: %', sqlerrm;
end $do$;

-- ----------------------------------------------------------------------------
-- 16. PERMISSOES
-- ----------------------------------------------------------------------------
revoke all on all tables in schema precifica from anon;
revoke execute on all functions in schema precifica from public, anon;
grant execute on all functions in schema precifica to authenticated, service_role;

-- FIM

grant select, insert, update, delete on all tables in schema precifica to authenticated, service_role;
grant execute on all functions in schema precifica to authenticated, service_role;
