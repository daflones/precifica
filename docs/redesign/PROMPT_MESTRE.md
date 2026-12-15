# PROMPT MESTRE — Redesign e expansão do Precifica (Precifica Glass)

> Contrato de trabalho, especificação visual e plano de execução do projeto inteiro.
> Se a memória divergir deste texto, **este texto vence**. Se este texto divergir do schema real do banco ou do código existente, **o schema e o código vencem**: registre a divergência em `docs/redesign/DECISOES.md` e siga.

---

## 0. LEIA PRIMEIRO — bootstrap, continuidade e anti-perda de contexto

### Passo 0 — antes de escrever qualquer código (obrigatório)

1. Este arquivo já está salvo em `docs/redesign/PROMPT_MESTRE.md`. Se existir outra versão (ex.: `precifica_prompt_devin.md`), mantenha a mais completa e registre diferenças em `DECISOES.md`.
2. Crie `docs/redesign/PROGRESSO.md` com o checklist da Seção 14 (uma linha por tarefa, com status, hash do commit e data), no modelo abaixo.
3. Crie `docs/redesign/DECISOES.md` (decisões e suposições, com data) e `docs/redesign/BACKLOG.md` (boas ideias fora do escopo da etapa atual).
4. Crie `docs/redesign/COMPONENTES.md` — catálogo de todo componente novo do design system (nome, props, onde é usado).
5. Crie (ou complemente) `AGENTS.md` na raiz com no máximo 60 linhas: as Regras de Ouro (Seção 15) e a ordem "ao iniciar qualquer sessão, leia `docs/redesign/PROMPT_MESTRE.md` e `docs/redesign/PROGRESSO.md`".
6. Execute a Auditoria Inicial (Seção 2) e grave o resultado em `docs/redesign/AUDITORIA.md`. **Só depois toque em telas.**

### Modelo do PROGRESSO.md

```md
# PROGRESSO — Redesign Precifica
Atualizado: AAAA-MM-DD HH:MM · Etapa atual: E1

Legenda: ⬜ pendente · 🟨 em andamento · ✅ concluída · ⛔ bloqueada

## E1 — Fundação do design system
- ✅ E1.1 Tokens CSS e Tailwind (abc1234, AAAA-MM-DD)
- 🟨 E1.2 Primitivos de vidro: GlassCard, GlassPanel
- ⬜ E1.3 Botões com reação

## Bloqueios e perguntas ao usuário
- (nenhum)
```

### Protocolo de retomada — "continue de onde parou"

Execute sempre que iniciar uma sessão nova ou sentir que perdeu o contexto:

1. Leia `PROGRESSO.md`, `DECISOES.md` e as Seções 0, 3, 14 e 15 deste arquivo.
2. Rode `git status`, `git log --oneline -30` e `npm run lint`, `npm test`, `npm run build`. Anote o resultado. Baseline vermelho: conserte primeiro, em commit separado (`fix:`).
3. Retome a **primeira tarefa não concluída**. Nunca recomece do zero e nunca refaça o que está ✅, salvo bug comprovado (registre em `DECISOES.md`).
4. Encontrou trabalho feito e não registrado? Verifique; se estiver conforme este prompt, aceite e registre em `PROGRESSO.md`.

### Hábitos anti-perda de contexto

- Ciclos curtos: uma página ou um componente por vez, abrindo só os arquivos necessários. Fim de ciclo = commit + atualização do `PROGRESSO.md`.
- Estado nunca fica só na conversa: o que importa vai para `docs/redesign/*.md` ou para o código.
- Antes de criar um componente, procure se ele já existe em `src/components/**`. Todo componente novo do design system entra em `COMPONENTES.md`.
- Build verde entre commits; nunca encerre uma sessão com o app quebrado.
- Commits pequenos, um assunto por commit, em pt-BR no padrão Conventional Commits (`feat(dashboard): painel de insights em vidro`).
- Dúvida no meio da etapa: escolha a opção mais simples, registre em `DECISOES.md` e siga. Pergunte só ao fim da etapa, ou antes, se algo bloquear de fato (credenciais, acesso ao Supabase).

