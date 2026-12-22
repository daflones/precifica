/**
 * Módulo puro de cálculos do Precifica.
 * Espelha as fórmulas das views/RPCs do Supabase para resposta instantânea na UI.
 * Percentuais em pontos percentuais (12.5 = 12,5%). Dinheiro em numeric.
 */

export type UnidadeUso = 'g' | 'ml' | 'un'

/** Converte quantidades entre unidades compatíveis (kg<->g, l<->ml). Mesma regra de converter_quantidade() do banco. */
export function converterQuantidade(qtd: number, de: string, para: string): number | null {
  const d = de.trim().toLowerCase()
  const p = para.trim().toLowerCase()
  if (d === p) return qtd
  if (d === 'kg' && p === 'g') return qtd * 1000
  if (d === 'g' && p === 'kg') return qtd / 1000
  if (d === 'l' && p === 'ml') return qtd * 1000
  if (d === 'ml' && p === 'l') return qtd / 1000
  return null
}

/** Custo por unidade de uso do insumo: preco_compra / qtd_por_embalagem × fator_correcao */
export function custoUnitarioInsumo(i: {
  preco_compra: number
  qtd_por_embalagem: number
  fator_correcao: number
}): number {
  if (!i.qtd_por_embalagem) return 0
  return (i.preco_compra / i.qtd_por_embalagem) * i.fator_correcao
}

export function custoTotalFicha(itens: { quantidade: number; custoUnitarioItem: number }[]): number {
  return itens.reduce((acc, it) => acc + it.quantidade * it.custoUnitarioItem, 0)
}

export function custoPorcao(custoTotal: number, rendimentoPorcoes: number): number {
  if (!rendimentoPorcoes) return 0
  return custoTotal / rendimentoPorcoes
}

/** somaPct = dv + df + lucro (em pontos percentuais) */
export function precoSugerido(custoPorcaoValor: number, somaPct: number): number | null {
  if (somaPct >= 100) return null
  return custoPorcaoValor / (1 - somaPct / 100)
}

export function markup(somaPct: number): number | null {
  if (somaPct >= 100) return null
  return 100 / (100 - somaPct)
}

export function cmvPct(preco: number, custoPorcaoValor: number): number | null {
  if (preco <= 0) return null
  return (custoPorcaoValor / preco) * 100
}

export function margemContribuicao(preco: number, custoPorcaoValor: number, dvPct: number): number | null {
  if (preco <= 0) return null
  return preco - custoPorcaoValor - (preco * dvPct) / 100
}

export function margemContribuicaoPct(preco: number, custoPorcaoValor: number, dvPct: number): number | null {
  const mc = margemContribuicao(preco, custoPorcaoValor, dvPct)
  if (mc == null || preco <= 0) return null
  return (mc / preco) * 100
}

export function lucroLiquidoUnit(preco: number, custoPorcaoValor: number, dvPct: number, dfPct: number): number | null {
  if (preco <= 0) return null
  return preco - custoPorcaoValor - (preco * (dvPct + dfPct)) / 100
}

export function lucroLiquidoPct(preco: number, custoPorcaoValor: number, dvPct: number, dfPct: number): number | null {
  const unit = lucroLiquidoUnit(preco, custoPorcaoValor, dvPct, dfPct)
  if (unit == null || preco <= 0) return null
  return (unit / preco) * 100
}

export function descontoMaxSeguro(precoPraticado: number, precoSugeridoValor: number | null): number | null {
  if (precoPraticado <= 0 || precoSugeridoValor == null) return null
  return Math.max(0, (1 - precoSugeridoValor / precoPraticado) * 100)
}

/** Preço sugerido considerando comissão e taxa de pagamento de um canal. */
export function precoSugeridoCanal(
  custoPorcaoValor: number,
  somaPct: number,
  comissaoPct: number,
  taxaPagamentoPct: number,
): number | null {
  const total = somaPct + comissaoPct + taxaPagamentoPct
  if (total >= 100) return null
  return custoPorcaoValor / (1 - total / 100)
}

/**
 * Custo unitário de um pré-preparo: soma(quantidade × custo do item) / rendimento.
 * `custoUnitarioItem` já deve estar resolvido (insumo.custo_unitario ou custo unitário do sub-pré-preparo).
 */
export function custoUnitarioPrePreparo(
  itens: { quantidade: number; custoUnitarioItem: number }[],
  rendimentoQtd: number,
): number {
  if (!rendimentoQtd) return 0
  return custoTotalFicha(itens) / rendimentoQtd
}

/** Índices do restaurante: DF% = total fixas / faturamento × 100; markup base = 100/(100-(dv+df+lucro)). */
export function indicesRestaurante(
  faturamentoMedioMensal: number,
  totalDespesasFixas: number,
  dvPct: number,
  metaLucroPct: number,
): { dfPct: number; markupBase: number | null } {
  const dfPct = faturamentoMedioMensal > 0 ? (totalDespesasFixas / faturamentoMedioMensal) * 100 : 0
  const soma = dvPct + dfPct + metaLucroPct
  return { dfPct, markupBase: markup(soma) }
}

