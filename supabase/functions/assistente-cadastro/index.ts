// Edge Function: assistente-cadastro
// Concierge de cadastro: recebe a conversa + mensagem do usuário, chama o LLM
// (OpenRouter / GPT-4o mini) para extrair dados parciais e fazer perguntas de
// acompanhamento. Nunca grava dados de negócio diretamente — quando o rascunho
// estiver pronto, gera uma `importacao` em "em_revisao" que segue o fluxo de
// revisão/confirmacao já existente.
//
// Body: { conversa_id?, mensagem?: string, acao?: 'mensagem'|'gerar_revisao' }
// Resposta: { conversa_id, resposta, perguntas[], chips[], extracao_parcial,
//             pronto_para_revisao, importacao_id? }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const OPENROUTER_API_KEY = Deno.env.get('OPENROUTER_API_KEY')
const LLM_MODEL = Deno.env.get('LLM_MODEL') ?? 'openai/gpt-4o-mini'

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

const norm = (s: unknown) => String(s ?? '').trim()
const num = (s: unknown): number | null => {
  if (s == null || s === '') return null
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const SYSTEM_PROMPT = `Você é a assistente de cadastro do Precifica, SaaS de precificação para restaurantes.
Seu trabalho é ajudar o usuário a cadastrar compras (notas/recibos), insumos e fichas técnicas por conversa.

Regras:
- Responda SOMENTE com JSON válido no formato especificado. Nunca inclua texto fora do JSON.
- Extraia os dados que o usuário informou; NUNCA invente valores (preço, quantidade, unidade, fornecedor).
- Quando faltar dado essencial (quantidade, unidade, preço de compra, rendimento da ficha), faça uma pergunta curta e específica em "perguntas".
- Gere "chips" com respostas rápidas plausíveis para a pergunta principal (máx. 4, curtos).
- Acumule em "extracao_parcial" tudo que já foi confirmado na conversa.
- "pronto_para_revisao" = true sempre que houver ao menos 1 item com descricao e quantidade
  (para nota_fiscal também valor_unitario). Não exija CNPJ nem campos opcionais.
- Português do Brasil, tom prático e direto, frases curtas.

Formato de saída:
{
  "resposta": "texto da sua resposta ao usuário",
  "perguntas": ["pergunta 1", "pergunta 2"],
  "chips": ["resposta rápida 1", "resposta rápida 2"],
  "extracao_parcial": {
    "tipo": "nota_fiscal | ficha_produto | ficha_preparo | null",
    "fornecedor": {"nome": "...", "cnpj": "... ou null"},
    "cabecalho": {"nome": "...", "categoria": "... ou null", "rendimento": 0, "unidade_rendimento": "g|ml|un"},
    "itens": [{"descricao": "...", "quantidade": 0, "unidade": "g|kg|ml|l|un", "valor_unitario": 0}]
  },
  "pronto_para_revisao": false
}
Campos desconhecidos devem ser null. Quantidades e valores sempre numéricos (sem R$).`

async function chamarLLM(historico: { papel: string; conteudo: string }[], contexto: string): Promise<any> {
  if (!OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY não configurada')
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${OPENROUTER_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: LLM_MODEL,
      max_tokens: 1200,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'system', content: `Contexto do restaurante:\n${contexto}` },
        ...historico.map((m) => ({
          role: m.papel === 'usuario' ? 'user' : 'assistant',
          content: m.papel === 'assistente'
            ? m.conteudo // já em texto legível; extração vai no contexto
            : m.conteudo,
        })),
      ],
    }),
  })
  if (!res.ok) throw new Error(`LLM respondeu ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const texto = data?.choices?.[0]?.message?.content ?? ''
  return JSON.parse(texto.replace(/```json|```/g, '').trim())
}

function normalizarExtracao(raw: any) {
  if (!raw || typeof raw !== 'object') return null
  const tipo = ['nota_fiscal', 'ficha_produto', 'ficha_preparo'].includes(raw.tipo) ? raw.tipo : null
  const itens = (Array.isArray(raw.itens) ? raw.itens : []).map((it: any, i: number) => ({
    ordem: i,
    descricao_original: norm(it.descricao ?? it.descricao_original),
    quantidade: num(it.quantidade),
    unidade: norm(it.unidade) || null,
    valor_unitario: num(it.valor_unitario),
    valor_total: num(it.valor_total),
  })).filter((it: any) => it.descricao_original)
  return {
    tipo,
    fornecedor: raw.fornecedor ? { nome: norm(raw.fornecedor.nome), cnpj: norm(raw.fornecedor.cnpj) || null } : null,
    cabecalho: raw.cabecalho
      ? {
          nome: norm(raw.cabecalho.nome),
          categoria: norm(raw.cabecalho.categoria) || null,
          rendimento: num(raw.cabecalho.rendimento) ?? 1,
          unidade_rendimento: norm(raw.cabecalho.unidade_rendimento) || 'g',
        }
      : null,
    itens,
  }
}

async function vincularItens(admin: any, restauranteId: string, tipo: string, itens: any[]) {
  for (const it of itens) {
    const { data: sims } = await admin
      .schema('precifica')
      .rpc('buscar_insumos_similares', { p_restaurante: restauranteId, p_texto: it.descricao_original, p_limite: 3 })
    const melhor = sims?.[0]
    if (melhor && melhor.score >= 0.6) {
      it.insumo_id = melhor.insumo_id
      it.status_linha = melhor.score >= 0.85 ? 'vinculado' : 'atencao'
      it.acao = 'vincular'
      it.confianca = Number(melhor.score.toFixed(3))
      continue
    }
    if (tipo !== 'nota_fiscal') {
      const { data: pps } = await admin
        .schema('precifica')
        .from('pre_preparos')
        .select('id, nome')
        .eq('restaurante_id', restauranteId)
        .eq('ativo', true)
      const alvo = it.descricao_original.toLowerCase()
      const pp = (pps ?? []).find((p: any) => {
        const n = norm(p.nome).toLowerCase()
        return n === alvo || n.includes(alvo) || alvo.includes(n)
      })
      if (pp) {
        it.pre_preparo_id = pp.id
        it.status_linha = 'vinculado'
        it.acao = 'vincular'
        it.confianca = 0.9
        continue
      }
    }
    it.status_linha = 'novo'
    it.acao = 'criar'
    it.dados_novo_insumo = {
      nome: it.descricao_original,
      unidade_compra: it.unidade || 'un',
      unidade_uso: it.unidade || 'un',
      qtd_por_embalagem: it.quantidade ?? 1,
      fator_correcao: 1,
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  try {
    const body = await req.json().catch(() => ({}))
    const acao = body?.acao === 'gerar_revisao' ? 'gerar_revisao' : 'mensagem'

    const authHeader = req.headers.get('Authorization') ?? ''
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
    const { data: { user }, error: authErr } = await userClient.auth.getUser()
    if (authErr || !user) return json({ error: 'Não autenticado' }, 401)

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { db: { schema: 'precifica' } })
    const { data: membro } = await admin
      .from('membros')
      .select('restaurante_id')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle()
    if (!membro) return json({ error: 'Usuário sem restaurante' }, 403)
    const restauranteId = membro.restaurante_id as string

    // conversa: existente ou nova
    let conversaId = body?.conversa_id as string | undefined
    if (conversaId) {
      const { data: conv } = await admin
        .from('conversa_ia')
        .select('id, status')
        .eq('id', conversaId)
        .eq('restaurante_id', restauranteId)
        .maybeSingle()
      if (!conv) return json({ error: 'Conversa não encontrada' }, 404)
    } else {
      const { data: conv, error: convErr } = await admin
        .from('conversa_ia')
        .insert({ restaurante_id: restauranteId })
        .select('id')
        .single()
      if (convErr) throw convErr
      conversaId = conv!.id
    }

    // ---------- gerar_revisao ----------
    if (acao === 'gerar_revisao') {
      const { data: msgs } = await admin
        .from('mensagem_ia')
        .select('extracao_parcial')
        .eq('conversa_id', conversaId)
        .not('extracao_parcial', 'is', null)
        .order('criado_em', { ascending: false })
        .limit(1)
      const extracao = normalizarExtracao(msgs?.[0]?.extracao_parcial)
      if (!extracao?.tipo || extracao.itens.length === 0) {
        return json({ error: 'Ainda não há dados suficientes para revisar' }, 400)
      }

      const { data: imp, error: impErr } = await admin
        .from('importacoes')
        .insert({
          restaurante_id: restauranteId,
          tipo: extracao.tipo,
          formato: 'texto',
          status: 'em_revisao',
          texto_original: 'Criado pela assistente de cadastro (conversa)',
          cabecalho: extracao.tipo === 'nota_fiscal' ? null : extracao.cabecalho,
          fornecedor_nome: extracao.tipo === 'nota_fiscal' ? extracao.fornecedor?.nome ?? null : null,
          fornecedor_cnpj: extracao.tipo === 'nota_fiscal' ? extracao.fornecedor?.cnpj ?? null : null,
          dados_extraidos: extracao,
        })
        .select('id')
        .single()
      if (impErr) throw impErr

      await vincularItens(admin, restauranteId, extracao.tipo, extracao.itens)
      const rows = extracao.itens.map((it: any) => ({
        restaurante_id: restauranteId,
        importacao_id: imp.id,
        ordem: it.ordem ?? 0,
        descricao_original: it.descricao_original,
        quantidade: it.quantidade ?? null,
        unidade: it.unidade ?? null,
        valor_unitario: it.valor_unitario ?? null,
        valor_total: it.valor_total ?? null,
        insumo_id: it.insumo_id ?? null,
        pre_preparo_id: it.pre_preparo_id ?? null,
        acao: it.acao ?? 'vincular',
        status_linha: it.status_linha ?? 'atencao',
        confianca: it.confianca ?? null,
        dados_novo_insumo: it.dados_novo_insumo ?? null,
      }))
      const { error: insErr } = await admin.from('importacao_itens').insert(rows)
      if (insErr) throw insErr

      await admin.from('conversa_ia').update({ status: 'concluida', importacao_id: imp.id }).eq('id', conversaId)
      await admin.from('mensagem_ia').insert({
        restaurante_id: restauranteId,
        conversa_id: conversaId,
        papel: 'assistente',
        conteudo: 'Pronto! Gerei a revisão da importação. Confira os itens antes de aplicar ao cadastro.',
      })
      return json({ conversa_id: conversaId, importacao_id: imp.id, ok: true })
    }

    // ---------- mensagem ----------
    const mensagem = norm(body?.mensagem)
    if (!mensagem) return json({ error: 'mensagem obrigatória' }, 400)

    await admin.from('mensagem_ia').insert({
      restaurante_id: restauranteId,
      conversa_id: conversaId,
      papel: 'usuario',
      conteudo: mensagem,
    })

    // define título da conversa na 1a mensagem
    const { data: convAtual } = await admin.from('conversa_ia').select('titulo').eq('id', conversaId).single()
    if (!convAtual?.titulo) {
      await admin.from('conversa_ia').update({ titulo: mensagem.slice(0, 60) }).eq('id', conversaId)
    }

    const { data: historico } = await admin
      .from('mensagem_ia')
      .select('papel, conteudo')
      .eq('conversa_id', conversaId)
      .order('criado_em', { ascending: true })
      .limit(20)

    // contexto enxuto: insumos existentes (para perguntar "é o mesmo ou novo?")
    const { data: insumos } = await admin
      .from('insumos')
      .select('nome, unidade_uso')
      .eq('restaurante_id', restauranteId)
      .eq('ativo', true)
      .order('nome')
      .limit(50)
    const { data: preps } = await admin
      .from('pre_preparos')
      .select('nome')
      .eq('restaurante_id', restauranteId)
      .eq('ativo', true)
      .order('nome')
      .limit(30)
    const { data: fornecedores } = await admin
      .from('fornecedores')
      .select('nome')
      .eq('restaurante_id', restauranteId)
      .order('nome')
      .limit(30)
    const contexto = [
      `Insumos cadastrados: ${(insumos ?? []).map((i: any) => i.nome).join(', ') || 'nenhum'}`,
      `Pré-preparos: ${(preps ?? []).map((p: any) => p.nome).join(', ') || 'nenhum'}`,
      `Fornecedores: ${(fornecedores ?? []).map((f: any) => f.nome).join(', ') || 'nenhum'}`,
      'Se um item parecer ser um insumo já cadastrado, pergunte se atualiza o existente ou se é um novo.',
    ].join('\n')

    const llm = await chamarLLM(historico ?? [], contexto)
    const extracao = normalizarExtracao(llm.extracao_parcial)
    const pronto = Boolean(llm.pronto_para_revisao) && Boolean(extracao?.tipo) && (extracao?.itens.length ?? 0) > 0

    await admin.from('mensagem_ia').insert({
      restaurante_id: restauranteId,
      conversa_id: conversaId,
      papel: 'assistente',
      conteudo: norm(llm.resposta) || 'Entendi.',
      extracao_parcial: extracao,
    })

    return json({
      conversa_id: conversaId,
      resposta: norm(llm.resposta) || 'Entendi.',
      perguntas: (Array.isArray(llm.perguntas) ? llm.perguntas : []).slice(0, 3).map((p: any) => String(p)),
      chips: (Array.isArray(llm.chips) ? llm.chips : []).slice(0, 4).map((c: any) => String(c)),
      extracao_parcial: extracao,
      pronto_para_revisao: pronto,
    })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Erro interno' }, 500)
  }
})
