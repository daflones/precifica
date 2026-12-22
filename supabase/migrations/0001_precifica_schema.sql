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
create extension if not exists unaccent with schema extensions;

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

-- Normaliza nome p/ comparacao e deduplicacao: trim + lower + sem acento.
create or replace function precifica.norm_nome(p text) returns text
language sql immutable parallel safe as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, lower(btrim(coalesce(p, ''))))
$$;

-- Trigger: forca "Primeira letra maiuscula" no campo nome.
create or replace function precifica.capitalizar_nome()
returns trigger language plpgsql as $$
begin
  if new.nome is not null then
    new.nome := upper(left(btrim(new.nome), 1)) || lower(substr(btrim(new.nome), 2));
  end if;
  return new;
end $$;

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
  tipo text not null check (tipo in ('produto','insumo','despesa')),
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
  unidade_uso text not null default 'un' check (unidade_uso in ('kg','g','l','ml','un')), -- migration 0013: +kg,l
  qtd_por_embalagem numeric(14,4) not null default 1 check (qtd_por_embalagem > 0), -- em unidade_uso
  preco_compra numeric(14,4) not null default 0 check (preco_compra >= 0),          -- preco de 1 unidade_compra
  fator_correcao numeric(6,3) not null default 1 check (fator_correcao >= 1),
  custo_unitario numeric(14,6) generated always as (preco_compra / qtd_por_embalagem * fator_correcao) stored,
  preco_atualizado_em timestamptz not null default now(),
  ativo boolean not null default true,
  sem_custo boolean not null default false,               -- migration 0017: insumo grátis (água, gelo) não conta como "sem custo"
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index insumos_rest_nome_idx on precifica.insumos (restaurante_id, nome);
create index insumos_nome_trgm_idx on precifica.insumos using gin (nome extensions.gin_trgm_ops);
-- Nunca duplicar insumo ativo com mesmo nome (normalizado: trim+lower+sem acento)
create unique index insumos_rest_nome_norm_uq
  on precifica.insumos (restaurante_id, precifica.norm_nome(nome)) where ativo;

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
  tipo text not null default 'prato' check (tipo in ('prato','bebida','drink')),
  custo_manual numeric(14,4) check (custo_manual is null or custo_manual >= 0), -- migration 0018: custo direto sem ficha (bebidas)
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
  categoria_id uuid references precifica.categorias(id) on delete set null,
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

-- Despesa atrelada a um canal (variavel: soma na taxa do canal; fixa: etiqueta)
alter table precifica.despesas
  add column canal_id uuid references precifica.canais_venda(id) on delete set null;

