# Prompt para o Devin – Precifica (SaaS de precificação para restaurantes)

## 1. Missão

Construa o **Precifica**, um SaaS web (pt-BR) com um único foco: **precificar os produtos de restaurantes**. O usuário cadastra insumos, pré-preparos e produtos (com ficha técnica), informa despesas fixas e variáveis, e o sistema calcula custo, preço de venda sugerido, markup, margem e CMV, além de projeção de faturamento e um dashboard com insights. Importações por IA (nota fiscal e fichas) passam **sempre por uma tela de revisão** antes de gravar.

Não é ERP: **sem** estoque, PDV, emissão de nota ou financeiro. **Fora do escopo agora:** matriz de engenharia de cardápio e importação de relatório de vendas (fase 2).

## 2. Anexos de referência (leia antes de começar)

1. **Descrição do projeto e esquema de telas** (documento exportado): telas, fluxos, fórmulas e roadmap. É a fonte da verdade funcional.
2. **Mockup do Dashboard** (imagem): referência de visual e estrutura (menu lateral escuro, KPIs, cards de insights). Use o mesmo estilo nas demais telas.
3. **`precifica_schema.sql`**: schema completo do Supabase, **já aplicado** no projeto pelo responsável. Não recrie tabelas; qualquer mudança vira uma migration nova em `supabase/migrations/`.

Se algo no documento conflitar com o schema SQL, o **schema SQL vence** (ele é mais recente nos detalhes de cálculo, ex.: o fator de correção multiplica o custo).

## 3. Stack obrigatória

- **Front-end:** React + Vite + TypeScript (SPA), React Router, TanStack Query, Tailwind CSS + shadcn/ui, React Hook Form + Zod, Recharts, `@supabase/supabase-js`.
- **Back-end:** Supabase (Postgres, Auth, Storage, Realtime, Edge Functions em Deno). **Não crie servidor próprio.**
- **IA:** API do Claude, chamada **somente dentro de Edge Functions** (a chave nunca vai para o front).
- **Testes:** Vitest para os cálculos e componentes críticos.
- **Variáveis de ambiente:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no front; `ANTHROPIC_API_KEY` (e opcional `CLAUDE_MODEL`, padrão `claude-sonnet-5-5`) como secrets das Edge Functions. Crie `.env.example`.

## 4. Como o schema funciona (resumo do que você precisa saber)

- **Multi-tenant:** toda tabela tem `restaurante_id` e RLS. O usuário só enxerga restaurantes em `membros`. No primeiro acesso, chame a RPC `criar_restaurante(p_nome)`, que cria o restaurante, o vínculo de dono, canais e categorias padrão.
- **Percentuais** vêm em pontos percentuais (12.5 = 12,5%). Dinheiro em `numeric`. Formate como R$ em pt-BR e evite acumular erros de ponto flutuante (arredonde só na exibição).
- **Insumo:** `preco_compra` é o preço de 1 `unidade_compra`; `qtd_por_embalagem` está em `unidade_uso` (g, ml ou un); `custo_unitario` é calculado pelo banco: `preco_compra / qtd_por_embalagem × fator_correcao`. Ao alterar preço, o trigger grava `insumo_precos_historico` sozinho.
- **Ficha técnica:** `ficha_itens.quantidade` fica sempre na unidade de uso do insumo (ou unidade de rendimento do pré-preparo). A UI pode permitir digitar em kg/L e converter (use a mesma lógica de `converter_quantidade`).
- **Cálculos prontos no banco (use-os, não reimplemente à toa):**
  - `vw_produtos_precificacao`: custo, preço sugerido, markup, CMV%, margem de contribuição, lucro líquido, `desconto_max_seguro_pct` e `status` (`ok`, `abaixo_meta`, `sem_ficha`, `sem_preco`) por produto.
  - `vw_restaurante_indices`: DF%, DV% e markup base.
  - `vw_pre_preparos_custo`, `vw_insumos_variacao`, `vw_insumos_desatualizados`, `vw_cenario_itens_calc`, `vw_cenarios_resumo`, `vw_dashboard_kpis`.
  - Funções: `produtos_afetados_por_insumo`, `preco_sugerido_canal`, `buscar_insumos_similares`, `custo_unitario_pre_preparo`.