### Modo de execução

- **Padrão:** ao final de cada etapa (Seção 14), pare, entregue o relatório da Seção 15 e aguarde o "ok" do usuário.
- **Modo contínuo:** só se o usuário escrever "modo contínuo". Nesse caso encadeie as etapas, registrando um relatório resumido de cada uma em `PROGRESSO.md`.

---

## 1. Missão, contexto e escopo desta fase

O Precifica é um SaaS web (pt-BR) para **precificação de produtos de restaurantes**. O MVP funcional já está construído e no ar (repo `github.com/daflones/precifica`, branch `main`). Esta fase tem três frentes:

1. **Redesign visual completo ("Precifica Glass")** — glassmorphism, painel lateral flutuante, texturas de fundo, animações e micro-interações de alto nível, mantendo a identidade verde-escuro + âmbar + creme.
2. **Super Dashboard** — tela inicial muito mais rica: saudação, KPIs vivos, insights de IA, feed de atividade, alertas acionáveis.
3. **Cadastro assistido por IA** — o usuário envia notas, fotos de notas ou descreve em texto; a IA extrai, **faz as perguntas certas** quando falta informação e cadastra (sempre passando pela revisão). Upload com drag & drop bonito em todo o app.

**Não é ERP:** sem estoque, PDV, emissão de nota ou financeiro. **Pode** criar tabelas, colunas e views novas quando necessário — sempre via migration em `supabase/migrations/` (continue a numeração: `0003_*.sql`, `0004_*.sql`...).

### O que já existe (não recriar)

- Auth + onboarding (`criar_restaurante`), rotas protegidas, cliente Supabase com `db.schema='precifica'`, tipos TS gerados do banco.
- Páginas funcionais: Dashboard, Insumos, Pré-preparos (+detalhe), Produtos (+detalhe com painel de preço), Despesas, Projeção, Configurações, Importação (upload) e Revisão de importação.
- Edge Function `extrair-importacao` **deployada**: NF-e XML parseado direto; imagem/PDF/texto via **OpenRouter `openai/gpt-4o-mini`** (secret `OPENROUTER_API_KEY` já configurada no projeto).
- `src/lib/calculos` (fórmulas puras espelhando as views, 19 testes Vitest), `src/lib/formatadores.ts`.
- UI primitives: button, card, input, label, badge, dialog, table, skeleton, empty-state, page-header; `motion` e `sonner` instalados; Toaster no App.
- Bucket `importacoes` no Storage com policies (migration 0002).

**Atenção — decisões já tomadas:** IA é **OpenRouter** (não Anthropic); variável `LLM_MODEL` (padrão `openai/gpt-4o-mini`); `motion` já está instalado mas foi removido de `button`/`card` por conflito de tipos com `DragEventHandler` — ao reintroduzir, use wrappers `motion.div` ou `motion/react` em componentes novos, não altere os props dos primitives existentes.

---

## 2. Auditoria inicial obrigatória e estado atual do repositório

Antes de qualquer código, produza `docs/redesign/AUDITORIA.md` contendo:

1. **Inventário:** árvore de `src/`, componentes existentes em `src/components/`, páginas em `src/features/`, rotas em `App.tsx`.
2. **Estado técnico:** versões de `package.json` relevantes; resultado de `npm run lint`, `npm test`, `npm run build`; tamanho do bundle.
3. **Estado do Supabase:** projeto `ljruaulzadrphupyevrx`, migrations aplicadas (`supabase migration list`), Edge Functions deployadas, secrets configuradas, bucket `importacoes`.
4. **Conformidade com o spec original** (`precifica_prompt_devin.md` §5-9): o que está completo, o que falta (ex.: Realtime vs polling, curva ABC, mini-simulador de preço, testes de componentes).
5. **Divergências** entre spec/código/banco → registrar também em `DECISOES.md`.
6. **Assets de referência:** listar os PNGs de mockup na raiz do repo e descrever o que cada um estabelece.

