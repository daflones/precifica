# Precifica

SaaS web (pt-BR) de precificação para restaurantes: insumos, pré-preparos, fichas técnicas, despesas, canais de venda, projeção de faturamento, importação de notas fiscais/fichas com revisão via IA e dashboard — tudo sobre Supabase.

## Stack

- React 19 + Vite + TypeScript (SPA)
- React Router, TanStack Query, Tailwind CSS v4, React Hook Form + Zod
- Supabase (Postgres schema `precifica` + Auth + Storage + Realtime + Edge Functions Deno)
- Vitest para testes de cálculo

## Setup

1. `npm install`
2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API no Supabase).
3. `npm run dev`

## Banco de dados

- Schema dedicado `precifica` (o `public` pertence a outro projeto).
- O schema precisa estar exposto no PostgREST: Dashboard → Settings → API → Exposed schemas deve incluir `precifica`.
- Migrations em `supabase/migrations/`:
  - `0001_precifica_schema.sql` — tabelas, views, RPCs e RLS
  - `0002_storage_importacoes.sql` — bucket privado `importacoes` + policies de storage
- Aplicar: `supabase db push --remote` (com `SUPABASE_ACCESS_TOKEN`).
- Tipos gerados em `src/lib/database.types.ts` via `supabase gen types --schema precifica`.

## Edge Functions

Funções em `supabase/functions/` (Deno). Deploy:

```bash
supabase functions deploy extrair-importacao --remote=<project-ref> --yes
```

- `extrair-importacao` — recebe `{ importacao_id }`, baixa o arquivo do bucket `importacoes`, extrai dados (XML de NF-e parseado direto; imagem/PDF/texto via OpenRouter (GPT-4o mini, JSON estrito)) e grava `importacao_itens` em status `em_revisao`. Vincula itens a insumos via `fornecedor_de_para` e `buscar_insumos_similares`.

Secrets necessários no projeto Supabase (Dashboard → Edge Functions → Secrets):

- `OPENROUTER_API_KEY` — chave da API do OpenRouter (**nunca** expor no front)
- `LLM_MODEL` (opcional, padrão `openai/gpt-4o-mini`)

## Fluxo de importação

```
Upload (bucket importacoes, path {restaurante_id}/{importacao_id}/arquivo)
→ linha em `importacoes` (status processando)
→ Edge Function extrai e grava `importacao_itens` (status em_revisao)
→ tela /importacoes/:id — revisão, vínculo, criação rápida de insumo
→ RPC confirmar_importacao_nota | confirmar_importacao_ficha
```

Nada é gravado direto da IA — sempre passa pela tela de revisão.

## Scripts

- `npm run dev` — servidor de desenvolvimento
- `npm run build` — typecheck + build de produção
- `npm test` — Vitest
- `npm run lint` — typecheck

## Convenções

- Tudo em pt-BR; dinheiro em R$ (Intl pt-BR); percentuais em pontos percentuais (12,5 = 12,5%); datas dd/mm/aaaa.
- Cálculos espelhados em `src/lib/calculos` (testados com Vitest) e nas views/RPCs do Postgres — as views são a fonte da verdade.
- Multi-tenant via `restaurante_id` + RLS; toda chamada de banco usa o schema `precifica` (o client já configura `db.schema`; para `.rpc()` o PostgREST resolve pelo perfil `Content-Profile`/`Accept-Profile`).
- Componentes de UI seguem o padrão shadcn/ui implementados localmente em `src/components/ui` (sem CLI), para evitar dependência interativa.
- Design: verde-escuro (#0c2e1f–#1a533d) + acento âmbar (#f59e0b) sobre fundo creme (#faf6ef), cards brancos, fonte Inter Variable.