export type StatusProduto = 'ok' | 'abaixo_meta' | 'sem_ficha' | 'sem_preco'

/** Mesma regra de status da view vw_produtos_precificacao. */
export function statusProduto(p: {
  qtdItens: number
  precoPraticado: number | null
  lucroLiquidoPct: number | null
  lucroPctMeta: number
}): StatusProduto {
  if (p.qtdItens === 0) return 'sem_ficha'
  if ((p.precoPraticado ?? 0) <= 0) return 'sem_preco'
  if ((p.lucroLiquidoPct ?? 0) < p.lucroPctMeta) return 'abaixo_meta'
  return 'ok'
}

/** Curva ABC: ordena por valor decrescente e acumula percentual (A até 80%, B até 95%, C resto). */
export function curvaABC<T extends { valor: number }>(
  itens: T[],
): (T & { pctAcumulado: number; classe: 'A' | 'B' | 'C' })[] {
  const total = itens.reduce((acc, i) => acc + i.valor, 0)
  const ordenados = [...itens].sort((a, b) => b.valor - a.valor)
  let acum = 0
  return ordenados.map((item) => {
    acum += item.valor
    const pct = total > 0 ? (acum / total) * 100 : 0
    const classe = pct <= 80 ? 'A' : pct <= 95 ? 'B' : 'C'
    return { ...item, pctAcumulado: pct, classe }
  })
}

// ============================================================================
// MOTOR FINANCEIRO V2 — espelho de vw_produto_motor / vw_produto_motor_calc
// B = C + F + U + K ; t = V + T
// Cenário (F em R$ por unidade):  P = B / (1 − t − M)
// Provisório (F% do preço):       P = (C + U + K) / (1 − t − F% − M)
// Peq = mesmo divisor sem M ; Pcmv = C/G ; Psugerido = max(Pmeta, Pcmv) → ,90
// Metas globais (decisão do proprietário): M=20%, Mmin=12% — único ponto no TS;
// no banco, default das colunas restaurantes.meta_lucro_pct / margem_min_pct.
// ============================================================================

export const META_LUCRO_PADRAO = 20
export const MARGEM_MIN_PADRAO = 12

/** Arredonda para cima em centavos (evita surpresas de ponto flutuante). */
export function ceilCentavos(x: number): number {
  return Math.ceil((x - 1e-9) * 100) / 100
}

/** Arredonda para cima ao próximo preço terminado em ,90 (32,44→32,90; 32,90→32,90). */
export function arredPreco90(p: number): number {
  return Math.round((Math.ceil(p - 0.9 - 1e-6) + 0.9) * 100) / 100
}

export interface MotorEntrada {
  /** C: custo direto por porção já filtrado pelo canal */
  c: number
  /** F: despesas fixas rateadas por unidade (cenário de referência ou provisório no preço atual) */
  f: number
  /** Rateio provisório: fixas como % do preço (pontos percentuais, = df_pct).
   *  Quando definido, substitui F na formação das referências e no resultado por preço. */
  fPct?: number | null
  /** U: despesas variáveis em R$ por unidade */
  u?: number
  /** K: custos por pedido atribuídos à unidade */
  k?: number
  /** V: despesas variáveis % gerais (pontos percentuais) */
  vPct?: number
  /** T: % específicas do canal (pontos percentuais) */
  tPct?: number
  /** M: margem desejada (pontos percentuais; padrão global 20) */
  mPct?: number
  /** Mmin: margem mínima saudável (padrão global 12) */
  mminPct?: number
  /** G: meta de CMV opcional (pontos percentuais) */
  cmvMetaPct?: number | null
}

export interface MotorResultado {
  b: number
  /** V + T em fração decimal */
  taxaTotal: number
  pMeta: number | null
  pMin: number | null
  pEq: number | null
  pCmv: number | null
  pSugerido: number | null
  configInvalida: boolean
  metaInviavel: boolean
}

export function motorPrecificacao(e: MotorEntrada): MotorResultado {
  const u = e.u ?? 0
  const k = e.k ?? 0
  const v = (e.vPct ?? 0) / 100
  const t = (e.tPct ?? 0) / 100
  const m = (e.mPct ?? META_LUCRO_PADRAO) / 100
  const mmin = (e.mminPct ?? MARGEM_MIN_PADRAO) / 100
  const g = e.cmvMetaPct ? e.cmvMetaPct / 100 : 0
  const fPct = (e.fPct ?? 0) / 100
  const b = e.c + e.f + u + k
  // provisório: fixa sai do numerador (R$) e entra no divisor (% do preço)
  const bRef = e.fPct != null ? e.c + u + k : b
  const configInvalida = mmin > m || mmin <= 0
  const metaInviavel = 1 - v - t - fPct - mmin <= 0
  const div = (den: number) => (den > 0 ? ceilCentavos(bRef / den) : null)
  const pMeta = div(1 - v - t - fPct - m)
  const pMin = div(1 - v - t - fPct - mmin)
  const pEq = div(1 - v - t - fPct)
  const pCmv = g > 0 && e.c > 0 ? ceilCentavos(e.c / g) : null
  const pSugerido =
    configInvalida || metaInviavel
      ? null
      : pMeta != null || pCmv != null
        ? arredPreco90(Math.max(pMeta ?? 0, pCmv ?? 0))
        : null
  return { b, taxaTotal: v + t, pMeta, pMin, pEq, pCmv, pSugerido, configInvalida, metaInviavel }
}

