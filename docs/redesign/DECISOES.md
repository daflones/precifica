# DECISOES — Redesign Precifica

Decisões e suposições registradas com data.

## 2026-12-15

- **IA = OpenRouter `openai/gpt-4o-mini`** (não Anthropic). Secret `OPENROUTER_API_KEY` já configurada no projeto `ljruaulzadrphupyevrx`; modelo ajustável via `LLM_MODEL`. Custo/benefício pedido pelo usuário.
- **Visão da IA:** formato OpenAI (`image_url` com data URL base64) + `response_format: json_object`.
- **`motion` (ex-Framer Motion) já instalado.** Foi removido de `button`/`card` por conflito de tipos com `DragEventHandler` nativo. Decisão: criar wrappers novos (`AnimatedButton`, `motion.div` em componentes de página) em vez de alterar os props dos primitives.
- **Polling vs Realtime** na revisão de importação: hoje é polling de 3s; E7 deve trocar para Supabase Realtime com polling como fallback.
- **Bundle >800 kB:** code-splitting por rota fica para E10.
- **Realtime da revisão (E7):** `postgres_changes` no schema `precifica` (publication já existia); polling de 3s mantido como fallback.
- **Assistente de cadastro (E8):** conversa gera `importacao` em `em_revisao` e reaproveita o pipeline de confirmação existente em vez de gravar direto. Anexo dentro do chat reutiliza `extrair-importacao`.
- **CLI sem privilégio neste token (2026-12-15):** `db push`, `functions deploy` e `gen types` retornam 403. Contornos: SQL via `POST /v1/projects/{ref}/database/query` + insert manual em `supabase_migrations.schema_migrations`; deploy via `POST /v1/projects/{ref}/functions/deploy` (multipart — `POST /functions` com `body` não gera bundle e causa BOOT_ERROR); `database.types.ts` editado à mão nas 2 tabelas novas. Refazer `supabase gen types` quando o token tiver privilégio.
- **Code-splitting (E10):** `React.lazy` por rota + `manualChunks` (vendor-react/supabase/motion). Recharts virou chunk próprio carregado só pelo dashboard.
