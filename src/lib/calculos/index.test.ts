import { describe, it, expect } from 'vitest'
import {
  converterQuantidade,
  custoUnitarioInsumo,
  custoPorcao,
  precoSugerido,
  markup,
  cmvPct,
  margemContribuicao,
  lucroLiquidoPct,
  descontoMaxSeguro,
  precoSugeridoCanal,
  custoUnitarioPrePreparo,
  indicesRestaurante,
  statusProduto,
  curvaABC,
} from './index'

describe('converterQuantidade', () => {
  it('converte kg->g e l->ml', () => {
    expect(converterQuantidade(1.5, 'kg', 'g')).toBe(1500)
    expect(converterQuantidade(2, 'l', 'ml')).toBe(2000)
    expect(converterQuantidade(500, 'g', 'kg')).toBe(0.5)
    expect(converterQuantidade(250, 'ml', 'l')).toBe(0.25)
  })
  it('mesma unidade retorna o valor', () => {
    expect(converterQuantidade(10, 'un', 'un')).toBe(10)
    expect(converterQuantidade(300, 'g', 'g')).toBe(300)
  })
  it('incompatível retorna null', () => {
    expect(converterQuantidade(1, 'kg', 'ml')).toBeNull()
    expect(converterQuantidade(1, 'un', 'g')).toBeNull()
  })
})

describe('custoUnitarioInsumo', () => {
  it('preço / qtd × fator', () => {
    // R$ 25 por caixa de 5kg (5000g), FC 1.1 => 25/5000*1.1 = 0.0055 por g
    expect(custoUnitarioInsumo({ preco_compra: 25, qtd_por_embalagem: 5000, fator_correcao: 1.1 })).toBeCloseTo(0.0055, 6)
  })
  it('qtd zero retorna 0', () => {
    expect(custoUnitarioInsumo({ preco_compra: 10, qtd_por_embalagem: 0, fator_correcao: 1 })).toBe(0)
  })
})

describe('preço sugerido / markup / CMV', () => {
  const custo = custoPorcao(12.5, 4) // R$ 3,125 por porção
  it('preço sugerido = custo / (1 - soma%)', () => {
    // dv 10 + df 20 + lucro 15 = 45 => 3.125 / 0.55 = 5.6818...
    const ps = precoSugerido(custo, 45)
    expect(ps).toBeCloseTo(5.681818, 5)
  })
  it('markup = 100/(100-soma)', () => {
    expect(markup(45)).toBeCloseTo(100 / 55, 5)
  })
  it('soma >= 100 retorna null', () => {
    expect(precoSugerido(custo, 100)).toBeNull()
    expect(precoSugerido(custo, 105)).toBeNull()
    expect(markup(100)).toBeNull()
  })
  it('cmv = custo/preço × 100', () => {
    expect(cmvPct(20, custo)).toBeCloseTo((custo / 20) * 100, 5)
  })
  it('margem de contribuição desconta DV% sobre o preço', () => {
    // mc = preco - custo - preco*dv/100
    expect(margemContribuicao(20, custo, 10)).toBeCloseTo(20 - custo - 2, 5)
  })
  it('lucro líquido desconta DV+DF sobre o preço', () => {
    const ll = lucroLiquidoPct(20, custo, 10, 20)
    // lucro_unit = 20 - custo - 20*0.30 = 14 - custo ; /20*100
    expect(ll).toBeCloseTo(((20 - custo - 6) / 20) * 100, 5)
  })
  it('desconto máximo seguro', () => {
    expect(descontoMaxSeguro(20, 16)).toBeCloseTo(20, 5)
    expect(descontoMaxSeguro(16, 20)).toBe(0)
    expect(descontoMaxSeguro(20, null)).toBeNull()
  })
})

describe('precoSugeridoCanal', () => {
  it('inclui comissão e taxa', () => {
    // custo 5, soma 45, comissão 12, taxa 3 => 5 / (1-0.60) = 12.5
    expect(precoSugeridoCanal(5, 45, 12, 3)).toBeCloseTo(12.5, 5)
  })
  it('total >= 100 retorna null', () => {
    expect(precoSugeridoCanal(5, 90, 12, 3)).toBeNull()
  })
})

describe('custoUnitarioPrePreparo', () => {
  it('soma itens / rendimento', () => {
    const itens = [
      { quantidade: 500, custoUnitarioItem: 0.01 }, // 5.00
      { quantidade: 200, custoUnitarioItem: 0.02 }, // 4.00
    ]
    expect(custoUnitarioPrePreparo(itens, 1000)).toBeCloseTo(0.009, 6) // 9/1000
  })
})

describe('indicesRestaurante', () => {
  it('DF% = fixas/faturamento; markup base', () => {
    const { dfPct, markupBase } = indicesRestaurante(100000, 30000, 10, 15)
    expect(dfPct).toBeCloseTo(30, 5)
    // soma = 10+30+15 = 55 => 100/45
    expect(markupBase).toBeCloseTo(100 / 45, 5)
  })
  it('faturamento zero => df 0', () => {
    const { dfPct } = indicesRestaurante(0, 30000, 10, 15)
    expect(dfPct).toBe(0)
  })
})

describe('statusProduto', () => {
  it('sem ficha / sem preço / abaixo meta / ok', () => {
    expect(statusProduto({ qtdItens: 0, precoPraticado: 20, lucroLiquidoPct: 20, lucroPctMeta: 15 })).toBe('sem_ficha')
    expect(statusProduto({ qtdItens: 2, precoPraticado: 0, lucroLiquidoPct: 20, lucroPctMeta: 15 })).toBe('sem_preco')
    expect(statusProduto({ qtdItens: 2, precoPraticado: 20, lucroLiquidoPct: 10, lucroPctMeta: 15 })).toBe('abaixo_meta')
    expect(statusProduto({ qtdItens: 2, precoPraticado: 20, lucroLiquidoPct: 20, lucroPctMeta: 15 })).toBe('ok')
  })
})

describe('curvaABC', () => {
  it('classifica A/B/C por acumulação', () => {
    const itens = [
      { nome: 'a', valor: 50 },
      { nome: 'b', valor: 30 },
      { nome: 'c', valor: 15 },
      { nome: 'd', valor: 5 },
    ]
    const abc = curvaABC(itens)
    expect(abc[0].classe).toBe('A') // 50% acum
    expect(abc[1].classe).toBe('A') // 80%
    expect(abc[2].classe).toBe('B') // 95%
    expect(abc[3].classe).toBe('C')
  })
})