- **Fórmula central:** `preço sugerido = custo da porção ÷ (1 − (DV% + DF% + lucro%))`.
- **Lado do cliente:** crie também um módulo TypeScript puro `src/lib/calculos` com as mesmas fórmulas, testado com Vitest, para o painel de preço responder **instantaneamente** enquanto o usuário edita a ficha (antes de salvar). Os testes devem bater com os resultados das views.
- Pré-preparos não podem formar ciclos (trigger no banco); trate o erro com mensagem amigável.

## 5. Telas a construir

Menu lateral: **Dashboard, Produtos, Pré-preparos, Insumos, Despesas, Projeção, Configurações**, com selos de pendência (ex.: notas aguardando revisão em Insumos). Detalhes completos no documento anexo. Resumo:

1. **Auth + onboarding:** login/cadastro (Supabase Auth, e-mail e senha), criação do restaurante e rota protegida.
2. **Despesas:** faturamento médio mensal, despesas fixas (R$/mês), variáveis (% do faturamento), resumo com DF%, DV%, meta de lucro e markup base.
3. **Insumos:** lista, cadastro/edição (unidades, fator de correção, fornecedor), detalhe com gráfico do histórico de preços e "usado em". Botão **Importar nota fiscal**.
4. **Pré-preparos:** lista, ficha (insumos e outros pré-preparos), rendimento final e custo por unidade. Botão **Importar ficha**.
5. **Produtos:** lista agrupada por categoria; detalhe com **ficha técnica à esquerda e painel de preço fixo à direita** (custo, DV%, DF%, meta de lucro, preço sugerido com botão "aplicar", preço praticado, markup, margem, CMV%, semáforo, mini-simulador, preço por canal). Botão **Importar ficha**.
6. **Projeção:** lista de cenários e editor (produtos + quantidade + preço simulado + canal), resultados do cenário (receita, CMV, margem de contribuição, lucro estimado, ponto de equilíbrio, ranking de contribuição), marcar cenário principal, comparar cenários.
7. **Dashboard:** faixa de alertas, 5 KPIs e 6 blocos (maiores margens, sugeridos para promoção, produtos em risco, variação de insumos, curva ABC de insumos, margem por categoria), seguindo o mockup. A curva ABC e os rankings podem ser calculados no front a partir dos dados.
8. **Configurações:** restaurante e metas, canais de venda (comissão/taxa), categorias, fornecedores.

## 6. Importação com revisão (a parte mais importante)

Fluxo único para os três tipos (`nota_fiscal`, `ficha_produto`, `ficha_preparo`):

```
Upload no Storage (bucket "importacoes", caminho {restaurante_id}/{arquivo})
→ insere linha em `importacoes` (status "processando")
→ Edge Function extrai e grava `importacao_itens` (status "em_revisao")
→ tela de revisão (componente ÚNICO e reutilizável)
→ botão Confirmar chama a RPC correspondente
```

**Edge Functions a criar**

- `extrair-importacao` (recebe `importacao_id`; usa a service role para ler o arquivo):
  - **XML de NF-e:** parse direto, sem IA (fornecedor, CNPJ, chave de acesso, data, itens com código, descrição, unidade, quantidade, valor unitário).
  - **Imagem/PDF/texto:** chama o Claude com visão pedindo **somente JSON** no formato abaixo, valida com Zod e grava os itens. Em falha, `status = 'erro'` com `erro_msg`.
  - Para cada item de nota: procura vínculo em `fornecedor_de_para` (CNPJ + código) e, se não houver, usa `buscar_insumos_similares`. Preenche `insumo_id`, `confianca` e `status_linha` (`vinculado` se alta confiança, `atencao` se duvidoso, `novo` se nada parecido, com `acao = 'criar'` e `dados_novo_insumo` sugerido).
  - Para fichas: preenche `cabecalho` (`nome`, `categoria`, `rendimento`, `unidade_rendimento`) e os itens como ingredientes, vinculando a insumos **ou** pré-preparos existentes.
  - Respeita a chave de acesso única (nota duplicada → erro amigável).
- (Fase de cobrança, depois) `webhook-pagamento`.

**Formato JSON esperado da IA**

```json
// nota fiscal
{"fornecedor":{"nome":"","cnpj":""},"numero_nota":"","chave_acesso":"","data_emissao":"YYYY-MM-DD",
 "itens":[{"codigo":"","descricao":"","unidade":"","quantidade":0,"valor_unitario":0,"valor_total":0}]}
// ficha (produto ou pré-preparo)
{"nome":"","categoria":"","rendimento":0,"unidade_rendimento":"g|ml|un",
 "ingredientes":[{"descricao":"","quantidade":0,"unidade":""}]}
```

