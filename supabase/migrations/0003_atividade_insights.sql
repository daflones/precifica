-- ============================================================================
-- 0003 — Feed de atividade + cache de insights de IA (Super Dashboard)
-- ============================================================================

-- 1. ATIVIDADE (live feed do dashboard)
create table precifica.atividade (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  tipo text not null,                -- insumo_criado | insumo_preco | importacao_* | produto_criado | despesa_criada | ficha_confirmada
  titulo text not null,
  detalhes jsonb,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create index atividade_rest_idx on precifica.atividade (restaurante_id, criado_em desc);

alter table precifica.atividade enable row level security;
create policy atividade_tenant on precifica.atividade for all to authenticated
  using (restaurante_id in (select precifica.meus_restaurantes()))
  with check (restaurante_id in (select precifica.meus_restaurantes()));

-- 2. CACHE DE INSIGHTS DE IA (evita custo por refresh)
create table precifica.insights_cache (
  restaurante_id uuid primary key references precifica.restaurantes(id) on delete cascade,
  insights jsonb not null,           -- [{"titulo":"…","texto":"…","tom":"verde|ambar|vermelho"}]
  gerado_em timestamptz not null default now()
);

alter table precifica.insights_cache enable row level security;
create policy insights_cache_tenant on precifica.insights_cache for all to authenticated
  using (restaurante_id in (select precifica.meus_restaurantes()))
  with check (restaurante_id in (select precifica.meus_restaurantes()));

-- 3. TRIGGERS que alimentam o feed
create or replace function precifica.log_insumo_atividade()
returns trigger language plpgsql security definer set search_path = precifica as $$
begin
  if tg_op = 'INSERT' then
    insert into precifica.atividade (restaurante_id, tipo, titulo)
    values (new.restaurante_id, 'insumo_criado', 'Insumo "' || new.nome || '" cadastrado');
  elsif tg_op = 'UPDATE' and new.preco_compra is distinct from old.preco_compra then
    insert into precifica.atividade (restaurante_id, tipo, titulo, detalhes)
    values (new.restaurante_id, 'insumo_preco',
            'Preço de "' || new.nome || '" atualizado',
            jsonb_build_object('insumo_id', new.id, 'preco_antigo', old.preco_compra, 'preco_novo', new.preco_compra));
  end if;
  return new;
end $$;

create trigger insumo_atividade_trg
  after insert or update on precifica.insumos
  for each row execute function precifica.log_insumo_atividade();

create or replace function precifica.log_importacao_atividade()
returns trigger language plpgsql security definer set search_path = precifica as $$
declare rotulo text;
begin
  rotulo := case new.tipo
    when 'nota_fiscal' then 'Nota fiscal'
    when 'ficha_produto' then 'Ficha de produto'
    else 'Ficha de pré-preparo' end;
  if tg_op = 'INSERT' then
    insert into precifica.atividade (restaurante_id, tipo, titulo)
    values (new.restaurante_id, 'importacao_iniciada', rotulo || ' enviada para análise');
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'em_revisao' then
      insert into precifica.atividade (restaurante_id, tipo, titulo)
      values (new.restaurante_id, 'importacao_revisao', rotulo || ' aguardando revisão');
    elsif new.status = 'confirmada' then
      insert into precifica.atividade (restaurante_id, tipo, titulo)
      values (new.restaurante_id, 'importacao_confirmada', rotulo || ' confirmada e aplicada');
    elsif new.status = 'erro' then
      insert into precifica.atividade (restaurante_id, tipo, titulo, detalhes)
      values (new.restaurante_id, 'importacao_erro', rotulo || ' falhou na extração',
              jsonb_build_object('erro', new.erro_msg));
    end if;
  end if;
  return new;
end $$;

create trigger importacao_atividade_trg
  after insert or update on precifica.importacoes
  for each row execute function precifica.log_importacao_atividade();

create or replace function precifica.log_produto_atividade()
returns trigger language plpgsql security definer set search_path = precifica as $$
begin
  insert into precifica.atividade (restaurante_id, tipo, titulo)
  values (new.restaurante_id, 'produto_criado', 'Produto "' || new.nome || '" cadastrado');
  return new;
end $$;

create trigger produto_atividade_trg
  after insert on precifica.produtos
  for each row execute function precifica.log_produto_atividade();

create or replace function precifica.log_despesa_atividade()
returns trigger language plpgsql security definer set search_path = precifica as $$
begin
  insert into precifica.atividade (restaurante_id, tipo, titulo)
  values (new.restaurante_id, 'despesa_criada', 'Despesa "' || new.nome || '" registrada');
  return new;
end $$;

create trigger despesa_atividade_trg
  after insert on precifica.despesas
  for each row execute function precifica.log_despesa_atividade();

-- 4. REALTIME do feed (mesmo padrão de importacoes)
do $do$
begin
  alter publication supabase_realtime add table precifica.atividade;
exception when others then
  raise notice 'Nao foi possivel adicionar atividade ao Realtime: %', sqlerrm;
end $do$;

grant select, insert, update, delete on all tables in schema precifica to authenticated, service_role;