-- Preco praticado especifico de um produto num canal de venda (ex.: iFood)
create table precifica.produto_canal_precos (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  produto_id uuid not null references precifica.produtos(id) on delete cascade,
  canal_id uuid not null references precifica.canais_venda(id) on delete cascade,
  preco numeric(14,2) check (preco >= 0),
  vende boolean not null default true,                   -- migration 0017: false = produto não vendido neste canal
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (produto_id, canal_id)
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
  tipo_produto text check (tipo_produto is null or tipo_produto in ('prato','bebida','drink')), -- ficha_produto vira drink/bebida quando pedido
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

-- Ao trocar unidade_uso, reescala quantidades em ficha_itens/pre_preparo_itens
-- (guardadas em unidade_uso). Mudanca de familia (g->un) usa a embalagem como
-- ponte: "1 un = 175 g" faz 175 g na ficha virar 1 un.
create or replace function precifica.reescala_qtd_insumo()
returns trigger language plpgsql as $$
declare
  v_fator numeric;
begin
  if new.unidade_uso is distinct from old.unidade_uso then
    if new.qtd_por_embalagem is not distinct from old.qtd_por_embalagem then
      new.qtd_por_embalagem := coalesce(
        precifica.converter_quantidade(old.qtd_por_embalagem, old.unidade_uso, new.unidade_uso),
        new.qtd_por_embalagem);
    end if;
    v_fator := null;
    if old.unidade_compra in ('kg','g','l','ml','un') and old.qtd_por_embalagem > 0 then
      v_fator := precifica.converter_quantidade(1, old.unidade_compra, new.unidade_uso)
                 / old.qtd_por_embalagem;
    end if;
    update precifica.ficha_itens fi
       set quantidade = coalesce(
             precifica.converter_quantidade(fi.quantidade, old.unidade_uso, new.unidade_uso),
             fi.quantidade * v_fator,
             fi.quantidade)
     where fi.insumo_id = new.id;
    update precifica.pre_preparo_itens pi
       set quantidade = coalesce(
             precifica.converter_quantidade(pi.quantidade, old.unidade_uso, new.unidade_uso),
             pi.quantidade * v_fator,
             pi.quantidade)
     where pi.insumo_id = new.id;
  end if;
  return new;
end $$;

create trigger trg_reescala_qtd_insumo
  before update of unidade_uso on precifica.insumos
  for each row execute function precifica.reescala_qtd_insumo();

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
  -- Capitalizacao padrao de nomes em todo o app
  foreach t in array array['insumos','pre_preparos','produtos','categorias','despesas'] loop
    execute format(
      'create trigger trg_cap_nome before insert or update of nome on precifica.%1$I
         for each row execute function precifica.capitalizar_nome()', t);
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
               from precifica.despesas where tipo = 'variavel' and ativo and canal_id is null group by restaurante_id) v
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
           when v.soma_pct + c.comissao_pct + c.taxa_pagamento_pct + coalesce(cd.total, 0) < 100
           then v.custo_porcao / (1 - (v.soma_pct + c.comissao_pct + c.taxa_pagamento_pct + coalesce(cd.total, 0)) / 100)
         end
  from precifica.vw_produtos_precificacao v
  join precifica.canais_venda c on c.id = p_canal
  left join (select canal_id, sum(percentual) as total from precifica.despesas
              where tipo = 'variavel' and ativo and canal_id is not null group by canal_id) cd
         on cd.canal_id = c.id
  where v.produto_id = p_produto
$$;

-- Insumos parecidos com um texto (usado na tela de revisao para sugerir vinculos)
create or replace function precifica.buscar_insumos_similares(p_restaurante uuid, p_texto text, p_limite int default 5)
returns table (insumo_id uuid, nome text, score real) language sql stable as $$
  with t as (
    select i.id, i.nome,
           extensions.similarity(precifica.norm_nome(i.nome), precifica.norm_nome(p_texto)) as sim,
           regexp_split_to_array(precifica.norm_nome(i.nome), '\s+') as nome_toks,
           regexp_split_to_array(precifica.norm_nome(p_texto), '\s+') as q_toks
    from precifica.insumos i
    where i.restaurante_id = p_restaurante and i.ativo
  )
  select id, nome,
    greatest(sim,
      case
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks
             and nome_toks[1:cardinality(q_toks)] = q_toks then 0.8
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks then 0.65
        when cardinality(nome_toks) > 0 and nome_toks <@ q_toks then 0.7
        else 0
      end)::real as score
  from t
  order by score desc
  limit p_limite
$$;

-- Pre-preparos parecidos com um texto (compete por score com buscar_insumos_similares)
create or replace function precifica.buscar_preparos_similares(p_restaurante uuid, p_texto text, p_limite int default 5)
returns table (pre_preparo_id uuid, nome text, score real) language sql stable as $$
  with t as (
    select p.id, p.nome,
           extensions.similarity(precifica.norm_nome(p.nome), precifica.norm_nome(p_texto)) as sim,
           regexp_split_to_array(precifica.norm_nome(p.nome), '\s+') as nome_toks,
           regexp_split_to_array(precifica.norm_nome(p_texto), '\s+') as q_toks
    from precifica.pre_preparos p
    where p.restaurante_id = p_restaurante and p.ativo
  )
  select id, nome,
    greatest(sim,
      case
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks
             and nome_toks[1:cardinality(q_toks)] = q_toks then 0.8
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks then 0.65
        when cardinality(nome_toks) > 0 and nome_toks <@ q_toks then 0.7
        else 0
      end)::real as score
  from t
  order by score desc
  limit p_limite
$$;

-- Projecao: calculo por linha
create or replace view precifica.vw_cenario_itens_calc with (security_invoker = true) as
select l.*, (l.receita - l.cmv - l.despesas_variaveis) as margem_contribuicao
from (
  select ci.id as cenario_item_id, ci.restaurante_id, ci.cenario_id, ci.produto_id,
         pr.nome as produto_nome, ci.canal_id, ci.quantidade,
         coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0) as preco,
         ci.quantidade * coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0) as receita,
         ci.quantidade * coalesce(pr.custo_porcao, 0) as cmv,
         ci.quantidade * coalesce(ci.preco_simulado, pcp.preco, pr.preco_praticado, pr.preco_sugerido, 0)
           * (pr.dv_pct + coalesce(cv.comissao_pct, 0) + coalesce(cv.taxa_pagamento_pct, 0) + coalesce(cd.total, 0)) / 100 as despesas_variaveis
  from precifica.cenario_itens ci
  join precifica.vw_produtos_precificacao pr on pr.produto_id = ci.produto_id
  left join precifica.canais_venda cv on cv.id = ci.canal_id
  left join precifica.produto_canal_precos pcp on pcp.produto_id = ci.produto_id and pcp.canal_id = ci.canal_id
  left join (select canal_id, sum(percentual) as total from precifica.despesas
              where tipo = 'variavel' and ativo and canal_id is not null group by canal_id) cd
         on cd.canal_id = ci.canal_id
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
      if v_insumo_id is null then
        select i.id into v_insumo_id
          from precifica.insumos i
         where i.restaurante_id = v_imp.restaurante_id
           and precifica.norm_nome(i.nome) = precifica.norm_nome(
                 coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original))
         order by i.ativo desc, i.criado_em
         limit 1;
      end if;
      if v_insumo_id is not null then
        update precifica.insumos
           set ativo = true,
               fornecedor_id = coalesce(v_forn_id, fornecedor_id),
               preco_compra = case when coalesce(v_item.valor_unitario, 0) > 0
                                   then v_item.valor_unitario else preco_compra end,
               qtd_por_embalagem = coalesce(v_item.qtd_por_embalagem, qtd_por_embalagem),
               unidade_compra = coalesce(v_item.unidade, unidade_compra),
               unidade_uso = coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), unidade_uso)
         where id = v_insumo_id;
        update precifica.importacao_itens
           set insumo_id = v_insumo_id, acao = 'vincular', dados_novo_insumo = null
         where id = v_item.id;
        v_atualizados := v_atualizados + 1;
      else
        insert into precifica.insumos
          (restaurante_id, nome, categoria_id, fornecedor_id, unidade_compra, unidade_uso,
           qtd_por_embalagem, preco_compra, fator_correcao)
        values
          (v_imp.restaurante_id,
           coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
           nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
           v_forn_id,
           coalesce(nullif(v_item.dados_novo_insumo->>'unidade_compra','null'), nullif(v_item.unidade,'null'), 'un'),
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), 'un'),
           greatest(coalesce(v_item.qtd_por_embalagem, nullif(v_item.dados_novo_insumo->>'qtd_por_embalagem', '')::numeric, 1), 1),
           coalesce(v_item.valor_unitario, 0),
           greatest(coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1), 1))
        returning id into v_insumo_id;
        update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
        v_criados := v_criados + 1;
      end if;
    elsif v_insumo_id is not null then
      -- regra principal: a ultima nota importada sempre vence
      -- (preco so atualiza se a nota trouxe valor > 0; demais campos sempre)
      update precifica.insumos
         set ativo = true,
             preco_compra = case when coalesce(v_item.valor_unitario, 0) > 0
                                 then v_item.valor_unitario else preco_compra end,
             qtd_por_embalagem = coalesce(v_item.qtd_por_embalagem, qtd_por_embalagem),
             unidade_compra = coalesce(v_item.unidade, unidade_compra),
             unidade_uso = coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), unidade_uso),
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
            coalesce(precifica.norm_unidade_uso(v_imp.cabecalho->>'unidade_rendimento'), 'g'),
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
      if v_insumo_id is null then
        select i.id into v_insumo_id
          from precifica.insumos i
         where i.restaurante_id = v_imp.restaurante_id
           and precifica.norm_nome(i.nome) = precifica.norm_nome(
                 coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original))
         order by i.ativo desc, i.criado_em
         limit 1;
      end if;
      if v_insumo_id is not null then
        update precifica.insumos set ativo = true where id = v_insumo_id;
        update precifica.importacao_itens
           set insumo_id = v_insumo_id, acao = 'vincular', dados_novo_insumo = null
         where id = v_item.id;
      else
        insert into precifica.insumos
          (restaurante_id, nome, categoria_id, unidade_compra, unidade_uso, qtd_por_embalagem, preco_compra, fator_correcao)
        values
          (v_imp.restaurante_id,
           coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
           nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           1, 0,
           greatest(coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1), 1))
        returning id into v_insumo_id;
        update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
        v_criados := v_criados + 1;
      end if;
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
    'produtos','ficha_itens','despesas','canais_venda','produto_canal_precos','importacoes','importacao_itens',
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
             end, 0) <= 0
             and not coalesce(i.sem_custo, false)) as itens_sem_custo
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
                  else coalesce(po.valor_unitario, 0) end <= 0
                  and not coalesce(i.sem_custo, false)) as sem_custo,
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
         (case when coalesce(cc.qtd_itens, 0) = 0
               then coalesce(p.custo_manual, 0)
               else coalesce(cc.custo_total, 0) / nullif(p.rendimento_porcoes, 0) end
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
              then x.faturamento_medio_mensal / coalesce(pcp.preco, p.preco_praticado) end as q_ref_implicita,
         coalesce(pcp.vende, true) as vende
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
       c.qtd_ref, c.q_ref_implicita,
       c.vende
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

-- ============================================================================
-- 0007 — IMPORTAÇÃO: classificação de "outros custos" (embalagem/descartável)
-- Aditiva. importacao_itens ganha tipo_item + outros_canais; o RPC de
-- confirmação grava em produto_outros_custos dentro da mesma transação.
-- ============================================================================

alter table precifica.importacao_itens
  add column if not exists tipo_item text not null default 'ingrediente'
    check (tipo_item in ('ingrediente','outro_custo')),
  add column if not exists outros_canais uuid[];  -- null/vazio = todos os canais

-- RPC: outros custos viram produto_outros_custos (apenas ficha_produto)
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
  v_outros int := 0;
  v_oc_id uuid;
  v_canal uuid;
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

  -- validação: outro custo exige custo (insumo vinculado OU valor_unitario > 0)
  if exists (
    select 1 from precifica.importacao_itens
    where importacao_id = p_importacao_id and acao <> 'ignorar' and tipo_item = 'outro_custo'
      and insumo_id is null and coalesce(valor_unitario, 0) <= 0
  ) then
    raise exception 'Outro custo sem custo definido (vincule insumo ou informe valor) — confirmação bloqueada';
  end if;
  -- validação de tenant dos canais escolhidos
  if exists (
    select 1 from precifica.importacao_itens it, unnest(coalesce(it.outros_canais, '{}')) c
    where it.importacao_id = p_importacao_id
      and not exists (select 1 from precifica.canais_venda cv
                      where cv.id = c and cv.restaurante_id = v_imp.restaurante_id)
  ) then
    raise exception 'Canal de outro custo não pertence ao restaurante';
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
    if exists (select 1 from precifica.importacao_itens
               where importacao_id = p_importacao_id and acao <> 'ignorar' and tipo_item = 'outro_custo') then
      raise exception 'Outros custos aplicam-se apenas a produtos (ficha_produto)';
    end if;
    insert into precifica.pre_preparos (restaurante_id, nome, unidade_rendimento, rendimento_qtd)
    values (v_imp.restaurante_id, v_nome,
            coalesce(precifica.norm_unidade_uso(v_imp.cabecalho->>'unidade_rendimento'), 'g'),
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
      if v_insumo_id is null then
        select i.id into v_insumo_id
          from precifica.insumos i
         where i.restaurante_id = v_imp.restaurante_id
           and precifica.norm_nome(i.nome) = precifica.norm_nome(
                 coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original))
         order by i.ativo desc, i.criado_em
         limit 1;
      end if;
      if v_insumo_id is not null then
        update precifica.insumos set ativo = true where id = v_insumo_id;
        update precifica.importacao_itens
           set insumo_id = v_insumo_id, acao = 'vincular', dados_novo_insumo = null
         where id = v_item.id;
      else
        insert into precifica.insumos
          (restaurante_id, nome, categoria_id, unidade_compra, unidade_uso, qtd_por_embalagem, preco_compra, fator_correcao)
        values
          (v_imp.restaurante_id,
           coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
           nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           1, 0,
           greatest(coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1), 1))
        returning id into v_insumo_id;
        update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
        v_criados := v_criados + 1;
      end if;
    end if;

    if v_insumo_id is null and v_item.pre_preparo_id is null
       and v_item.tipo_item <> 'outro_custo' then
      continue;
    end if;

    -- OUTRO CUSTO → produto_outros_custos (não entra na ficha)
    if v_item.tipo_item = 'outro_custo' then
      insert into precifica.produto_outros_custos
        (restaurante_id, produto_id, nome, categoria, insumo_id, quantidade, valor_unitario)
      values (
        v_imp.restaurante_id, v_dono_id,
        coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
        case
          when v_item.descricao_original ~* 'talher|descart' then 'descartavel'
          when v_item.descricao_original ~* 'brinde' then 'brinde'
          when v_item.descricao_original ~* 'embalag|sacola|caixa|pote' then 'embalagem'
          else 'outro' end,
        v_insumo_id,
        case when v_insumo_id is not null then coalesce(v_item.quantidade, 1) else null end,
        case when v_insumo_id is null then v_item.valor_unitario else null end)
      returning id into v_oc_id;
      foreach v_canal in array coalesce(v_item.outros_canais, '{}') loop
        insert into precifica.produto_outros_custos_canais (outro_custo_id, canal_id)
        values (v_oc_id, v_canal);
      end loop;
      v_outros := v_outros + 1;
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

  return jsonb_build_object('id', v_dono_id, 'tipo', v_imp.tipo, 'itens', v_ordem,
                            'insumos_criados', v_criados, 'outros_custos', v_outros);