**Tela de revisão (componente único)**

- Tabela editável, uma linha por item, com status (✅ vinculado, ⚠️ atenção, ➕ novo).
- Por linha: aceitar sugestão, escolher outro insumo (busca), **criar insumo rápido** sem sair da tela, ou ignorar. Mostrar conversão de unidade e, na nota, o **delta de preço** (▲/▼ %) e `qtd_por_embalagem` editável.
- Resumo de impacto antes de confirmar (nota): "altera N insumos e afeta M produtos; K ficam abaixo da meta" (use `produtos_afetados_por_insumo` e as views).
- Ações: **Confirmar**, **Salvar rascunho**, **Descartar**. Rascunhos pendentes aparecem como selo no menu e na tela de origem.
- Confirmar nota → RPC `confirmar_importacao_nota`. Confirmar ficha → RPC `confirmar_importacao_ficha`. **Nunca grave direto da IA.**
- Acompanhe o status `processando → em_revisao` via Supabase Realtime (com fallback de polling).

## 7. Qualidade e convenções

- Tudo em **português do Brasil**, valores em R$, datas dd/mm/aaaa.
- Visual conforme o mockup (verde-escuro, acento âmbar, cartões brancos sobre fundo creme claro, tipografia limpa). Responsivo; semáforo de margem sempre com texto ou ícone, não só cor. Acessibilidade básica (labels, foco, contraste).
- Estados de carregamento, vazio e erro em todas as telas. Telas vazias devem orientar o próximo passo (ex.: "Cadastre seus insumos ou importe uma nota").
- Organização sugerida: `src/features/{insumos,pre-preparos,produtos,despesas,projecao,dashboard,importacao,configuracoes}`, `src/lib/{supabase,calculos,formatadores}`, `supabase/functions/*`, `supabase/migrations/*`. Gere os tipos TS do schema (`supabase gen types`).
- Não exponha a `service_role` nem a chave da IA no front. Valide entradas com Zod.
- Commits pequenos e descritivos; README com setup (variáveis, como rodar, como publicar as Edge Functions).

## 8. Ordem de execução (entregue por etapas e peça validação ao fim de cada uma)

1. **Fundação:** projeto Vite, layout com menu lateral, auth, onboarding (`criar_restaurante`), cliente Supabase, tipos gerados.
2. **Despesas e Configurações** (canais, categorias, fornecedores).
3. **Insumos** (CRUD, histórico de preços) e **Pré-preparos** (ficha em cascata).
4. **Produtos** com ficha técnica e **painel de preço** + módulo `calculos` com testes.
5. **Dashboard** básico com as views (KPIs, produtos em risco, maiores margens, promoções, variação de insumos).
6. **Importação de notas** (XML primeiro; depois imagem/PDF) com a tela de revisão.
7. **Projeção** de faturamento e cenários.
8. **Importação de fichas** (produtos e pré-preparos) reaproveitando a tela de revisão.
9. Polimento: alertas, estados vazios, testes, README.

## 9. Critérios de aceite do MVP

- Cadastrar insumo com conversão de unidade e fator de correção e ver o custo correto por unidade de uso.
- Montar um pré-preparo (inclusive com outro pré-preparo dentro) e usá-lo em um produto, com custo propagado.
- Alterar o preço de um insumo e ver fichas, preços sugeridos e dashboard atualizados.
- Informar despesas e ver DF%, DV% e markup base corretos.
- No produto: custo, preço sugerido, markup, margem de contribuição e CMV% batendo com as fórmulas (e com as views).
- Importar uma nota (XML e imagem/PDF), revisar, confirmar, e ver custos e histórico atualizados com o resumo de impacto.
- Importar uma ficha por imagem/PDF/texto, revisar (criando insumo rápido quando faltar) e confirmar.
- Criar cenários de projeção e ver lucro estimado e ponto de equilíbrio coerentes.
- Isolamento total entre restaurantes: um usuário nunca acessa dados de outro (teste com duas contas).

## 10. Dúvidas

Se uma decisão não estiver clara, **escolha a opção mais simples, documente a suposição no README e siga em frente**; só pare para perguntar quando a dúvida bloquear a etapa (ex.: credenciais ou acesso ao projeto Supabase).