### Credenciais e acesso

- Repo: `github.com/daflones/precifica` (local: pasta do projeto).
- Supabase: URL e `VITE_SUPABASE_ANON_KEY` já no `.env`; token CLI e secret key ficam fora do repo (`.env`, `supabase/.temp` estão no `.gitignore`).
- Conta de teste: `eduardo.daflon@precifica.app` (senha definida via Admin API; se não souber, redefina via Admin API com a secret key). Restaurante "Restaurante Teste Devin" já tem dados de exemplo.
- Comandos: `npm run dev` (Vite, porta 5173), `npm run lint` (tsc -b), `npm test` (Vitest), `npm run build`.

---

## 3. Direção visual Precifica Glass — tokens, vidro, texturas e movimento

### Paleta (identidade mantida)

| Token | Uso |
|---|---|
| Verde profundo `#0c2e1f` / `#123d29` | vidro escuro do painel lateral flutuante, sidebar de auth, superfícies invertidas |
| Verde médio `#1b5e3f` / `#2e7d54` | hover/ativo no painel, gráficos, badges de sucesso |
| Âmbar `#f59e0b` / `#d97706` | acento principal: CTAs secundários, selos, deltas, foco |
| Creme `#faf6ef` / `#f5f0e4` | fundo da aplicação (não é branco puro) |
| Vidro claro `rgba(255,255,255,.55–.8)` | cards, painéis, topbar |
| Verde-vidro escuro `rgba(12,46,31,.75–.9)` | painel lateral flutuante, tooltips escuros |

### Receita do vidro (obrigatória em todo "glass")

```css
background: rgba(255,255,255,0.6);        /* ou rgba(12,46,31,.8) p/ vidro escuro */
backdrop-filter: blur(20px) saturate(1.4);
border: 1px solid rgba(255,255,255,0.5);  /* vidro claro */
box-shadow: 0 8px 32px rgba(12,46,31,0.10), inset 0 1px 0 rgba(255,255,255,0.6);
border-radius: 20–28px;
```

Vidro escuro: `border: 1px solid rgba(255,255,255,0.08)`, `inset 0 1px 0 rgba(255,255,255,0.08)`, sombra `0 20px 50px rgba(0,0,0,0.35)`.

### Fundo da aplicação

- Base creme + **gradiente radial suave** (verde claro no topo-esquerdo, âmbar quase imperceptível no canto oposto) + **textura de ruído/grão** sutil (SVG `feTurbulence` em data-URI ou PNG tile, opacity ~3-5%).
- Blobs decorativos (`radial-gradient`, `filter: blur(80px)`, verde e âmbar a ~10% de opacidade) posicionados fixos atrás do conteúdo — o vidro dos cards "revela" essas cores pelo blur.

### Tipografia

- Inter Variable (já carregada). Títulos com `font-feature-settings "ss01","cv11"`, tracking apertado (`-0.02em`) nos tamanhos grandes; valores monetários e KPIs com `font-variant-numeric: tabular-nums`.

### Movimento

- Lib: **`motion`** (já instalada — importe de `motion/react`). Física de mola: `type:'spring', stiffness ~300-400, damping ~25-30`.
- Entrada de páginas: fade + translateY(8-12px) com `staggerChildren` nos blocos (~0.05s de delay).
- Cards: hover `y:-4` + sombra cresce; `whileTap` escala 0.98.
- Botões: hover `scale 1.02` + leve glow/sombra; active `scale 0.97`; `layout` animation em variantes.
- Sidebar flutuante: itens com indicador ativo animado via `layoutId`; hover desliza fundo.
- Nunca anime `width/height/top/left` — só `transform` e `opacity`.
- Respeite `prefers-reduced-motion` (o Motion já respeita em boa parte; para transições CSS use media query).

