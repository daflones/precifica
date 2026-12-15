# DECISOES — Redesign Precifica

Decisões e suposições registradas com data.

## 2026-12-15

- **IA = OpenRouter `openai/gpt-4o-mini`** (não Anthropic). Secret `OPENROUTER_API_KEY` já configurada no projeto `ljruaulzadrphupyevrx`; modelo ajustável via `LLM_MODEL`. Custo/benefício pedido pelo usuário.
- **Visão da IA:** formato OpenAI (`image_url` com data URL base64) + `response_format: json_object`.
- **`motion` (ex-Framer Motion) já instalado.** Foi removido de `button`/`card` por conflito de tipos com `DragEventHandler` nativo. Decisão: criar wrappers novos (`AnimatedButton`, `motion.div` em componentes de página) em vez de alterar os props dos primitives.
- **Polling vs Realtime** na revisão de importação: hoje é polling de 3s; E7 deve trocar para Supabase Realtime com polling como fallback.
- **Bundle >800 kB:** code-splitting por rota fica para E10.