end $$;

-- ============================================================================
-- 0008 — Preço sugerido termina em ,90 (arredonda PARA CIMA, nunca abaixo
-- do necessário para a meta) + custo_final (DV+DF) na lista de produtos.
-- Aditiva. p_meta/p_min/p_eq continuam exatos em centavos.
-- ============================================================================

-- Arredonda para cima ao próximo valor terminado em ,90 (32,44→32,90; 33,95→34,90)
create or replace function precifica.arred_preco_90(p numeric)
returns numeric language sql immutable as $$
  select case when p is null then null else ceil(p - 0.9) + 0.9 end
$$;

-- p_sugerido passa a terminar em ,90; demais colunas inalteradas (mesma ordem)
create or replace view precifica.vw_produto_motor_calc with (security_invoker = true) as
select m.produto_id, m.canal_id, m.restaurante_id, m.nome, m.rendimento_porcoes, m.preco_base,
       m.ativo, m.categoria_id, m.canal_nome, m.c_direto, m.qtd_itens, m.itens_sem_custo,
       m.u_unidade, m.k_unidade, m.v, m.t, m.f_unitaria, m.rateio_fonte,
       m.m, m.mmin, m.g, m.preco_praticado, m.preco_canal_definido,
       m.b, m.taxa_pct_total, m.p_meta, m.p_min, m.p_eq, m.p_cmv, m.config_invalida, m.meta_inviavel,
       case when m.meta_inviavel or m.config_invalida then null
            when m.p_meta is not null or m.p_cmv is not null
            then precifica.arred_preco_90(greatest(coalesce(m.p_meta, 0), coalesce(m.p_cmv, 0)))
       end as p_sugerido,
       m.b + coalesce(m.preco_praticado, 0) * m.taxa_pct_total as custo_total_no_preco,
       coalesce(m.preco_praticado, 0) - m.c_direto - m.u_unidade - m.k_unidade
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as mc,
       coalesce(m.preco_praticado, 0) - m.b
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as lucro_estimado,
       coalesce(m.qtd_ref, m.q_ref_implicita) as q_ref,
       case when m.preco_praticado is not null
                 and m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                     - m.preco_praticado * m.taxa_pct_total > 0
            then ceil(m.f_unitaria * coalesce(m.qtd_ref, m.q_ref_implicita)
                 / (m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                    - m.preco_praticado * m.taxa_pct_total))
       end as pe_unidades_mes,
       m.outros_custos_unit, m.outros_custos_qtd, m.outros_custos_dup,
       m.qtd_ref as q_ref_cenario, m.q_ref_implicita,
       m.vende