export interface ResultadoNoPreco {
  custoTotal: number
  mc: number
  lucroEstimado: number
  margemPct: number | null
  mcPct: number | null
  cmvPct: number | null
  markupPraticado: number | null
}

/** Resultados no preço P analisado (mesma base do motor). */
export function resultadoNoPreco(e: MotorEntrada, preco: number): ResultadoNoPreco {
  const u = e.u ?? 0
  const k = e.k ?? 0
  const t = ((e.vPct ?? 0) + (e.tPct ?? 0)) / 100
  const fixas = e.fPct != null ? (preco * e.fPct) / 100 : e.f
  const b = e.c + fixas + u + k
  const mc = preco - e.c - u - k - preco * t
  const lucroEstimado = mc - fixas
  return {
    custoTotal: b + preco * t,
    mc,
    lucroEstimado,
    margemPct: preco > 0 ? (lucroEstimado / preco) * 100 : null,
    mcPct: preco > 0 ? (mc / preco) * 100 : null,
    cmvPct: preco > 0 && e.c > 0 ? (e.c / preco) * 100 : null,
    markupPraticado: e.c > 0 ? preco / e.c : null,
  }
}

export interface ComposicaoPreco {
  ingredientes: number
  fixas: number
  variaveisUnit: number
  porPedido: number
  variaveisPct: number
  taxasCanal: number
  custoTotal: number
  lucroEstimado: number
  /** composição + lucro == preço (teste obrigatório) */
  fecha: boolean
}

/** Discrimina onde cada centavo do preço vai (painel por canal).
 *  Parcelas exibidas arredondadas a centavos; o lucro absorve a reconciliação
 *  de modo que parcelas + lucro = preço exibido, sempre. */
export function composicaoPreco(e: MotorEntrada, preco: number): ComposicaoPreco {
  const r2 = (v: number) => Math.round(v * 100) / 100
  const preco2 = r2(preco)
  const ingredientes = r2(e.c)
  const fixas = r2(e.fPct != null ? (preco * e.fPct) / 100 : e.f)
  const variaveisUnit = r2(e.u ?? 0)
  const porPedido = r2(e.k ?? 0)
  const variaveisPct = r2((preco * (e.vPct ?? 0)) / 100)
  const taxasCanal = r2((preco * (e.tPct ?? 0)) / 100)
  const custoTotal = r2(ingredientes + fixas + variaveisUnit + porPedido + variaveisPct + taxasCanal)
  const lucroEstimado = r2(preco2 - custoTotal)
  return {
    ingredientes, fixas, variaveisUnit, porPedido, variaveisPct, taxasCanal,
    custoTotal, lucroEstimado, fecha: true,
  }
}

/** Limite de desconto que preserva um piso (Dmeta com Psugerido, Dmin com Pmin). */
export function descontoLimite(precoPraticado: number, piso: number | null): number | null {
  if (precoPraticado <= 0 || piso == null) return null
  if (precoPraticado <= piso) return 0
  const bruto = (1 - piso / precoPraticado) * 100
  return Math.floor(bruto * 100 - 1e-9) / 100
}

export type StatusProdutoV2 =
  | 'sem_ficha'
  | 'dados_incompletos'
  | 'sem_preco'
  | 'inviavel'
  | 'abaixo_minimo'
  | 'abaixo_meta'
  | 'ok'

/** Mesma regra de status de vw_produtos_precificacao (motor V2). */
export function statusProdutoV2(p: {
  qtdItens: number
  itensSemCusto?: number
  precoPraticado: number | null
  pMeta: number | null
  pMin: number | null
  metaInviavel?: boolean
  configInvalida?: boolean
}): StatusProdutoV2 {
  if (p.qtdItens === 0) return 'sem_ficha'
  if ((p.itensSemCusto ?? 0) > 0) return 'dados_incompletos'
  if ((p.precoPraticado ?? 0) <= 0) return 'sem_preco'
  if (p.metaInviavel || p.configInvalida) return 'inviavel'
  if (p.pMin != null && (p.precoPraticado ?? 0) < p.pMin) return 'abaixo_minimo'
  if (p.pMeta != null && (p.precoPraticado ?? 0) < p.pMeta) return 'abaixo_meta'
  return 'ok'
}