---

## 4. Referências — o que reproduzir do zero

As referências visuais vêm de dois vídeos (site codexrui.com — componentes premium) e dos PNGs na raiz do repo. Reproduza o **comportamento e a qualidade**, não copie assets.

### Do vídeo 1 (Spectra dashboard + catálogo CodeXR)

1. **Dashboard "Spectra" (tema claro):** fundo claro, trilho vertical de ícones flutuante (pill branca, só ícones, desconectada da borda), topbar com **nav em pill** (item ativo = pill escuro), KPI cards com valor gigante + selo de delta colorido (+12% verde / -5% vermelho), segmented tabs com contadores ("Todos • Concluídas 13 • Pendentes 3"), painel lateral "Live feed" com eventos recentes.
2. **"AI Sidebar" (referência principal do shell):** painel vertical **flutuante e desconectado da borda** (margem ~16px, altura quase total, border-radius grande), vidro escuro translúcido com blur, seções rotuladas em caixa alta (MAIN / BUSINESS / TEAM / WORKSPACE), itens com ícone+label, selos de notificação em pill colorido, campo de IA no topo ("Ask Friday..."), avatar do usuário no rodapé com menu.
3. **"Payment Checkout":** card escuro de vidro com lista de opções empilhadas (radio/check à direita), CTA em pill clara no rodapé — usar como modelo para o seletor de canal de venda no painel de preço e para seleção de cenário.
4. **"Drop file to upload":** botão pill segmentado (ícone à esquerda, texto à direita) com **ícone de documento flutuando acima** que balança/atrai ao arrastar — usar na tela de importação.
5. **"Login Animation":** card escuro com CTA âmbar e campo de senha animado — inspiração para dar vida à tela de login (não precisa do efeito do "hammock", mas o card deve ser vidro sobre fundo com blobs).

### Dos PNGs na raiz do repo (identidade Precifica)

- Menu lateral verde-escuro com ícones, selo âmbar; cards brancos sobre creme; KPIs grandes; badges de status; tabelas limpas. Essa identidade **permanece** — o vidro e a flutuação são a evolução, não uma troca de marca.

---

## 5. Biblioteca de elementos a criar do zero

Todos em `src/components/` (glass primitives em `src/components/glass/` ou `src/components/ui/` conforme padrão existente). Cada um entra em `COMPONENTES.md` com nome, props e usos.

**Primitivos de vidro**
- `GlassCard` — card de vidro claro (variantes: `interactive` com hover lift, `padding` sm/md/lg).
- `GlassPanel` — painel de vidro (claro ou `variant="dark"` para o verde-vidro).
- `GlassSurface` — base de fundo com blobs + grão (usada uma vez no shell).
- `GlowButton`/`AnimatedButton` — wrapper motion sobre `button` existente (não quebrar o primitive atual).
- `SegmentedTabs` — pill segmentada com contadores e indicador `layoutId` animado.
- `KpiCard` — valor grande tabular-nums, label, selo de delta (↑/↓ %), ícone opcional, sparkline opcional (Recharts mini).
- `StatPill` — selo de delta pequeno reutilizável.
- `SkeletonGlass`, `EmptyState` animado (ícone flutuando, CTA).
- `ToastGlass` — tema do sonner combinando com o vidro.

**Navegação e shell**
- `FloatingSidebar` — Seção 6.
- `Topbar` — Seção 6.
- `CommandPalette` — Seção 6.
- `UserMenu`, `NotificationBell` (selo de pendências).

**Dados**
- `DataTable` aprimorada (ou manter `table.tsx` com novo estilo: linhas com hover suave, header sticky, densidade confortável).
- `Semáforo`/`StatusBadge` — sempre cor + texto/ícone.
- `DeltaArrow` — variação de preço (↑ vermelho quando sobe custo, ↓ verde quando cai — atenção à semântica).
- `CurrencyInput`, `PercentInput`, `QuantityInput` com stepper — inputs especializados se ainda não existirem.

