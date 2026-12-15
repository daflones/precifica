-- ============================================================================
-- 0004 — Assistente de cadastro por IA (conversa + mensagens)
-- ============================================================================

create table precifica.conversa_ia (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  titulo text,                        -- resumo curto gerado a partir da 1a mensagem
  status text not null default 'ativa' check (status in ('ativa', 'concluida', 'descartada')),
  importacao_id uuid references precifica.importacoes(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index conversa_ia_rest_idx on precifica.conversa_ia (restaurante_id, atualizado_em desc);

alter table precifica.conversa_ia enable row level security;
create policy conversa_ia_tenant on precifica.conversa_ia for all to authenticated
  using (restaurante_id in (select precifica.meus_restaurantes()))
  with check (restaurante_id in (select precifica.meus_restaurantes()));

create trigger conversa_ia_atualizado_trg
  before update on precifica.conversa_ia
  for each row execute function precifica.set_atualizado_em();

create table precifica.mensagem_ia (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references precifica.restaurantes(id) on delete cascade,
  conversa_id uuid not null references precifica.conversa_ia(id) on delete cascade,
  papel text not null check (papel in ('usuario', 'assistente')),
  conteudo text not null,
  extracao_parcial jsonb,             -- último rascunho extraído pela assistente
  criado_em timestamptz not null default now()
);
create index mensagem_ia_conversa_idx on precifica.mensagem_ia (conversa_id, criado_em);

alter table precifica.mensagem_ia enable row level security;
create policy mensagem_ia_tenant on precifica.mensagem_ia for all to authenticated
  using (restaurante_id in (select precifica.meus_restaurantes()))
  with check (restaurante_id in (select precifica.meus_restaurantes()));

grant select, insert, update, delete on all tables in schema precifica to authenticated, service_role;
