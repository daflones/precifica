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