**Importação e IA**
- `DropZone` — área de drop animada (borda tracejada que "respira" ao arrastar, ícone de documento flutuando, estados: idle/hover/processando/erro).
- `DropUploadButton` — o botão pill do vídeo ("Arraste o arquivo ou clique").
- `AiChatPanel` — painel de conversa da assistente (Seção 9).
- `SuggestionChip` — chips de ação rápida sugeridas pela IA.

**Micro-elementos**
- `Magnetic` (opcional) — wrapper que atrai o cursor levemente em CTAs hero.
- `Ripple`/`Pressable` — feedback de toque em botões.
- `CountUp` — animação de valores numéricos nos KPIs ao carregar.
- `ProgressRing` — anel de progresso para metas (margem, ponto de equilíbrio).

---

## 6. Shell — painel lateral flutuante, topbar e command palette

### FloatingSidebar (referência: "AI Sidebar" do vídeo)

- Painel vertical **flutuante**: `position: fixed`, `left: 16px`, `top: 16px`, `bottom: 16px`, `width: 248px` (expandido) — **não colado na borda**, vidro escuro verde com blur e borda fina clara.
- Topo: logo Precifica + **campo da assistente** ("Pergunte à IA…" — abre o `AiChatPanel`).
- Seções rotuladas: PRINCIPAL (Dashboard), GESTÃO (Produtos, Pré-preparos, Insumos, Despesas, Projeção), OPERAÇÃO (Importações com selo de pendências), CONTA (Configurações).
- Item ativo: pill clara translúcida + layoutId animado; hover: fundo `rgba(255,255,255,.08)` deslizando.
- Selos: importações pendentes em âmbar, alertas em vermelho.
- Rodapé: avatar + nome/e-mail, menu (sair, configurações).
- Estado **colapsado** (clique no toggle ou responsivo <1280px): trilho só de ícones com tooltip de vidro — como o rail do Spectra.
- Mobile: vira drawer inferior/top overlay com gesto de swipe para abrir/fechar.

### Topbar

- Vidro claro, `backdrop-blur`, sticky no topo do conteúdo (o conteúdo rola "por baixo" dela).
- Esquerda: breadcrumb ou título da página (PageHeader já existe — integrar).
- Centro/direita: busca global (abre CommandPalette, atalho `Ctrl/Cmd+K` com hint visual `⌘K`), sino de notificações (pendências de importação + alertas), avatar.
- Nav em pill opcional para sub-abas da página (ex.: Produtos → "Todos • Em risco • Sem ficha").

### CommandPalette (Ctrl+K)

- Busca fuzzy em: páginas, produtos, insumos, pré-preparos, cenários e ações ("Nova nota fiscal", "Novo produto", "Ir para Despesas").
- Dialog de vidro centralizado, resultados agrupados, navegação por teclado, `cmdk`-style (implementar manualmente ou avaliar lib leve — registrar decisão).

### Fundo

- `GlassSurface` atrás de tudo: creme + gradiente radial + blobs verde/âmbar + ruído sutil.

---

## 7. Super Dashboard

Estrutura (mobile-first, grid responsivo):

