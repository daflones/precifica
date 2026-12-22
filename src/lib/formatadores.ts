import { converterQuantidade } from './calculos'

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtNum = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 })
const fmtPct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const fmtData = new Intl.DateTimeFormat('pt-BR')

export function moeda(valor: number | null | undefined): string {
  return fmtBRL.format(valor ?? 0)
}

// Custo por unidade de uso (g/ml/un) pode ser menor que 1 centavo —
// mostra dígitos significativos em vez de arredondar para R$ 0,00.
export function moedaCusto(valor: number | null | undefined): string {
  const v = valor ?? 0
  if (v !== 0 && Math.abs(v) < 0.01) {
    const decimais = Math.min(6, Math.max(2, Math.floor(-Math.log10(Math.abs(v))) + 2))
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency', currency: 'BRL',
      minimumFractionDigits: decimais, maximumFractionDigits: decimais,
    }).format(v)
  }
  return fmtBRL.format(v)
}

export function numero(valor: number | null | undefined): string {
  return fmtNum.format(valor ?? 0)
}

export function percentual(valor: number | null | undefined): string {
  return `${fmtPct.format(valor ?? 0)}%`
}

export function dataBR(data: string | Date | null | undefined): string {
  if (!data) return '—'
  const d = typeof data === 'string' ? new Date(data.length === 10 ? `${data}T12:00:00` : data) : data
  return fmtData.format(d)
}

export function unidadeRotulo(un: string | null | undefined): string {
  return un ?? ''
}

/** Quantidade digitada em unidade de exibição (kg/L/un) -> unidade de uso do insumo (g/ml/un). */
export function paraUnidadeUso(qtd: number, unidadeDigitada: string, unidadeUso: string): number | null {
  return converterQuantidade(qtd, unidadeDigitada, unidadeUso)
}

/** Inverso: quantidade em unidade de uso -> unidade de exibição (para exibir kg/L). */
export function deUnidadeUso(qtd: number, unidadeUso: string, unidadeExibicao: string): number | null {
  return converterQuantidade(qtd, unidadeUso, unidadeExibicao)
}

export function unidadeExibicaoPara(unidadeUso: string): 'kg' | 'l' | 'un' {
  if (unidadeUso === 'g') return 'kg'
  if (unidadeUso === 'ml') return 'l'
  return 'un'
}

export function unidadeRotuloExibicao(unidadeUso: string): string {
  return unidadeExibicaoPara(unidadeUso)
}

export function fmtQuantidade(qtd: number | null | undefined, un: string | null | undefined): string {
  return `${numero(qtd)} ${unidadeRotulo(un)}`
}

export function capitalizar(s: string): string {
  const t = s.trim()
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
}

/** Parse de input monetário/numérico pt-BR ("1.234,56" ou "1234.56") -> number. */
export function parseNumeroBR(texto: string): number {
  const limpo = texto.trim().replace(/[^\d.,-]/g, '')
  if (!limpo) return 0
  const temVirgula = limpo.includes(',')
  const temPonto = limpo.includes('.')
  let normalizado = limpo
  if (temVirgula && temPonto) {
    normalizado = limpo.lastIndexOf(',') > limpo.lastIndexOf('.')
      ? limpo.replace(/\./g, '').replace(',', '.')
      : limpo.replace(/,/g, '')
  } else if (temVirgula) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.')
  }
  const n = Number(normalizado)
  return Number.isFinite(n) ? n : 0
}

export function parseMoedaBR(texto: string): number {
  return parseNumeroBR(texto)
}

