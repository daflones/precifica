// Edge Function: insights-dashboard
// Recebe { regenerar?: boolean } e devolve { insights: [{titulo, texto, tom}] }
// para o restaurante do usuário. Usa OpenRouter (LLM_MODEL, padrão
// openai/gpt-4o-mini) e grava o resultado em precifica.insights_cache
// (cache de 6h — regenerar só sob demanda).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const OPENROUTER_API_KEY = Deno.env.get('OPENROUTER_API_KEY')
const LLM_MODEL = Deno.env.get('LLM_MODEL') ?? 'openai/gpt-4o-mini'
const CACHE_HORAS = 6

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

const fmt = (v: unknown) =>
  v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (v: unknown) => (v == null ? '—' : `${Number(v).toFixed(1)}%`)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)

  try {
    const body = await req.json().catch(() => ({}))
    const regenerar = Boolean(body?.regenerar)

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

    // cache fresco (< 6h) e sem regeneração forçada
    const { data: cache } = await admin
      .from('insights_cache')
      .select('insights, gerado_em')
      .eq('restaurante_id', restauranteId)
      .maybeSingle()
    if (
      cache &&
      !regenerar &&
      Date.now() - new Date(cache.gerado_em).getTime() < CACHE_HORAS * 3600_000
    ) {
      return json({ insights: cache.insights, gerado_em: cache.gerado_em, cache: true })
    }

    if (!OPENROUTER_API_KEY) return json({ error: 'OPENROUTER_API_KEY não configurada' }, 500)

    // recorte enxuto dos dados (poucos tokens)
    const [kpis, indices, risco, variacoes, desatualizados] = await Promise.all([
      admin.from('vw_dashboard_kpis').select('*').eq('restaurante_id', restauranteId).maybeSingle(),
      admin.from('vw_restaurante_indices').select('*').eq('restaurante_id', restauranteId).maybeSingle(),
      admin
        .from('vw_produtos_precificacao')
        .select('nome, preco_praticado, custo_porcao, lucro_liquido_pct, margem_contribuicao_pct, status')
        .eq('restaurante_id', restauranteId)
        .in('status', ['abaixo_meta', 'sem_preco', 'sem_ficha'])
        .order('lucro_liquido_pct', { ascending: true, nullsFirst: false })
        .limit(6),
      admin
        .from('vw_insumos_variacao')
        .select('nome, variacao_pct, custo_unitario')
        .eq('restaurante_id', restauranteId)
        .order('variacao_pct', { ascending: false, nullsFirst: false })
        .limit(6),
      admin
        .from('vw_insumos_desatualizados')
        .select('nome, dias_sem_atualizar')
        .eq('restaurante_id', restauranteId)
        .order('dias_sem_atualizar', { ascending: false })
        .limit(5),
    ])

    const resumo = {
      kpis: {
        produtos: kpis.data?.qtd_produtos,
        margem_media_pct: kpis.data?.margem_media_pct,
        cmv_medio_pct: kpis.data?.cmv_medio_pct,
        abaixo_meta: kpis.data?.produtos_abaixo_meta,
        incompletos: kpis.data?.produtos_incompletos,
        ponto_equilibrio: fmt(kpis.data?.ponto_equilibrio_principal),
        lucro_estimado: fmt(kpis.data?.lucro_estimado_principal),
      },
      indices: {
        faturamento: fmt(indices.data?.faturamento_medio_mensal),
        df_pct: pct(indices.data?.df_pct),
        dv_pct: pct(indices.data?.dv_pct),
        markup_base: indices.data?.markup_base,
        meta_lucro_pct: pct(indices.data?.meta_lucro_pct),
      },
      produtos_em_risco: (risco.data ?? []).map((p: any) => ({
        nome: p.nome, status: p.status,
        lucro_liquido_pct: p.lucro_liquido_pct,
        margem_pct: p.margem_contribuicao_pct,
      })),
      insumos_maior_variacao: variacoes.data ?? [],
      insumos_desatualizados: desatualizados.data ?? [],
    }

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${OPENROUTER_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Você é o analista de precificação do Precifica, SaaS para restaurantes. ' +
              'Responda SOMENTE com JSON válido: {"insights":[{"titulo":"...","texto":"...","tom":"verde|ambar|vermelho"}]}. ' +
              'Gere de 2 a 4 insights curtos, acionáveis e específicos (cite nomes e números reais dos dados). ' +
              'tom="vermelho" para risco/prejuízo, "ambar" para atenção/oportunidade, "verde" para ponto positivo. ' +
              'Português do Brasil, tom direto e prático. Se os dados estiverem vazios, sugira o primeiro passo de cadastro.',
          },
          { role: 'user', content: `Dados do restaurante:\n${JSON.stringify(resumo)}` },
        ],
      }),
    })

    if (!res.ok) throw new Error(`LLM respondeu ${res.status}: ${await res.text()}`)
    const data = await res.json()
    const texto = data?.choices?.[0]?.message?.content ?? ''
    const parsed = JSON.parse(texto.replace(/```json|```/g, '').trim())
    const insights = (parsed.insights ?? []).slice(0, 4).map((i: any) => ({
      titulo: String(i.titulo ?? '').slice(0, 80),
      texto: String(i.texto ?? '').slice(0, 400),
      tom: ['verde', 'ambar', 'vermelho'].includes(i.tom) ? i.tom : 'ambar',
    }))

    if (insights.length === 0) throw new Error('LLM não retornou insights')

    const gerado_em = new Date().toISOString()
    await admin
      .from('insights_cache')
      .upsert({ restaurante_id: restauranteId, insights, gerado_em })

    return json({ insights, gerado_em, cache: false })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Erro interno' }, 500)
  }
})
