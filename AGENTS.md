# AGENTS.md — Precifica

## Ao iniciar qualquer sessão
1. Leia `docs/redesign/PROMPT_MESTRE.md` (contrato mestre) e `docs/redesign/PROGRESSO.md` (onde parou).
2. Rode `git status`, `git log --oneline -30`, `npm run lint`, `npm test`, `npm run build`.
3. Retome a primeira tarefa não concluída do PROGRESSO. Nunca refaça o que está ✅.

## Regras de ouro
1. pt-BR em tudo (UI, commits Conventional Commits, docs).
2. Nunca exponha `service_role`, `sb_secret` ou `OPENROUTER_API_KEY` no front/repo.
3. Nada da IA grava direto no banco — sempre revisão/confirmação do usuário.
4. Schema novo só via migration + RLS + grants + tipos regenerados (`supabase gen types`).
5. Cada etapa termina com lint+test+build verdes e commit. Nunca encerre com app quebrado.
6. Reaproveite primitives existentes (`src/components/ui`, `src/lib/calculos`) antes de criar novos.
7. Vidro com parcimônia: containers/superfícies — nunca em linhas de tabelas densas.
8. Sem emojis na UI — lucide icons; status sempre cor + texto.
9. IA = OpenRouter `openai/gpt-4o-mini`, somente dentro de Edge Functions.
10. Fim de etapa: atualizar `docs/redesign/PROGRESSO.md`, commitar, relatório da Seção 15, aguardar "ok".

## Comandos
`npm run dev` (5173) · `npm run lint` · `npm test` · `npm run build`
Supabase: projeto `ljruaulzadrphupyevrx`, schema dedicado `precifica` (client com `db.schema`), migrations em `supabase/migrations/`, Edge Functions em `supabase/functions/` (deploy com `supabase functions deploy <nome> --yes`).