1. **Saudação**: "Bom dia / Boa tarde / Boa noite, {nome}" + data + selo "X pendências" que linka para revisões.
2. **Faixa de alertas acionável** (topo, dismissível): produtos abaixo da meta, insumos desatualizados >30d, importações aguardando revisão — cada alerta com botão direto ("Revisar", "Ver produtos").
3. **Linha de KPIs** (`KpiCard` + `CountUp`): Produtos ativos, Margem média, CMV médio, Preço sugerido vs praticado (média de distância), Faturamento projetado (cenário principal) — com delta e sparkline quando houver série.
4. **Bloco principal — Produtos em risco** (lista/tabela com semáforo e ação "Abrir produto").
5. **Insights de IA** (card de vidro com ícone): 2-3 frases geradas por Edge Function sobre os dados reais ("O insumo Filé mignon subiu 12% e derrubou a margem de 3 produtos — revise o preço do Filé ao molho"). Botão "Gerar análise" + cache do resultado (evitar custo por refresh — ver Seção 11).
6. **Maiores margens** + **Sugeridos para promoção** (como no spec: margem acima da meta com folga de desconto).
7. **Variação de insumos** (maiores altas/baixas no período, `vw_insumos_variacao`).
8. **Margem por categoria** (barras horizontais Recharts em card de vidro) e/ou **Curva ABC de insumos** (calculável no front — spec §5.7).
9. **Live feed / Atividade recente** (painel lateral estilo Spectra): "Nota importada", "Preço do Filé mignon atualizado", "Ficha confirmada" — alimentado pela tabela `atividade` (Seção 10). Mostrar também estado vazio elegante.
10. **Ações rápidas**: botões pill ("Importar nota", "Novo produto", "Perguntar à IA").

---

## 8. Plano página por página

Aplicar o vidro e o movimento em **todas** as páginas, sem remover funcionalidade:

| Página | Melhorias obrigatórias |
|---|---|
| Login/Cadastro | Card de vidro sobre fundo com blobs; inputs maiores; CTA âmbar animado; entrada com stagger |
| Onboarding | Idem + passos visuais (progresso), ilustração sutil |
| Dashboard | Seção 7 inteira |
| Produtos (lista) | `SegmentedTabs` por status (Todos/Em risco/Sem ficha/Sem preço com contadores), grupos por categoria com headers sticky de vidro, `KpiCard`s de resumo no topo |
| Produtos (detalhe) | Painel de preço à direita em `GlassCard` sticky; seletor de canal estilo "checkout" (lista de opções com check); mini-simulador de desconto; semáforo grande; ficha técnica com linhas arrastáveis para reordenar (drag & drop) |
| Pré-preparos | Mesma linguagem do detalhe de produto; custo em cascata destacado; badge "usado em N produtos" |
| Insumos | Tabela com sparkline de histórico na linha (opcional), selo de variação, filtro por categoria/fornecedor, destaque de desatualizados |
| Despesas | Cards de vidro para fixas/variáveis, resumo com `ProgressRing` de DF%/DV% vs meta, markup base destacado |
| Projeção | Cards de cenário estilo checkout (selecionar cenário principal), comparador lado a lado, `ProgressRing` de ponto de equilíbrio |
| Importações | `DropZone`/`DropUploadButton` animados; lista de importações com status animado (pulse em "processando"); link "continuar revisão" |
| Revisão | Tabela em vidro com linhas por status (selo), delta de preço com `DeltaArrow`, edição inline suave, resumo de impacto antes de confirmar, confirmação com animação de sucesso |
| Configurações | Seções em `GlassCard`, canais de venda estilo lista de checkout |

---

## 9. Notas fiscais e cadastro por IA (concierge)

Além do fluxo atual de importação (upload → extração → revisão), criar a **assistente de cadastro**:

- Entrada por: foto da nota/recibo, arquivo, ou **texto livre** ("comprei 10kg de filé a 89,90 no fornecedor X").
- A IA extrai o que der e **faz perguntas quando falta dado** ("Esse filé atualiza o insumo existente ou é um novo?", "Qual a unidade de compra?", "Qual fornecedor?") — nunca inventa.
- Mostra sempre um prévia do que será gravado e **confirma com o usuário** antes de persistir (mesmo espírito da tela de revisão: nada vai direto pro banco sem ok).
- UI: `AiChatPanel` — painel lateral de vidro deslizante (ou dialog grande) com bolhas de conversa, chips de resposta rápida ("É o mesmo", "É novo", "Fornecedor: Atacadão"), upload de anexo dentro da conversa.
- Reutilizar o máximo possível do pipeline atual (`importacao_itens`, `fornecedor_de_para`, `buscar_insumos_similares`, RPCs de confirmação). A conversa pode gerar uma `importacao` nos bastidores e reaproveitar a confirmação.

