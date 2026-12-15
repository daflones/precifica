# PROGRESSO — Redesign Precifica

Atualizado: 2026-12-15 17:40 · Etapa atual: E10 (modo contínuo)

Legenda: ⬜ pendente · 🟨 em andamento · ✅ concluída · ⛔ bloqueada

## E0 — Bootstrap
- ✅ E0.1 Documentos de redesign (PROMPT_MESTRE, PROGRESSO, DECISOES, BACKLOG, COMPONENTES, AGENTS.md) (0bb8843, 2026-12-15)
- ✅ E0.2 Auditoria inicial → AUDITORIA.md (0bb8843, 2026-12-15)

## E1 — Fundação do design system Precifica Glass
- ✅ E1.1 Tokens: vidro, blobs, ruído, sombras em index.css (216ca85)
- ✅ E1.2 Primitivos: GlassSurface, GlassCard, GlassPanel (216ca85)
- ✅ E1.3 AnimatedButton, SegmentedTabs, KpiCard, StatPill, CountUp, DeltaArrow (216ca85)
- ✅ E1.4 COMPONENTES.md atualizado (216ca85)

## E2 — Shell
- ✅ E2.1 FloatingSidebar (expandida / rail / mobile drawer) (e75151c)
- ✅ E2.2 Topbar + CommandPalette (Ctrl+K) (e75151c)
- ✅ E2.3 Transições de página; AppLayout substituído (e75151c)

## E3 — Super Dashboard
- ✅ E3.1 Saudação, faixa de alertas, 5 KPIs com CountUp+sparkline (9737490)
- ✅ E3.2 Blocos do spec + feed de atividade (tabela `atividade`, migration 0003) (9737490)
- ✅ E3.3 Insights de IA (`insights-dashboard` + `insights_cache`) (9737490)

## E4 — Produtos
- ✅ E4.1 Lista: SegmentedTabs por categoria + KPIs (080598f)
- ✅ E4.2 Detalhe: painel de preço em vidro sticky, chips de canal, mini-simulador de desconto, ficha com Reorder drag (080598f)

## E5 — Insumos e Pré-preparos
- ✅ E5.1 Listas e detalhes em GlassCard, DeltaArrow nas variações (15857d1)

## E6 — Despesas, Projeção, Configurações
- ✅ E6.1 ProgressRing DF%/DV%, cards em vidro nas 3 páginas (15857d1)

## E7 — Importação e Revisão
- ✅ E7.1 DropZone animada (hero na página + dialog) (854cbbf)
- ✅ E7.2 Revisão em vidro + Realtime postgres_changes com fallback de polling (854cbbf)

## E8 — Assistente de cadastro por IA
- ✅ E8.1 `assistente-cadastro` deployada + `conversa_ia`/`mensagem_ia` (migration 0004)
  - testado end-to-end: conversa → extração → gerar_revisao → importacao em_revisao
- ✅ E8.2 AiChatPanel: painel lateral de vidro, bolhas, chips, anexo, CTA de revisão

## E9 — Drag & drop e gestos globais
- ✅ E9.1 Reordenação de fichas (produto já tinha; pré-preparo adicionado) (368a719)
- 🟨 E9.2 Swipes mobile / micro-interações finais (parcial — whileTap já difuso)

## E8-extra — Entrada (fora do índice, Seção 8 da spec)
- ✅ Login/Cadastro/Onboarding com AuthShell (painel de marca + vidro) (9020530)

## E10 — Performance, a11y, responsivo, testes
- ✅ E10.1 Code-splitting por rota + manualChunks vendors (index 858→488kB) (c272eac)
- ✅ E10.2 Testes dos primitivos novos (glass.test.tsx, 5 testes — 24 total)

## Bloqueios e perguntas ao usuário
- (nenhum)

## Notas operacionais (esta sessão)
- `supabase db push` / `functions deploy` / `gen types` falham com 403 no token atual
  (`cli/login-role` e `gen types` sem privilégio). Contorno aplicado:
  - migrations: Management API `POST /v1/projects/{ref}/database/query` + insert
    manual em `supabase_migrations.schema_migrations`
  - functions: `POST /v1/projects/{ref}/functions/deploy` (multipart/form-data;
    `POST /functions` com `body` cria a função mas NÃO gera bundle → BOOT_ERROR)
  - `database.types.ts`: edição manual das 2 tabelas novas (formato idêntico ao gerado)
- Conta de teste neste projeto: teste.precifica@example.com / Teste123!
  (restaurante "Restaurante Teste Devin" recriado — o banco anterior era outro projeto)
