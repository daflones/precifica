import { describe, it, expect } from 'vitest'
import {
  arredPreco90,   converterQuantidade,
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

// ============================================================================
// MOTOR V2 — fixtures dos specs (V2 §14 + correção §7). Tolerância R$ 0,01
// documentada pelo spec para arredondamento para cima em centavos.
// ============================================================================
import {
  motorPrecificacao,
  resultadoNoPreco,
  composicaoPreco,
  descontoLimite,
  statusProdutoV2,
  META_LUCRO_PADRAO,
  MARGEM_MIN_PADRAO,
} from './index'

const perto = (v: number | null, esperado: number, tol = 0.01) => {
  expect(v).not.toBeNull()
  expect(Math.abs((v as number) - esperado)).toBeLessThanOrEqual(tol)
}

describe('motor V2 — metas globais', () => {
  it('padrão é 20%/12%', () => {
    expect(META_LUCRO_PADRAO).toBe(20)
    expect(MARGEM_MIN_PADRAO).toBe(12)
  })
})

describe('Cenário A — custo unitário constante (V2 §14)', () => {
  const e = { c: 9.31, f: 4.43, u: 5.81, vPct: 0, tPct: 0, mPct: 25, mminPct: 15 }
  const r = motorPrecificacao(e)
  it('B = 19,55 e referências', () => {
    perto(r.b, 19.55)
    perto(r.pMeta, 26.07)
    perto(r.pMin, 23.0)
    perto(r.pEq, 19.55)
  })
  it('resultado em 19,92 = +0,37 e em 16,36 = -3,19', () => {
    perto(resultadoNoPreco(e, 19.92).lucroEstimado, 0.37)
    perto(resultadoNoPreco(e, 16.36).lucroEstimado, -3.19)
  })
  it('com CMV meta 30% → sugerido 31,04', () => {
    const r2 = motorPrecificacao({ ...e, cmvMetaPct: 30 })
    perto(r2.pCmv, 31.04)
    perto(r2.pSugerido, 31.90)
  })
  it('sem CMV meta → sugerido = Pmeta', () => {
    perto(r.pSugerido, 26.90)
  })
})

describe('Cenário B — só despesas percentuais (V2 §14)', () => {
  const e = { c: 9.31, f: 4.43, vPct: 16, tPct: 0, mPct: 25, mminPct: 15, cmvMetaPct: 30 }
  const r = motorPrecificacao(e)
  it('referências', () => {
    perto(r.pMeta, 23.29)
    perto(r.pSugerido, 31.90)
    perto(r.pMin, 19.92)
    perto(r.pEq, 16.36)
  })
})

describe('Cenário C — canal com taxas (V2 §14)', () => {
  const e = { c: 9.31, f: 4.43, k: 1.0, vPct: 11.5, tPct: 23, mPct: 25, mminPct: 15, cmvMetaPct: 30 }
  const r = motorPrecificacao(e)
  it('referências', () => {
    perto(r.pSugerido, 36.90)
    perto(r.pMin, 29.19)
    perto(r.pEq, 22.51)
  })
})

describe('Lapa — fixtures do prompt de correção §7 (M=20, Mmin=12)', () => {
  // C real = 9,3138; F provisório = 26,625% × 36,90 = 9,824625; V = 21%
  const base = { c: 9.3138, f: 9.824625, vPct: 21 }
  it('Salão/Delivery: t=21%', () => {
    const r = motorPrecificacao(base)
    perto(r.pMeta, 32.44)
    perto(r.pMin, 28.57)
    perto(r.pEq, 24.23)
    perto(r.pSugerido, 32.90)
    // a 32,43: lucro ≈ 6,49 (20%)
    perto(resultadoNoPreco(base, 32.43).lucroEstimado, 6.49, 0.02)
  })
  it('iFood: t=48% — taxa só neste canal', () => {
    const ifood = motorPrecificacao({ ...base, tPct: 27 })
    perto(ifood.pMeta, 59.81)
    perto(ifood.pMin, 47.85)
    perto(ifood.pEq, 36.81)
    // taxa iFood ausente em Salão/Delivery
    expect(motorPrecificacao(base).taxaTotal).toBeCloseTo(0.21)
    // iFood a 39,90 → lucro ≈ 1,61 (4,0%) → abaixo do mínimo
    const res = resultadoNoPreco({ ...base, tPct: 27 }, 39.9)
    perto(res.lucroEstimado, 1.61, 0.02)
    perto(res.margemPct, 4.04, 0.05)
    expect(
      statusProdutoV2({
        qtdItens: 3,
        precoPraticado: 39.9,
        pMeta: ifood.pMeta,
        pMin: ifood.pMin,
      }),
    ).toBe('abaixo_minimo')
  })
})

describe('motor V2 — bordas', () => {
  const e = { c: 10, f: 5, vPct: 21 }
  it('preço exatamente no piso e 1 centavo abaixo', () => {
    const r = motorPrecificacao(e)
    const piso = r.pMin as number
    expect(statusProdutoV2({ qtdItens: 1, precoPraticado: piso, pMeta: r.pMeta, pMin: piso })).toBe('abaixo_meta')
    expect(statusProdutoV2({ qtdItens: 1, precoPraticado: piso - 0.01, pMeta: r.pMeta, pMin: piso })).toBe('abaixo_minimo')
  })
  it('desconto nos limites: Dmeta e Dmin, 0 quando já abaixo', () => {
    expect(descontoLimite(36.9, 32.44)).toBeCloseTo(12.08, 1)
    expect(descontoLimite(36.9, 28.57)).toBeCloseTo(22.57, 1)
    expect(descontoLimite(20, 28.57)).toBe(0)
  })
  it('Mmin > M ou ≤ 0 → config inválida', () => {
    expect(motorPrecificacao({ ...e, mPct: 12, mminPct: 20 }).configInvalida).toBe(true)
    expect(motorPrecificacao({ ...e, mminPct: 0 }).configInvalida).toBe(true)
  })
  it('t + M ≥ 100% → meta inviável, sem preço zero/infinito', () => {
    const r = motorPrecificacao({ c: 10, f: 5, vPct: 60, tPct: 30 })
    expect(r.metaInviavel).toBe(true)
    expect(r.pSugerido).toBeNull()
    expect(r.pMin).toBeNull()
  })
  it('P = 0 não gera divisão por zero', () => {
    const res = resultadoNoPreco(e, 0)
    expect(res.margemPct).toBeNull()
    expect(res.lucroEstimado).toBeCloseTo(-15)
  })
  it('custo ausente/zero → dados_incompletos', () => {
    expect(statusProdutoV2({ qtdItens: 2, itensSemCusto: 1, precoPraticado: 30, pMeta: 20, pMin: 15 })).toBe('dados_incompletos')
    expect(statusProdutoV2({ qtdItens: 0, precoPraticado: 30, pMeta: 20, pMin: 15 })).toBe('sem_ficha')
  })
  it('composição: parcelas + lucro = preço, em cada canal', () => {
    for (const ent of [e, { ...e, tPct: 27 }]) {
      const c = composicaoPreco(ent, 36.9)
      expect(c.fecha).toBe(true)
      expect(c.custoTotal + c.lucroEstimado).toBeCloseTo(36.9, 6)
    }
  })
  it('desconto conservador nunca estoura o piso', () => {
    const r = motorPrecificacao(e)
    const d = descontoLimite(50, r.pMin) as number
    const precoFinal = 50 * (1 - d / 100)
    expect(precoFinal).toBeGreaterThanOrEqual((r.pMin as number) - 1e-9)
  })
})

describe('rodada 2 — reconciliação e novos contratos', () => {
  const perto = (v: number | null, ref: number, tol = 0.011) => {
    expect(v).not.toBeNull()
    expect(Math.abs((v as number) - ref)).toBeLessThanOrEqual(tol)
  }
  const base = { c: 9.31, f: 9.8246, vPct: 21, mPct: 20, mminPct: 12 }

  it('C3: parcelas exibidas + lucro = preço exibido (reconciliação)', () => {
    for (const p of [36.9, 33.95, 29.9, 25.36]) {
      const c = composicaoPreco(base, p)
      const soma = c.ingredientes + c.fixas + c.variaveisUnit + c.porPedido + c.variaveisPct + c.taxasCanal
      expect(Math.abs(soma - c.custoTotal)).toBeLessThanOrEqual(0.005)
      expect(Math.abs(c.custoTotal + c.lucroEstimado - p)).toBeLessThanOrEqual(0.005)
    }
  })

  it('C1: desconto respeita piso em centavos ao revalidar', () => {
    for (const [p, piso] of [[36.9, 32.44], [36.9, 28.57], [50, 33.95]] as const) {
      const d = descontoLimite(p, piso) as number
      const aplicado = Math.round(p * (1 - d / 100) * 100) / 100
      expect(aplicado).toBeGreaterThanOrEqual(piso - 0.001)
    }
  })

  it('§3.6: outros custos só nos canais marcados (embalagem R$0,30)', () => {
    // C ficha sem embalagem = 9,01; +0,30 → C canal = 9,31
    const salao = motorPrecificacao({ ...base, c: 9.01 })
    perto(salao.pMeta, 31.93); perto(salao.pMin, 28.12); perto(salao.pEq, 23.85)
    const delivery = motorPrecificacao({ ...base, c: 9.01 + 0.30 })
    perto(delivery.pMeta, 32.44); perto(delivery.pMin, 28.56); perto(delivery.pEq, 24.23)
    // Salão a 36,90 → lucro ≈ 10,32 (27,96%)
    const r = resultadoNoPreco({ ...base, c: 9.01 }, 36.9)
    perto(r.lucroEstimado, 10.32, 0.02); perto(r.margemPct, 27.96, 0.05)
    // flag off (§3.7): outros custos fora do CMV — mesmo B, C menor
    const foraCmv = motorPrecificacao({ ...base, c: 9.01, u: 0.30 })
    expect(foraCmv.pMeta).toBe(delivery.pMeta) // B igual → preços iguais
  })

  it('§2 fixture: PE do item e MC do iFood', () => {
    const eSalao = { c: 9.31, f: 9.8246, vPct: 21 }
    const r = resultadoNoPreco(eSalao, 36.9)
    perto(r.mc, 19.84, 0.02); perto(r.mcPct, 53.77, 0.05)
    // unidades de equilíbrio: F_item_mensal / MC — cenário de produto único, F=53.250
    expect(Math.ceil(53250 / r.mc)).toBe(2684)
    // iFood a 39,90 com t=48%: MC = 11,44 (28,67%)
    const ri = resultadoNoPreco({ ...eSalao, tPct: 27 }, 39.9)
    perto(ri.mc, 11.44, 0.02); perto(ri.mcPct, 28.67, 0.05)
    // MC ≤ 0 → PE inviável
    expect(resultadoNoPreco({ c: 50, f: 5, vPct: 21 }, 10).mc).toBeLessThan(0)
  })

  it('§2.B: PE do restaurante — fixas / MC ponderada', () => {
    // produto único: MC% = 53,77% → PE ≈ 99.030; margem segurança ≈ 50,5%
    const mcPct = 19.84 / 36.9
    const pe = 53250 / mcPct
    perto(pe, 99030, 30)
    perto((200000 - pe) / 200000 * 100, 50.5, 0.5)
    // receita p/ meta: fixas / (mc% - 0,20)
    expect(53250 / (mcPct - 0.20)).toBeGreaterThan(0)
  })
})

describe('arredPreco90 — sugerido sempre termina em ,90', () => {
  it('arredonda para cima ao próximo ,90', () => {
    for (const [x, ref] of [[32.44, 32.9], [33.95, 34.9], [32.9, 32.9], [26.07, 26.9], [36.4, 36.9], [31.04, 31.9], [59.81, 59.9], [0.12, 0.9]] as const) {
      expect(arredPreco90(x)).toBeCloseTo(ref, 2)
    }
  })
  it('sugerido nunca fica abaixo de p_meta/p_cmv', () => {
    const r = motorPrecificacao({ c: 9.31, f: 9.8246, vPct: 21, mPct: 20, mminPct: 12 })
    expect(r.pSugerido as number).toBeGreaterThanOrEqual((r.pMeta as number) - 1e-9)
    expect(Math.round(((r.pSugerido as number) % 1) * 100)).toBe(90)
  })
})

describe('rateio provisório — fixa como % do preço (migration 0019)', () => {
  // spec: custo 49,65 · variável 21% · fixa 27,08% do preço
  const prov = { c: 49.65, f: 40.59, fPct: 27.08, vPct: 21, mPct: 20, mminPct: 12 }
  it('referências usam fixa no divisor (ceil em centavos)', () => {
    const r = motorPrecificacao(prov)
    perto(r.pMeta, 155.55)   // 49,65 / (1 − 0,21 − 0,2708 − 0,20)
    perto(r.pMin, 124.38)    // 49,65 / (1 − 0,21 − 0,2708 − 0,12) → 124,3737 ↑
    perto(r.pEq, 95.63)      // 49,65 / (1 − 0,21 − 0,2708)
    expect(r.pSugerido).toBe(155.9)
  })
  it('sugerido aplicado mantém lucro ≥ 20%', () => {
    const r = resultadoNoPreco(prov, 155.9)
    expect(r.margemPct as number).toBeGreaterThanOrEqual(20)
    perto(r.lucroEstimado, 155.9 - 49.65 - 155.9 * 0.21 - 155.9 * 0.2708, 0.01)
  })
  it('composição no sugerido fecha com fixa proporcional', () => {
    const comp = composicaoPreco(prov, 155.9)
    perto(comp.fixas, 42.22, 0.01)
    perto(comp.ingredientes + comp.fixas + comp.variaveisPct + comp.lucroEstimado, 155.9, 0.01)
  })
  it('fPct = 0 (faturamento zero) equivale a f = 0', () => {
    const a = motorPrecificacao({ ...prov, fPct: 0 })
    const b = motorPrecificacao({ c: 49.65, f: 0, vPct: 21, mPct: 20, mminPct: 12 })
    expect(a.pMeta).toBe(b.pMeta); expect(a.pMin).toBe(b.pMin); expect(a.pEq).toBe(b.pEq)
  })
  it('divisor ≤ 0 → meta inviável, sem preços', () => {
    const r = motorPrecificacao({ c: 10, f: 0, fPct: 60, vPct: 21, tPct: 10, mPct: 20, mminPct: 12 })
    expect(r.metaInviavel).toBe(true)
    expect(r.pMeta).toBeNull(); expect(r.pMin).toBeNull(); expect(r.pSugerido).toBeNull()
  })
})

describe('rateio cenário — fixa em R$ por unidade (inalterado)', () => {
  // spec: custo 12,66 · variável 21% · fixa R$ 9,19/un
  const cen = { c: 12.66, f: 9.19, vPct: 21, mPct: 20, mminPct: 12 }
  it('referências mantêm fixa no numerador', () => {
    const r = motorPrecificacao(cen)
    perto(r.pMeta, 37.04)   // 21,85 / 0,59 → 37,0339 ↑
    perto(r.pMin, 32.62)    // 21,85 / 0,67 → 32,6119 ↑
    perto(r.pEq, 27.66)     // 21,85 / 0,79
    expect(r.pSugerido).toBe(37.9)
  })
  it('sugerido aplicado mantém lucro ≥ 20%', () => {
    const r = resultadoNoPreco(cen, 37.9)
    expect(r.margemPct as number).toBeGreaterThanOrEqual(20)
  })
})