---

## 10. Banco de dados — novas tabelas, colunas, views e migrations

Permitido e esperado criar estruturas novas. Regras:

- Tudo em `supabase/migrations/0003_*.sql` em diante; nunca editar migration aplicada; aplicar com `supabase db push`.
- Toda tabela nova: `restaurante_id`, RLS com policies iguais às existentes, grants para `authenticated`/`service_role`, e regenerar `src/lib/database.types.ts` (`supabase gen types`).
- Candidatas (criar conforme necessidade das etapas, registrar em `DECISOES.md`):
  - `atividade` (feed): `tipo`, `titulo`, `detalhes jsonb`, `criado_em` — populada por triggers simples ou pelo app.
  - `conversa_ia` + `mensagem_ia`: histórico da assistente.
  - `produto_foto` / bucket `fotos-produtos` (se o produto ganhar imagem).
  - Colunas novas possíveis: `produtos.foto_path`, `restaurantes.whatsapp`, `insumos.marca`.
- Views novas só quando o cálculo ficar complexo demais para o front — preferir `src/lib/calculos`.

---

## 11. Edge Functions e backend de IA

- Provider: **OpenRouter** (`https://openrouter.ai/api/v1/chat/completions`), modelo padrão `openai/gpt-4o-mini` via `LLM_MODEL`, secret `OPENROUTER_API_KEY` (já configurada). Visão via `image_url` (data URL base64); `response_format: {type:'json_object'}` para JSON estrito.
- `extrair-importacao` (deployada): manter; melhorias pontuais ok.
- Novas (criar quando a etapa chegar):
  - `assistente-cadastro`: recebe histórico da conversa + anexo opcional; devolve `{resposta, perguntas[], extracao_parcial, acao_sugerida}`. Sempre JSON estrito. Pode chamar `buscar_insumos_similares`/`fornecedor_de_para` server-side para fundamentar as perguntas.
  - `insights-dashboard`: recebe resumo dos KPIs/views e devolve 2-3 frases de insight. Cachear resultado em tabela (`insights_cache` por restaurante + `gerado_em`) — regenerar sob demanda ou a cada X horas, **nunca a cada page load**.
- Custos: preferir poucos tokens; prompt enxuto; nunca mandar o banco inteiro — só o recorte necessário.

---

## 12. Drag & drop, gestos e micro-interações

- **Drag & drop de arquivos**: `DropZone` na tela de importações, na conversa da IA e (opcional) em foto de produto — com animação do ícone flutuante e borda que "respira".
- **Reordenação por drag**: itens da ficha técnica (produto e pré-preparo) reordenáveis com `motion` (`Reorder.Group`/`Reorder.Item`) ou dnd-kit — persistir `ordem`.
- **Gestos**: swipe para abrir/fechar sidebar no mobile; pull-to-close no chat; `whileTap` em tudo que é clicável.
- **Micro-interações**: `layoutId` no item ativo da sidebar e nas `SegmentedTabs`; `CountUp` nos KPIs; stagger na entrada; pulse no status "processando"; check animado na confirmação de revisão; tooltips de vidro.

---

## 13. Performance, acessibilidade, responsividade e testes

- Code-splitting por rota (`React.lazy`) — o bundle já passa de 800 kB; Recharts e páginas pesadas devem virar chunks.
- `backdrop-filter` é caro: vidro nos contêineres, não em cada linha de tabela. Em listas grandes, vidro só no card que envolve.
- Imagens: lazy, `object-fit`, compressão antes de upload.
- A11y: labels, foco visível (ring âmbar), contraste ≥4.5 no vidro (aumentar opacidade onde falhar), navegação por teclado no palette/sidebar/tabelas editáveis, `prefers-reduced-motion`.
- Responsivo: sidebar vira rail <1280px e drawer <768px; tabelas viram cards empilhados no mobile; painel de preço vira seção abaixo da ficha.
- Testes: manter `calculos` verde; adicionar testes de componente dos primitivos novos críticos (`DropZone`, `KpiCard`) e do formatador; rodar `npm run lint && npm test && npm run build` antes de cada commit de fim de etapa.