/** Máscara de moeda pt-BR p/ input: dígitos são centavos ("6000" -> "60,00", "600000" -> "6.000,00"). */
export function mascaraMoeda(digitos: string): string {
  const nums = digitos.replace(/\D/g, '')
  if (!nums) return ''
  return (Number(nums) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function hashArquivoSimples(texto: string): string {
  let h = 5381
  for (let i = 0; i < texto.length; i++) {
    h = ((h << 5) + h + texto.charCodeAt(i)) | 0
  }
  return (h >>> 0).toString(16)
}

export async function sha256Hex(texto: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  return hashArquivoSimples(texto)
}

export function formatarCNPJ(cnpj: string | null | undefined): string {
  if (!cnpj) return '—'
  const d = cnpj.replace(/\D/g, '')
  if (d.length !== 14) return cnpj
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

export function formatarCPFouCNPJ(doc: string | null | undefined): string {
  if (!doc) return '—'
  const d = doc.replace(/\D/g, '')
  if (d.length === 14) return formatarCNPJ(d)
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  return doc
}

export function hojeISO(): string {
  return new Date().toISOString().slice(0, 10)
}

export function statusProdutoLabel(status: string | null | undefined): { label: string; cor: string } {
  switch (status) {
    case 'ok':
      return { label: 'OK', cor: 'bg-verde-100 text-verde-800' }
    case 'abaixo_meta':
      return { label: 'Abaixo da meta', cor: 'bg-amber-100 text-amber-700' }
    case 'abaixo_minimo':
      return { label: 'Abaixo do mínimo', cor: 'bg-red-100 text-red-700' }
    case 'dados_incompletos':
      return { label: 'Dados incompletos', cor: 'bg-amber-100 text-amber-700' }
    case 'inviavel':
      return { label: 'Meta inviável', cor: 'bg-red-100 text-red-700' }
    case 'sem_ficha':
      return { label: 'Sem ficha', cor: 'bg-slate-200 text-slate-600' }
    case 'sem_preco':
      return { label: 'Sem preço', cor: 'bg-slate-200 text-slate-600' }
    default:
      return { label: status ?? '—', cor: 'bg-slate-200 text-slate-600' }
  }
}

export function statusImportacaoLabel(status: string | null | undefined): string {
  switch (status) {
    case 'processando':
      return 'Processando'
    case 'em_revisao':
      return 'Em revisão'
    case 'confirmada':
      return 'Confirmada'
    case 'descartada':
      return 'Descartada'
    case 'erro':
      return 'Erro'
    default:
      return status ?? '—'
  }
}

export function statusLinhaLabel(status: string | null | undefined): { label: string; icone: string } {
  switch (status) {
    case 'vinculado':
      return { label: 'Vinculado', icone: '✓' }
    case 'atencao':
      return { label: 'Atenção', icone: '!' }
    case 'novo':
      return { label: 'Novo', icone: '+' }
    default:
      return { label: status ?? '—', icone: '?' }
  }
}

export function variacaoCor(pct: number | null | undefined): string {
  if (pct == null) return 'text-slate-500'
  if (pct > 0) return 'text-red-600'
  if (pct < 0) return 'text-verde-700'
  return 'text-slate-500'
}

export function variacaoSinal(pct: number | null | undefined): string {
  if (pct == null) return '—'
  const s = pct > 0 ? '+' : ''
  return `${s}${pct.toFixed(1).replace('.', ',')}%`
}

export function erroAmigavel(e: unknown): string {
  const msg =
    e instanceof Error
      ? e.message
      : typeof e === 'object' && e && 'message' in e
        ? String((e as { message: unknown }).message)
        : String(e)
  if (/circular|ciclo/i.test(msg))
    return 'Referência circular entre pré-preparos. Um pré-preparo não pode conter ele mesmo, direta ou indiretamente.'
  if (/insumos_rest_nome_norm_uq/.test(msg)) return 'Já existe um insumo ativo com esse nome.'
  if (/duplicate key|unique/i.test(msg)) return 'Já existe um registro com esses dados (duplicado).'
  if (/row-level security|permission denied/i.test(msg)) return 'Sem permissão para esta ação.'
  if (/network|fetch/i.test(msg)) return 'Falha de conexão. Verifique sua internet e tente novamente.'
  return msg || 'Erro inesperado. Tente novamente.'
}

export function tempoRelativo(iso: string | null | undefined): string {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  const dias = Math.floor(diff / 86400000)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'há 1 dia'
  if (dias < 30) return `há ${dias} dias`
  const meses = Math.floor(dias / 30)
  if (meses === 1) return 'há 1 mês'
  if (meses < 12) return `há ${meses} meses`
  const anos = Math.floor(meses / 12)
  return anos === 1 ? 'há 1 ano' : `há ${anos} anos`
}

// Unidades compatíveis por família e conversão local (g↔kg, ml↔l, un→un)
export const FAMILIA_UN: Record<string, string[]> = {
  g: ['g', 'kg'], kg: ['g', 'kg'],
  ml: ['ml', 'l'], l: ['ml', 'l'],
  un: ['un'],
}
export function convUnLocal(qtd: number, de: string, para: string): number | null {
  if (de === para) return qtd
  const f: Record<string, number> = { 'g>kg': 0.001, 'kg>g': 1000, 'ml>l': 0.001, 'l>ml': 1000 }
  const fat = f[`${de}>${para}`]
  return fat == null ? null : qtd * fat
}

// Converte qtd em qualquer unidade para a unidade_uso do insumo.
// Mesma família: conversão direta (g↔kg). Família diferente: ponte pela
// embalagem — "1 un = 175 g" faz 1 un virar 175 g.
export function convParaUso(
  qtd: number,
  de: string,
  insumo: { unidade_uso: string; unidade_compra: string; qtd_por_embalagem: number | null },
): number | null {
  const dir = convUnLocal(qtd, de, insumo.unidade_uso)
  if (dir != null) return dir
  const emCompra = convUnLocal(qtd, de, insumo.unidade_compra)
  const emb = insumo.qtd_por_embalagem ?? 0
  if (emCompra != null && emb > 0) return emCompra * emb
  return null
}

// Inverso de convParaUso: quanto da unidade `para` equivale a `qtd` em unidade_uso.
export function convDeUso(
  qtd: number,
  para: string,
  insumo: { unidade_uso: string; unidade_compra: string; qtd_por_embalagem: number | null },
): number | null {
  const dir = convUnLocal(qtd, insumo.unidade_uso, para)
  if (dir != null) return dir
  const emb = insumo.qtd_por_embalagem ?? 0
  if (emb > 0) return convUnLocal(qtd / emb, insumo.unidade_compra, para)
  return null
}
