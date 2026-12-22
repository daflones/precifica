// Edge Function: extrair-importacao
// Recebe { importacao_id }, lê o arquivo do bucket "importacoes", extrai os dados
// (XML de NF-e direto; imagem/PDF/texto via OpenRouter/GPT-4o mini) e grava importacao_itens.
// Nunca grava dados de negócio diretamente — tudo fica em "em_revisao".

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { XMLParser } from 'https://esm.sh/fast-xml-parser@4.5.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const OPENROUTER_API_KEY = Deno.env.get('OPENROUTER_API_KEY')
const LLM_MODEL = Deno.env.get('LLM_MODEL') ?? 'openai/gpt-4o-mini'
// Imagens/fotos precisam de visão melhor que o mini — configurável por secret
const LLM_MODEL_VISION = Deno.env.get('LLM_MODEL_VISION') ?? 'google/gemini-3.5-flash'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- parsers ----------

function norm(s: unknown): string {
  return String(s ?? '').trim()
}
/** A IA às vezes devolve a string literal "null"/"undefined" — vira vazio. */
function normUn(s: unknown): string | null {
  const v = norm(s).toLowerCase()
  return v === 'null' || v === 'undefined' || v === '' ? null : v
}
/** unidade_uso válida para o check de insumos ('g','ml','un'). */
function unUso(s: unknown): 'g' | 'ml' | 'un' {
  const v = norm(s).toLowerCase()
  return v === 'kg' || v === 'g' ? 'g' : v === 'l' || v === 'ml' ? 'ml' : 'un'
}
function num(s: unknown): number | null {
  if (s == null || s === '') return null
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** NF-e 4.0: infNFe/det/[*] com prod, imposto/vTotTrib opcional. */
function parseNfeXml(xml: string) {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })
  const doc = parser.parse(xml)
  const inf = doc?.nfeProc?.NFe?.infNFe ?? doc?.NFe?.infNFe
  if (!inf) throw new Error('XML não parece uma NF-e válida (infNFe não encontrado)')

  const ide = inf.ide ?? {}
  const emit = inf.emit ?? {}
  const total = inf.total?.ICMSTot ?? {}
  const transp = inf.transp ?? {}

  const chave = norm(inf['@_Id'] ?? inf['@_versao'])
  const itens = (Array.isArray(inf.det) ? inf.det : inf.det ? [inf.det] : []).map((d: any, i: number) => {
    const p = d.prod ?? {}
    const vUn = num(p.vUnCom ?? p.vUnTrib ?? p.vProd)
    const qCom = num(p.qCom)
    const vProd = num(p.vProd)
    return {
      ordem: i,
      descricao_original: norm(p.xProd),
      codigo_fornecedor: norm(p.cProd),
      quantidade: qCom,
      unidade: norm(p.uCom),
      valor_unitario: vUn,
      valor_total: vProd ?? (qCom != null && vUn != null ? qCom * vUn : null),
    }
  })

  return {
    fornecedor: { nome: norm(emit.xNome), cnpj: norm(emit.CNPJ) },
    numero_nota: norm(ide.nNF),
    chave_acesso: chave.replace(/^NFe/, ''),
    data_emissao: norm(ide.dhEmi ?? ide.dEmi).slice(0, 10) || null,
    valor_total: num(total.vNF),
    itens,
    dados_extraidos: { transportadora: norm(transp.transporta?.xNome) || null },
  }
}