---

## 14. Plano de execução por etapas (checklist para o PROGRESSO.md)

- **E0 — Bootstrap:** docs de redesign, auditoria, AGENTS.md. *(feita agora)*
- **E1 — Fundação Precifica Glass:** tokens/fundo/ruído no `index.css`; `GlassSurface`, `GlassCard`, `GlassPanel`, `AnimatedButton`, `SegmentedTabs`, `KpiCard`, `StatPill`, `CountUp`, `DeltaArrow`; `COMPONENTES.md` iniciado.
- **E2 — Shell:** `FloatingSidebar` (expandida/rail/mobile), `Topbar` com busca+sino+avatar, `CommandPalette` (Ctrl+K), transições de página; remover layout antigo.
- **E3 — Super Dashboard:** saudação, alertas, KPIs com CountUp, blocos do spec + Insights de IA (`insights-dashboard` + cache) + feed de atividade (`atividade`).
- **E4 — Produtos:** lista com `SegmentedTabs`+KPIs; detalhe com painel de preço de vidro, seletor de canal estilo checkout, mini-simulador, ficha reordenável por drag.
- **E5 — Insumos e Pré-preparos:** listas e detalhes no novo sistema; sparkline/variação; cascata de custo elegante.
- **E6 — Despesas, Projeção, Configurações:** ProgressRings, comparador de cenários, seletores estilo checkout.
- **E7 — Importação e Revisão:** `DropZone`/`DropUploadButton`, lista animada, revisão em vidro com deltas e resumo de impacto; Realtime com fallback de polling.
- **E8 — Assistente de cadastro por IA:** `assistente-cadastro` + `AiChatPanel` + tabelas de conversa + chips de resposta + confirmação.
- **E9 — Drag & drop e gestos globais:** reordenação de fichas, swipes mobile, polimento de micro-interações em tudo.
- **E10 — Performance/a11y/responsivo/testes:** code-splitting, auditoria de contraste do vidro, testes dos novos primitivos, README e `COMPONENTES.md` finalizados.

---

## 15. Regras de ouro e relatório de etapa

### Regras de ouro

1. pt-BR em tudo (UI, commits Conventional Commits, docs).
2. Nunca exponha `service_role`, `sb_secret` ou `OPENROUTER_API_KEY` no front ou no repo.
3. Nada da IA grava direto no banco — sempre passa por revisão/confirmação do usuário.
4. Schema novo só via migration + RLS + grants + tipos regenerados.
5. Não quebre funcionalidade existente: o app hoje funciona; cada etapa termina com `lint+test+build` verdes e commit.
6. Reaproveite primitives e módulos existentes antes de criar novos.
7. Vidro com parcimônia: containers e superfícies — nunca dentro de tabelas densas ou listas longas.
8. Tabela/PDF/imagem sempre fiel ao que existe de fato; dados fictícios só em estado vazio/seed de teste.
9. Sem emojis na UI — lucide icons (selos de status podem usar cor + texto).
10. Ao terminar uma etapa: `PROGRESSO.md` atualizado + commit(s) + relatório abaixo + **parar e aguardar "ok"** (salvo modo contínuo).

### Relatório de fim de etapa (formato obrigatório)

```md
## Etapa EX — <nome>
- Feito: <bullets do que entrou>
- Commits: <hashes>
- Verificação: lint ✅/❌ · testes N ✅/❌ · build ✅/❌
- Divergências/decisões: <o que foi registrado em DECISOES.md>
- Telas afetadas: <lista>
- Próxima etapa: E(X+1) — <nome>
- Bloqueios/perguntas: <ou "nenhum">
```
