# AUDITORIA — Estado inicial do redesign (2026-12-15)

## Inventário

```
src/
  App.tsx                      rotas: / login cadastro onboarding +
                               insumos pre-preparos(/:id) produtos(/:id)
                               despesas projecao configuracoes importacoes(/:id)
  components/
    EmBreve.tsx                placeholder legado (candidato a remoção)
    layout/AppLayout.tsx       sidebar fixa verde atual (será substituída pela FloatingSidebar)
    ui/                        badge button card dialog empty-state input label
                               page-header skeleton table
  features/
    auth/        LoginPage CadastroPage
    onboarding/  OnboardingPage (criar_restaurante)
    dashboard/   DashboardPage (faixa alertas, KPIs, 6 blocos)
    insumos/     InsumosPage (CRUD, variação, badge desatualizado)
    pre-preparos/ PrePreparosPage (lista + detalhe com ficha em cascata)
    produtos/    ProdutosPage (lista por categoria + detalhe c/ painel de preço, canais)
    despesas/    DespesasPage (faturamento, fixas, variáveis, índices)
    projecao/    ProjecaoPage (cenários via vw_cenarios_resumo + itens)
    configuracoes/ ConfiguracoesPage (restaurante, canais, categorias, fornecedores)
    importacao/  ImportacaoPage (upload/drag básico) + RevisaoImportacao (tabela editável,
                 vínculo de insumo, criar-insumo-rápido, confirmar/descartar/rascunho,
                 polling 3s)
  hooks/useRestaurante.ts      restaurante do usuário logado
  lib/
    supabase.ts                client com db.schema='precifica'
    database.types.ts          gerado do projeto ljruaulzadrphupyevrx
    calculos/                  fórmulas puras + 19 testes Vitest
    formatadores.ts            moeda/percentual/statusProdutoLabel
    auth.tsx                   AuthProvider
supabase/
  migrations/ 0001_precifica_schema.sql, 0002_storage_importacoes.sql
  functions/extrair-importacao/ DEPLOYADA — XML direto; imagem/PDF/texto via
    OpenRouter gpt-4o-mini; fornecedor_de_para + buscar_insumos_similares
```

## Estado técnico

- React 19, Vite 6, TS, Tailwind v4, React Query, RHF+Zod, Recharts, lucide, sonner.
- `@tanstack/react-table` v9 e `shadcn-typography` instalados mas pouco usados.
- **`motion` NÃO está instalado** (foi removido no revert) — instalar na E1.
- lint ✅ · 19 testes ✅ · build ✅ (bundle ~838 kB — code-splitting na E10).
- Supabase `ljruaulzadrphupyevrx`: migrations 0001+0002 aplicadas, schema `precifica`
  exposto no PostgREST, grants ok, bucket `importacoes` ok, função deployada,
  secrets: `OPENROUTER_API_KEY` (opcional `LLM_MODEL`).
- Conta de teste: `eduardo.daflon@precifica.app` — restaurante "Restaurante Teste Devin"
  com insumo, produto+ficha, despesa e cenário de exemplo.

## Conformidade com o spec original (precifica_prompt_devin.md)

Completo: auth/onboarding, despesas, insumos, pré-preparos, produtos+painel de preço,
projeção, dashboard básico, importação (upload → função → revisão → confirmar),
módulo calculos com testes, RLS isolado.

Faltando do spec:
- Realtime no status da importação (hoje só polling 3s).
- Curva ABC de insumos e "margem por categoria" no dashboard.
- Mini-simulador de preço no detalhe do produto.
- Resumo de impacto antes de confirmar nota (parcialmente implementado).
- Testes de componentes (só `calculos` tem).
- Selo de pendências no menu (implementado em /importacoes, conferir).

## Assets de referência na raiz

PNGs de mockup: sidebar verde-escuro, KPIs em cards brancos, selos âmbar, fundo creme.
Vídeos (codexrui.com, analisados por frames): Spectra dashboard claro, AI Sidebar
flutuante de vidro escuro, Payment Checkout, Drop-file-to-upload animado.

## Divergências

- IA no spec dizia Claude/Anthropic → **decidido OpenRouter gpt-4o-mini** (DECISOES.md).
- `motion` consta como instalado na doc antiga → na verdade foi removido; reinstalar.
