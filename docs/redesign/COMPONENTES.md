# COMPONENTES — Design System Precifica Glass

Catálogo de componentes novos. Preencher conforme forem criados (nome, props, onde é usado).

## Primitivos existentes (src/components/ui)

`button`, `card`, `input`, `label`, `badge`, `dialog`, `table`, `skeleton`, `empty-state`, `page-header` — estilização base atual; serão envolvidos/refinados pelos primitivos de vidro.

## Novos (src/components/glass — exportados via `components/glass/index.ts`)

| Componente | Props principais | Usado em |
|---|---|---|
| `GlassSurface` | `className` | shell (fundo: blobs + grão) — uma vez por app |
| `GlassCard` | `interativo`, `padding: none/sm/md/lg`, `forte` (motion.div com hover lift) | cards de conteúdo, KPIs |
| `GlassPanel` | `variante: light/dark`, `padding` | painéis; `dark` = vidro verde (sidebar, tooltips) |
| `AnimatedButton` | mesmas de `Button` + `glow` (motion.button com spring) | CTAs |
| `SegmentedTabs` | `segmentos[{valor,rotulo,contador}]`, `valor`, `onChange`, `idGrupo` | filtros pill ("Todos • Pendentes 3") |
| `KpiCard` | `rotulo`, `valor`, `formatar`, `delta`, `deltaTexto`, `bomQuandoSobe`, `icone`, `sparkline`, `sparkCor` | dashboard/KPIs |
| `StatPill` | `delta`, `texto`, `bomQuandoSobe` | selos de delta (+12%) |
| `CountUp` | `valor`, `formatar` | números animados em KPIs |
| `DeltaArrow` | `delta`, `bomQuandoSobe` (padrão `false` = custo) | variação de insumos/margens |
| `ProgressRing` | `valor` (0–100), `tamanho`, `corLimiar` | DF%/DV% em Despesas |
| `DropZone` | `onArquivo`, `arquivo`, `aceitar`, `titulo`, `subtitulo`, `grande` | Importações (hero + dialog) |

## Layout e IA (src/components/layout, src/components/ai)

| Componente | Props principais | Usado em |
|---|---|---|
| `FloatingSidebar` | `colapsado`, `onToggle`, `onAbrirBusca` | AppLayout (vidro, rail, drawer mobile) |
| `Topbar` | `onAbrirBusca`, `onAbrirMenuMobile` | AppLayout |
| `CommandPalette` | `aberto`, `onFechar` | AppLayout (Ctrl+K) |
| `AuthShell` | `children` | login/cadastro/onboarding (painel de marca + vidro) |
| `AiChatPanel` | — (global; abre via `EVENTO_ABRIR_ASSISTENTE`) | AppLayout; assistente de cadastro |

## Classes CSS do design system (src/index.css)

`.glass`, `.glass-lg`, `.glass-subtle`, `.glass-dark`, `.bg-app`, `.grain`, `.tnum`, `.pulse-soft`, `.float-y`