/** Chama o LLM (OpenRouter, API compatível com OpenAI) com visão/texto pedindo JSON estrito. */
async function extrairComLLM(tipo: string, formato: string, arquivo: Uint8Array | null, mime: string | null, texto: string | null, catsTexto = ''): Promise<any> {
  if (!OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY não configurada nas Edge Functions')

  const schemaNota = `{"fornecedor":{"nome":"","cnpj":""},"numero_nota":"","chave_acesso":"","data_emissao":"YYYY-MM-DD","valor_total":0,"itens":[{"codigo":"","descricao":"","nome_insumo":"","categoria":"","unidade":"","quantidade":0,"valor_unitario":0,"valor_total":0,"embalagem":{"qtd":0,"un":""}}]}`
  const schemaFicha = `{"nome":"","categoria":"","rendimento":0,"unidade_rendimento":"g|ml|un","ingredientes":[{"descricao":"","quantidade":0,"unidade":"","tipo":"ingrediente|outro_custo"}]}`

  const instrucao = tipo === 'nota_fiscal'
    ? `Você é um extrator OCR de notas fiscais brasileiras (NF-e, NFC-e, cupom fiscal, DANFE) em fotos/digitalizações.
Regras obrigatórias:
- Transcreva cada campo EXATAMENTE como está impresso no documento. NUNCA invente ou estime nomes, quantidades ou preços.
- Extraia TODOS os itens da tabela de produtos, na ordem impressa. Antes de responder, conte as linhas da tabela e confira se o array "itens" tem o mesmo número de elementos.
- data_emissao: a data de emissão impressa na nota, normalmente DD/MM/AAAA — converta para YYYY-MM-DD.
- chave_acesso: a sequência de 44 dígitos, se existir; senão null.
- valor_unitario e valor_total: números decimais puros, sem símbolo de moeda; valor_total é o total geral da nota.
- descricao: o nome completo do produto como impresso (pode manter abreviações impressas).
- unidade: a unidade de COMPRA impressa na coluna UNIDADE/UN do item (ex.: un, unid, bd, cx, pc, fd, pct, kg, lt). NÃO é o peso/conteúdo do produto — a gramatura vai em "embalagem". Use "kg"/"l" SOMENTE quando o item é vendido a peso/volume (a coluna UNIDADE mostra KG/LT e a QUANTIDADE é o peso). Potes, baldes e caixas são "bd"/"cx"/"un", mesmo que a descrição diga "2KG". Na dúvida, "un".
- quantidade: o número de unidades de compra impresso na coluna QUANTIDADE, exatamente como está (1,0000 → 1). Nunca converta para peso.
- nome_insumo: o nome GENÉRICO e limpo do produto para cadastro de insumo — SEM marca, SEM código, SEM embalagem/tamanho, capitalizado normalmente. Ex.: "GELEIA PIMENTA 2KG HOMEMADE" → "Geleia de pimenta"; "REQUEIJAO CREM 1,5KG CATUPIRY" → "Requeijão cremoso"; "RECHEIO FORN BRANCO 1,005KG DOCEIRO" → "Recheio forneável branco".
- embalagem: o conteúdo total de UMA unidade de compra, deduzido da descrição (a gramatura costuma estar no nome). Ex.: "GELEIA PIMENTA 1,5KG" → {"qtd":1.5,"un":"kg"}; "REFRI PET 2L" → {"qtd":2,"un":"l"}; "FARDO 6X2L" → {"qtd":12,"un":"l"}; "CX 12UN 500G" → {"qtd":6,"un":"kg"}; "PCT C/10" → {"qtd":10,"un":"un"}. un deve ser "kg","g","l","ml" ou "un". Se não houver indicação de conteúdo, null.
- categoria: a categoria de insumo mais adequada dentre estas existentes: ${catsTexto}. Se nenhuma servir, uma palavra genérica curta (ex.: "Condimentos", "Padaria").
- Se algum campo estiver ilegível ou inexistente, use null — nunca adivinhe.
- Responda SOMENTE com JSON válido neste formato exato: ${schemaNota}`
    : `Você é um extrator de fichas técnicas de restaurante. Regras:
- Transcreva os dados EXATAMENTE como informados; nunca invente ingredientes.
- Extraia TODOS os ingredientes/itens listados, na ordem.
- Linhas de embalagem ou custo que não é ingrediente (ex.: "caixa de pizza", "embalagem delivery", "sacola", "talher", "copo", "guardanapo", "descartável") TAMBÉM devem ser extraídas — marque "tipo":"outro_custo", unidade "un" e quantidade 1 se não houver.
- Ingredientes de verdade usam "tipo":"ingrediente".
- Se algum campo não existir ou estiver ilegível, use null — nunca adivinhe.
- Responda SOMENTE com JSON válido neste formato exato: ${schemaFicha}`

  const content: any[] = [{ type: 'text', text: instrucao }]

  if (formato === 'texto' && texto) {
    content.push({ type: 'text', text: `Texto da ficha/nota:\n${texto}` })
  } else if (arquivo) {
    const b64 = uint8ToBase64(arquivo)
    content.push({
      type: 'image_url',
      image_url: { url: `data:${mime ?? 'image/jpeg'};base64,${b64}` },
    })
  } else {
    throw new Error('Nenhum conteúdo para extrair')
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${OPENROUTER_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: arquivo ? LLM_MODEL_VISION : LLM_MODEL,
      max_tokens: 8192,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    }),
  })

  if (!res.ok) throw new Error(`LLM respondeu ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const textoResp = data?.choices?.[0]?.message?.content ?? ''
  const parsed = JSON.parse(textoResp.replace(/```json|```/g, '').trim())

  if (tipo === 'nota_fiscal') {
    return {
      fornecedor: { nome: norm(parsed.fornecedor?.nome), cnpj: norm(parsed.fornecedor?.cnpj) },
      numero_nota: norm(parsed.numero_nota),
      chave_acesso: norm(parsed.chave_acesso),
      data_emissao: norm(parsed.data_emissao).slice(0, 10) || null,
      valor_total: num(parsed.valor_total),
      itens: (parsed.itens ?? []).map((it: any, i: number) => ({
        ordem: i,
        descricao_original: norm(it.descricao),
        nome_insumo: norm(it.nome_insumo),
        categoria: norm(it.categoria) || null,
        codigo_fornecedor: norm(it.codigo),
        quantidade: num(it.quantidade),
        unidade: normUn(it.unidade),
        valor_unitario: num(it.valor_unitario),
        valor_total: num(it.valor_total),
        embalagem: it.embalagem && num(it.embalagem.qtd) != null
          ? { qtd: num(it.embalagem.qtd), un: norm(it.embalagem.un).toLowerCase() }
          : null,
      })),
      dados_extraidos: parsed,
    }
  }

  return {
    cabecalho: {
      nome: norm(parsed.nome),
      categoria: norm(parsed.categoria) || null,
      rendimento: num(parsed.rendimento) ?? 1,
      unidade_rendimento: norm(parsed.unidade_rendimento) || 'g',
    },
    itens: (parsed.ingredientes ?? []).map((it: any, i: number) => {
      const outro = it.tipo === 'outro_custo' || RE_OUTRO_CUSTO.test(norm(it.descricao))
      return {
        ordem: i,
        descricao_original: norm(it.descricao),
        quantidade: num(it.quantidade) ?? (outro ? 1 : null),
        unidade: normUn(it.unidade) ?? (outro ? 'un' : null),
        tipo_item: outro ? 'outro_custo' : 'ingrediente',
      }
    }),
    dados_extraidos: parsed,
  }
}

/** Termos de embalagem/custo não-ingrediente — classificação determinística (§3.5). */
const RE_OUTRO_CUSTO = /embalag|sacola|talher|descart|caixa|pote d|copo d|guardanapo/i

// ---------- vínculo de itens ----------

const normTxt = (s: unknown) =>
  norm(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Conteúdo de 1 unidade de compra em unidade de uso (g/ml/un). */
function embalagemDe(it: any): { qtd: number | null; unUso: 'g' | 'ml' | 'un' } {
  // 1) conteúdo da embalagem (IA) ou deduzido da descrição ("1,5KG", "500ML", "2LT") —
  //    vence o rótulo da unidade, que a IA costuma marcar 'kg' até em potes (BD na NF)
  let q = it.embalagem?.qtd ?? null
  let un = String(it.embalagem?.un ?? '').toLowerCase()
  if (q == null || !un) {
    const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|l|lt|ml)\b/i.exec(it.descricao_original ?? '')
    if (m) {
      q = q ?? parseFloat(m[1].replace(',', '.'))
      un = un || m[2].toLowerCase().replace(/^lt$/, 'l')
    }
  }
  // 2) sem conteúdo identificado: unidade da nota por peso/volume (preço por kg/l)
  if (q == null || !un) {
    const nu = String(it.unidade ?? '').toLowerCase()
    if (nu === 'kg') return { qtd: 1000, unUso: 'g' }
    if (nu === 'g') return { qtd: 1, unUso: 'g' }
    if (nu === 'l' || nu === 'lt') return { qtd: 1000, unUso: 'ml' }
    if (nu === 'ml') return { qtd: 1, unUso: 'ml' }
    return { qtd: null, unUso: 'un' }
  }
  if (un === 'kg') return { qtd: q * 1000, unUso: 'g' }
  if (un === 'g') return { qtd: q, unUso: 'g' }
  if (un === 'l' || un === 'lt') return { qtd: q * 1000, unUso: 'ml' }
  if (un === 'ml') return { qtd: q, unUso: 'ml' }
  // 'un' fracionado é quantidade comprada, não conteúdo (NF "UN 7,52") — embalagem = 1 un
  if (un === 'un') return { qtd: Number.isInteger(q) ? q : 1, unUso: 'un' }
  return { qtd: null, unUso: 'un' }
}

async function vincularItensNota(admin: any, restauranteId: string, itens: any[]) {
  const { data: dePara } = await admin
    .schema('precifica')
    .from('fornecedor_de_para')
    .select('codigo_fornecedor, insumo_id, qtd_por_embalagem')
    .eq('restaurante_id', restauranteId)

  const mapa = new Map((dePara ?? []).map((d: any) => [norm(d.codigo_fornecedor).toLowerCase(), d]))

  // categorias de insumo existentes p/ resolver a sugestão da IA
  const { data: cats } = await admin
    .schema('precifica')
    .from('categorias')
    .select('id, nome')
    .eq('restaurante_id', restauranteId)
    .eq('tipo', 'insumo')
  const catMap = new Map((cats ?? []).map((c: any) => [normTxt(c.nome), c.id as string]))

  for (const it of itens) {
    // embalagem → unidade de uso + qtd por embalagem
    const emb = embalagemDe(it)
    it.qtd_por_embalagem = emb.qtd ?? it.qtd_por_embalagem ?? null
    it.unidade_uso = emb.unUso
    // categoria sugerida pela IA → id (cria se não existir)
    it.categoria_id = null
    const catNome = normTxt(it.categoria)
    if (catNome) {
      let cid = catMap.get(catNome)
      if (!cid) {
        const { data: nova } = await admin
          .schema('precifica')
          .from('categorias')
          .insert({ restaurante_id: restauranteId, tipo: 'insumo', nome: it.categoria })
          .select('id')
          .single()
        if (nova?.id) { cid = nova.id; catMap.set(catNome, nova.id) }
      }
      it.categoria_id = cid ?? null
    }

    // dados da compra que o confirmar aplica ao insumo vinculado
    // (ultima nota sempre vence: unidade de uso/embalagem também atualizam)
    const dadosCompra = () => ({
      nome: it.nome_insumo || it.descricao_original,
      categoria_id: it.categoria_id ?? null,
      unidade_compra: it.unidade || 'un',
      unidade_uso: it.unidade_uso ?? 'un',
      qtd_por_embalagem: it.qtd_por_embalagem ?? 1,
      fator_correcao: 1,
    })

    // 1) memória fornecedor_de_para
    const hit = mapa.get(norm(it.codigo_fornecedor).toLowerCase())
    if (hit) {
      it.insumo_id = hit.insumo_id
      it.status_linha = 'vinculado'
      it.acao = 'vincular'
      it.confianca = 1
      it.qtd_por_embalagem = it.qtd_por_embalagem ?? hit.qtd_por_embalagem ?? null
      it.dados_novo_insumo = dadosCompra()
      continue
    }
    // 2) similaridade (prefere o nome limpo — descrição de nota traz marca/código/embalagem)
    const textoBusca = it.nome_insumo || it.descricao_original
    const { data: sims } = await admin
      .schema('precifica')
      .rpc('buscar_insumos_similares', { p_restaurante: restauranteId, p_texto: textoBusca, p_limite: 3 })
    const melhor = sims?.[0]
    if (melhor && melhor.score >= 0.6) {
      it.insumo_id = melhor.insumo_id
      it.status_linha = melhor.score >= 0.85 ? 'vinculado' : 'atencao'
      it.acao = 'vincular'
      it.confianca = Number(melhor.score.toFixed(3))
      it.dados_novo_insumo = dadosCompra()
    } else {
      it.status_linha = 'novo'
      it.acao = 'criar'
      it.insumo_id = null
      it.dados_novo_insumo = dadosCompra()
    }
  }
}

async function vincularItensFicha(admin: any, restauranteId: string, itens: any[]) {
  for (const it of itens) {
    // sem descrição não há o que casar — a linha fica para o usuário preencher
    if (!norm(it.descricao_original).trim()) { it.status_linha = 'atencao'; continue }
    // insumo e pré-preparo competem pelo score — vence o mais próximo
    const [{ data: sims }, { data: pps }] = await Promise.all([
      admin.schema('precifica')
        .rpc('buscar_insumos_similares', { p_restaurante: restauranteId, p_texto: it.descricao_original, p_limite: 3 }),
      admin.schema('precifica')
        .rpc('buscar_preparos_similares', { p_restaurante: restauranteId, p_texto: it.descricao_original, p_limite: 3 }),
    ])
    const ins = sims?.[0] as { insumo_id: string; score: number } | undefined
    const pp = pps?.[0] as { pre_preparo_id: string; score: number } | undefined
    const insOk = !!ins && ins.score >= 0.6
    const ppOk = !!pp && pp.score >= 0.6
    if (ppOk && insOk ? pp!.score >= ins!.score : ppOk) {
      it.pre_preparo_id = pp!.pre_preparo_id
      it.insumo_id = null
      const ambiguo = insOk && pp!.score - ins!.score < 0.15
      it.status_linha = pp!.score >= 0.85 && !ambiguo ? 'vinculado' : 'atencao'
      it.confianca = Number(pp!.score.toFixed(3))
      continue
    }
    if (insOk) {
      it.insumo_id = ins!.insumo_id
      it.pre_preparo_id = null
      const ambiguo = ppOk && ins!.score - pp!.score < 0.15
      it.status_linha = ins!.score >= 0.85 && !ambiguo ? 'vinculado' : 'atencao'
      it.confianca = Number(ins!.score.toFixed(3))
      continue
    }
    it.status_linha = 'novo'
    it.acao = 'criar'
    it.dados_novo_insumo = {
      nome: it.descricao_original,
      unidade_compra: it.unidade || 'un',
      unidade_uso: unUso(it.unidade),
      qtd_por_embalagem: it.quantidade ?? 1,
      fator_correcao: 1,
    }
  }
}

// ---------- handler ----------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  let importacao_id: string | undefined
  try {
    const body = await req.json().catch(() => ({}))
    importacao_id = body?.importacao_id
    if (!importacao_id) return json({ error: 'importacao_id obrigatório' }, 400)

    const authHeader = req.headers.get('Authorization') ?? ''
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
    const { data: { user }, error: authErr } = await userClient.auth.getUser()
    if (authErr || !user) return json({ error: 'Não autenticado' }, 401)

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { db: { schema: 'precifica' } })

    const { data: imp, error: impErr } = await admin
      .from('importacoes')
      .select('*')
      .eq('id', importacao_id)
      .single()
    if (impErr || !imp) return json({ error: 'Importação não encontrada' }, 404)

    // garante que o usuário é membro do restaurante da importação
    const { data: membro } = await admin
      .from('membros')
      .select('id')
      .eq('restaurante_id', imp.restaurante_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membro) return json({ error: 'Sem permissão para este restaurante' }, 403)

    await admin.from('importacoes').update({ status: 'processando', erro_msg: null }).eq('id', importacao_id)

    // baixa o arquivo do storage (se houver)
    let arquivo: Uint8Array | null = null
    let mime: string | null = null
    if (imp.arquivo_path) {
      const { data: blob, error: dlErr } = await admin.storage.from('importacoes').download(imp.arquivo_path)
      if (dlErr) throw new Error(`Falha ao baixar arquivo: ${dlErr.message}`)
      arquivo = new Uint8Array(await blob.arrayBuffer())
      mime = blob.type || null
    }

    // categorias de insumo existentes (orienta a IA a escolher uma já cadastrada)
    let catsTexto = ''
    if (imp.tipo === 'nota_fiscal') {
      const { data: cats } = await admin
        .from('categorias')
        .select('nome')
        .eq('restaurante_id', imp.restaurante_id)
        .eq('tipo', 'insumo')
      catsTexto = (cats ?? []).map((c: any) => c.nome).join(', ')
    }

    // extrai
    let extraido: any
    if (imp.formato === 'xml' && arquivo) {
      extraido = parseNfeXml(new TextDecoder().decode(arquivo))
    } else if (imp.formato === 'texto' && imp.texto_original) {
      extraido = await extrairComLLM(imp.tipo, 'texto', null, null, imp.texto_original, catsTexto)
    } else {
      extraido = await extrairComLLM(imp.tipo, imp.formato, arquivo, mime, imp.texto_original, catsTexto)
    }

    const itens = extraido.itens ?? []
    if (itens.length === 0) throw new Error('Nenhum item extraído do arquivo')

    // vincula itens a insumos/pré-preparos existentes
    if (imp.tipo === 'nota_fiscal') await vincularItensNota(admin, imp.restaurante_id, itens)
    else await vincularItensFicha(admin, imp.restaurante_id, itens)

    // hash para detectar duplicidade de nota (chave de acesso já é única por índice)
    const arquivoHash = imp.arquivo_hash ?? (await sha256Hex(JSON.stringify(extraido.dados_extraidos ?? {})))

    const patch: any = {
      status: 'em_revisao',
      dados_extraidos: extraido.dados_extraidos ?? extraido,
      arquivo_hash: arquivoHash,
      valor_total: extraido.valor_total ?? imp.valor_total,
    }
    if (imp.tipo === 'nota_fiscal') {
      patch.fornecedor_nome = extraido.fornecedor?.nome ?? null
      patch.fornecedor_cnpj = extraido.fornecedor?.cnpj ?? null
      patch.numero_nota = extraido.numero_nota ?? null
      patch.chave_acesso = extraido.chave_acesso || null
      patch.data_emissao = extraido.data_emissao ?? null
    } else {
      patch.cabecalho = extraido.cabecalho ?? null
    }

    const { error: upErr } = await admin.from('importacoes').update(patch).eq('id', importacao_id)
    if (upErr) {
      if (String(upErr.message).includes('importacoes_chave_uq') || String(upErr.code) === '23505') {
        throw new Error('Esta nota já foi importada anteriormente (chave de acesso duplicada).')
      }
      throw upErr
    }

    // Reprocessamento: remove itens de uma extração anterior para não duplicar
    await admin.from('importacao_itens').delete().eq('importacao_id', importacao_id)

    const rows = itens.map((it: any) => ({
      restaurante_id: imp.restaurante_id,
      importacao_id,
      ordem: it.ordem ?? 0,
      descricao_original: it.descricao_original ?? it.descricao ?? '',
      codigo_fornecedor: it.codigo_fornecedor ?? it.codigo ?? null,
      quantidade: it.quantidade ?? null,
      unidade: it.unidade ?? null,
      valor_unitario: it.valor_unitario ?? null,
      valor_total: it.valor_total ?? null,
      qtd_por_embalagem: it.qtd_por_embalagem ?? null,
      insumo_id: it.insumo_id ?? null,
      pre_preparo_id: it.pre_preparo_id ?? null,
      acao: it.acao ?? 'vincular',
      tipo_item: it.tipo_item ?? 'ingrediente',
      status_linha: it.status_linha ?? 'atencao',
      confianca: it.confianca ?? null,
      dados_novo_insumo: it.dados_novo_insumo ?? null,
    }))

    const { error: insErr } = await admin.from('importacao_itens').insert(rows)
    if (insErr) throw insErr

    return json({ ok: true, itens: rows.length, status: 'em_revisao' })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // tenta marcar erro na importação
    try {
      const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { db: { schema: 'precifica' } })
      if (importacao_id) {
        await admin.from('importacoes').update({ status: 'erro', erro_msg: msg.slice(0, 500) }).eq('id', importacao_id)
      }
    } catch { /* noop */ }
    return json({ error: msg }, 500)
  }
})