from precifica.vw_produto_motor m;

-- lista: custo final (c/ DV+DF) ao lado do custo/porção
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
       m.p_meta as preco_meta, m.p_min as preco_minimo, m.p_eq as preco_equilibrio, m.p_cmv,
       m.b as custo_base, m.f_unitaria, m.u_unidade, m.k_unidade,
       m.rateio_fonte, m.itens_sem_custo,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_min is not null
            then greatest(0, (1 - m.p_min / p.preco_praticado) * 100) end as desconto_min_pct,
       m.custo_total_no_preco as custo_final,
       p.tipo,
       p.custo_manual
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;

-- Uso por insumo: produtos e pre-preparos ativos que o consomem
create or replace view precifica.vw_insumo_uso with (security_invoker = true) as
select i.id as insumo_id, i.restaurante_id,
       coalesce(fp.qtd, 0) as n_produtos,
       coalesce(pp.qtd, 0) as n_preparos,
       coalesce(fp.qtd, 0) + coalesce(pp.qtd, 0) + coalesce(oc.qtd, 0) as total_usos,
       fp.produtos, pp.preparos,
       coalesce(oc.qtd, 0) as n_outros, oc.outros
from precifica.insumos i
left join (
  select fi.insumo_id, count(distinct fi.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as produtos
  from precifica.ficha_itens fi
  join precifica.produtos pr on pr.id = fi.produto_id and pr.ativo
  group by fi.insumo_id
) fp on fp.insumo_id = i.id
left join (
  select pi.insumo_id, count(distinct pi.pre_preparo_id) as qtd,
         string_agg(distinct p2.nome, ', ' order by p2.nome) as preparos
  from precifica.pre_preparo_itens pi
  join precifica.pre_preparos p2 on p2.id = pi.pre_preparo_id and p2.ativo
  group by pi.insumo_id
) pp on pp.insumo_id = i.id
left join (
  select o.insumo_id, count(distinct o.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as outros
  from precifica.produto_outros_custos o
  join precifica.produtos pr on pr.id = o.produto_id and pr.ativo
  where o.ativo and o.insumo_id is not null
  group by o.insumo_id
) oc on oc.insumo_id = i.id;

-- Uso por pre-preparo: produtos e pre-preparos pais ativos que o consomem
create or replace view precifica.vw_preparo_uso with (security_invoker = true) as
select p.id as pre_preparo_id, p.restaurante_id,
       coalesce(fp.qtd, 0) as n_produtos,
       coalesce(pp.qtd, 0) as n_preparos_pais,
       coalesce(fp.qtd, 0) + coalesce(pp.qtd, 0) as total_usos,
       fp.produtos, pp.preparos_pais
from precifica.pre_preparos p
left join (
  select fi.pre_preparo_id, count(distinct fi.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as produtos
  from precifica.ficha_itens fi
  join precifica.produtos pr on pr.id = fi.produto_id and pr.ativo
  group by fi.pre_preparo_id
) fp on fp.pre_preparo_id = p.id
left join (
  select pi.sub_pre_preparo_id, count(distinct pi.pre_preparo_id) as qtd,
         string_agg(distinct p2.nome, ', ' order by p2.nome) as preparos_pais
  from precifica.pre_preparo_itens pi
  join precifica.pre_preparos p2 on p2.id = pi.pre_preparo_id and p2.ativo
  group by pi.sub_pre_preparo_id
) pp on pp.sub_pre_preparo_id = p.id;

-- ============================================================================
-- migration 0019 — rateio provisório entra no divisor (ver arquivo 0019)
-- ============================================================================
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
             end, 0) <= 0
             and not coalesce(i.sem_custo, false)) as itens_sem_custo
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
                  else coalesce(po.valor_unitario, 0) end <= 0
                  and not coalesce(i.sem_custo, false)) as sem_custo,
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
         (case when coalesce(cc.qtd_itens, 0) = 0
               then coalesce(p.custo_manual, 0)
               else coalesce(cc.custo_total, 0) / nullif(p.rendimento_porcoes, 0) end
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
         -- rateio provisório: fixas em % do preço (df_pct, pontos percentuais)
         case when rf.f_unitaria is null then x.df_pct end as fixa_pct,
         r.meta_lucro_pct / 100.0 as m, r.margem_min_pct / 100.0 as mmin, r.cmv_meta_pct / 100.0 as g,
         coalesce(pcp.preco, p.preco_praticado) as preco_praticado,
         pcp.preco as preco_canal_definido,
         coalesce(oc.custo_total, 0) as outros_custos_unit,
         coalesce(oc.qtd, 0) as outros_custos_qtd,
         coalesce(oc.duplicados, 0) > 0 as outros_custos_dup,
         rf.qtd_ref,
         case when coalesce(pcp.preco, p.preco_praticado, 0) > 0
              then x.faturamento_medio_mensal / coalesce(pcp.preco, p.preco_praticado) end as q_ref_implicita,
         coalesce(pcp.vende, true) as vende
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
       -- provisório: fixa entra no divisor (fixa_pct) e sai do numerador;
       -- cenário: fixa permanece em R$ no numerador (inalterado)
       case when 1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 - c.m > 0
            then ceil((c.c_direto + c.u_unidade + c.k_unidade
                       + case when c.fixa_pct is null then c.f_unitaria else 0 end)
                      / (1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 - c.m) * 100) / 100 end as p_meta,
       case when 1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 - c.mmin > 0
            then ceil((c.c_direto + c.u_unidade + c.k_unidade
                       + case when c.fixa_pct is null then c.f_unitaria else 0 end)
                      / (1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 - c.mmin) * 100) / 100 end as p_min,
       case when 1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 > 0
            then ceil((c.c_direto + c.u_unidade + c.k_unidade
                       + case when c.fixa_pct is null then c.f_unitaria else 0 end)
                      / (1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0) * 100) / 100 end as p_eq,
       case when c.g > 0 and c.c_direto > 0 then ceil(c.c_direto / c.g * 100) / 100 end as p_cmv,
       (c.mmin > c.m or c.mmin <= 0) as config_invalida,
       (1 - c.v - c.t - coalesce(c.fixa_pct, 0) / 100.0 - c.mmin <= 0) as meta_inviavel,
       c.outros_custos_unit, c.outros_custos_qtd, c.outros_custos_dup,
       c.qtd_ref, c.q_ref_implicita,
       c.vende, c.fixa_pct
from calc c;

-- passthrough: fixa_pct no fim (mesma ordem das demais colunas)
create or replace view precifica.vw_produto_motor_calc with (security_invoker = true) as
select m.produto_id, m.canal_id, m.restaurante_id, m.nome, m.rendimento_porcoes, m.preco_base,
       m.ativo, m.categoria_id, m.canal_nome, m.c_direto, m.qtd_itens, m.itens_sem_custo,
       m.u_unidade, m.k_unidade, m.v, m.t, m.f_unitaria, m.rateio_fonte,
       m.m, m.mmin, m.g, m.preco_praticado, m.preco_canal_definido,
       m.b, m.taxa_pct_total, m.p_meta, m.p_min, m.p_eq, m.p_cmv, m.config_invalida, m.meta_inviavel,
       case when m.meta_inviavel or m.config_invalida then null
            when m.p_meta is not null or m.p_cmv is not null
            then precifica.arred_preco_90(greatest(coalesce(m.p_meta, 0), coalesce(m.p_cmv, 0)))
       end as p_sugerido,
       m.b + coalesce(m.preco_praticado, 0) * m.taxa_pct_total as custo_total_no_preco,
       coalesce(m.preco_praticado, 0) - m.c_direto - m.u_unidade - m.k_unidade
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as mc,
       coalesce(m.preco_praticado, 0) - m.b
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as lucro_estimado,
       coalesce(m.qtd_ref, m.q_ref_implicita) as q_ref,
       case when m.preco_praticado is not null
                 and m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                     - m.preco_praticado * m.taxa_pct_total > 0
            then ceil(m.f_unitaria * coalesce(m.qtd_ref, m.q_ref_implicita)
                 / (m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                    - m.preco_praticado * m.taxa_pct_total))
       end as pe_unidades_mes,
       m.outros_custos_unit, m.outros_custos_qtd, m.outros_custos_dup,
       m.qtd_ref as q_ref_cenario, m.q_ref_implicita,
       m.vende, m.fixa_pct
from precifica.vw_produto_motor m;

-- ============================================================================
-- migration 0020 — bebida sem custo → status sem_custo (ver arquivo 0020)
-- ============================================================================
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
         -- sem base de custo: bebida → sem_custo; prato/drink → sem_ficha
         when coalesce(m.qtd_itens, 0) = 0 and coalesce(m.c_direto, 0) <= 0
              then case when p.tipo = 'bebida' then 'sem_custo' else 'sem_ficha' end
         -- prato/drink com custo_manual mas sem ficha continua 'sem_ficha'
         when coalesce(m.qtd_itens, 0) = 0 and p.tipo <> 'bebida' then 'sem_ficha'
         when m.itens_sem_custo > 0 then 'dados_incompletos'
         when coalesce(p.preco_praticado, 0) <= 0 then 'sem_preco'
         when m.meta_inviavel or m.config_invalida then 'inviavel'
         when m.p_min is not null and p.preco_praticado < m.p_min then 'abaixo_minimo'
         when m.p_meta is not null and p.preco_praticado < m.p_meta then 'abaixo_meta'
         else 'ok'
       end as status,
       m.p_meta as preco_meta, m.p_min as preco_minimo, m.p_eq as preco_equilibrio, m.p_cmv,
       m.b as custo_base, m.f_unitaria, m.u_unidade, m.k_unidade,
       m.rateio_fonte, m.itens_sem_custo,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_min is not null
            then greatest(0, (1 - m.p_min / p.preco_praticado) * 100) end as desconto_min_pct,
       m.custo_total_no_preco as custo_final,
       p.tipo,
       p.custo_manual
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;

create or replace view precifica.vw_dashboard_kpis with (security_invoker = true) as
select r.id as restaurante_id,
       count(p.produto_id) as qtd_produtos,
       count(*) filter (where p.status in ('abaixo_meta','abaixo_minimo')) as produtos_abaixo_meta,
       count(*) filter (where p.status in ('sem_ficha','sem_preco','sem_custo','dados_incompletos','inviavel')) as produtos_incompletos,
       avg(p.cmv_pct) filter (where p.status in ('ok','abaixo_meta')) as cmv_medio_pct,
       avg(p.margem_contribuicao_pct) filter (where p.status in ('ok','abaixo_meta')) as margem_media_pct,
       (select cr.lucro_estimado from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as lucro_estimado_principal,
       (select cr.ponto_equilibrio from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as ponto_equilibrio_principal
from precifica.restaurantes r
left join precifica.vw_produtos_precificacao p on p.restaurante_id = r.id and p.ativo
group by r.id;
