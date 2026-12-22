import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  TrendingUp, TrendingDown, AlertTriangle, Package,
  UtensilsCrossed, CircleAlert, BadgePercent, BarChart3, Activity,
  Sparkles, RefreshCw, FileUp, FileText, Receipt, PackagePlus,
  CheckCircle2, XCircle, Store,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { useAuth } from '@/lib/auth'
import { GlassCard, GlassPanel, KpiCard, DeltaArrow, AnimatedButton } from '@/components/glass'
import { EVENTO_ABRIR_ASSISTENTE } from '@/components/ai/AiChatPanel'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { moeda, percentual, tempoRelativo, statusProdutoLabel } from '@/lib/formatadores'
import { curvaABC } from '@/lib/calculos'

type Kpis = {
  restaurante_id: string | null
  qtd_produtos: number | null
  margem_media_pct: number | null
  cmv_medio_pct: number | null
  produtos_abaixo_meta: number | null
  produtos_incompletos: number | null
  ponto_equilibrio_principal: number | null
  lucro_estimado_principal: number | null
}

type ProdutoView = {
  produto_id: string | null; nome: string | null
  custo_porcao: number | null; preco_praticado: number | null
  lucro_liquido_pct: number | null; margem_contribuicao_pct: number | null
  desconto_max_seguro_pct: number | null; desconto_min_pct: number | null
  status: string | null; categoria_id: string | null
}

type InsumoRow = { id: string; nome: string; custo_unitario: number | null; preco_compra: number | null; qtd_por_embalagem: number | null; fator_correcao: number | null }
type Variacao = { insumo_id: string | null; nome: string | null; variacao_pct: number | null; custo_unitario: number | null; preco_atualizado_em: string | null }
type Desatualizado = { insumo_id: string | null; nome: string | null; dias_sem_atualizar: number | null }
type Atividade = { id: string; tipo: string; titulo: string; detalhes: Record<string, unknown> | null; criado_em: string }
type Insight = { titulo: string; texto: string; tom: 'verde' | 'ambar' | 'vermelho' }

const iconesAtividade: Record<string, typeof Activity> = {
  insumo_criado: PackagePlus,
  insumo_preco: Package,
  importacao_iniciada: FileUp,
  importacao_revisao: FileText,
  importacao_confirmada: CheckCircle2,
  importacao_erro: XCircle,
  produto_criado: UtensilsCrossed,
  despesa_criada: Receipt,
}

function saudacao() {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const container = { animate: { transition: { staggerChildren: 0.05 } } }
const item = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 300, damping: 28 } },
}

export function DashboardPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const { session } = useAuth()
  const [gerandoInsights, setGerandoInsights] = useState(false)
  const rid = restaurante?.id

  const { data: kpis } = useQuery({
    queryKey: ['dashboard-kpis', rid],
    enabled: Boolean(rid),
    queryFn: async () => {
      const { data } = await supabase.from('vw_dashboard_kpis').select('*').eq('restaurante_id', rid!).single()
      return data as Kpis
    },
  })

  const { data: cenarioPrincipal } = useQuery({
    queryKey: ['cenario-resumo-principal', rid],
    enabled: Boolean(rid),
    queryFn: async () => {
      const { data } = await supabase
        .from('vw_cenarios_resumo' as never)
        .select('nome, receita, margem_contribuicao, despesas_fixas, ponto_equilibrio, mc_ponderada, margem_seguranca_pct, receita_meta_lucro, receita_meta_min, lucro_estimado')
        .eq('restaurante_id', rid!)
        .eq('principal', true)
        .maybeSingle() as unknown as { data: any }
      return data
    },
  })

  const { data: indices } = useQuery({
    queryKey: ['restaurante-indices', rid],
    enabled: Boolean(rid),
    queryFn: async () => {
      const { data } = await supabase.from('vw_restaurante_indices').select('*').eq('restaurante_id', rid!).single()
      return data as any
    },
  })

  const { data: produtos } = useQuery({
    queryKey: ['produtos-precificacao', rid],
    enabled: Boolean(rid),
    queryFn: async (): Promise<ProdutoView[]> => {
      const { data } = await supabase.from('vw_produtos_precificacao' as never).select('*').eq('restaurante_id', rid!) as unknown as { data: ProdutoView[] }
      return data ?? []
    },
  })

  const { data: categorias } = useQuery({
    queryKey: ['categorias-produto', rid],
    enabled: Boolean(rid),
    queryFn: async () => {
      const { data } = await supabase.from('categorias').select('id, nome').eq('restaurante_id', rid!).eq('tipo', 'produto')
      return data ?? []
    },
  })

  const { data: insumos } = useQuery({
    queryKey: ['insumos-custo', rid],
    enabled: Boolean(rid),
    queryFn: async (): Promise<InsumoRow[]> => {
      const { data } = await supabase.from('insumos').select('id, nome, custo_unitario, preco_compra, qtd_por_embalagem, fator_correcao').eq('restaurante_id', rid!).eq('ativo', true)
      return data ?? []
    },
  })

  const { data: variacoes } = useQuery({
    queryKey: ['insumos-variacao', rid],
    enabled: Boolean(rid),
    queryFn: async (): Promise<Variacao[]> => {
      const { data } = await supabase.from('vw_insumos_variacao').select('insumo_id, nome, variacao_pct, custo_unitario, preco_atualizado_em').eq('restaurante_id', rid!).order('variacao_pct', { ascending: false, nullsFirst: false }).limit(8)
      return data ?? []
    },
  })

  const { data: desatualizados } = useQuery({
    queryKey: ['insumos-desatualizados', rid],
    enabled: Boolean(rid),
    queryFn: async (): Promise<Desatualizado[]> => {
      const { data } = await supabase.from('vw_insumos_desatualizados').select('insumo_id, nome, dias_sem_atualizar').eq('restaurante_id', rid!).order('dias_sem_atualizar', { ascending: false }).limit(5)
      return data ?? []
    },
  })

  const { data: atividade } = useQuery({
    queryKey: ['atividade', rid],
    enabled: Boolean(rid),
    queryFn: async (): Promise<Atividade[]> => {
      const { data } = await supabase.from('atividade').select('id, tipo, titulo, detalhes, criado_em').eq('restaurante_id', rid!).order('criado_em', { ascending: false }).limit(12)
      return (data ?? []) as Atividade[]
    },
  })

  const { data: insightsCache } = useQuery({
    queryKey: ['insights-cache', rid],
    enabled: Boolean(rid),
    queryFn: async () => {
      const { data } = await supabase.from('insights_cache').select('insights, gerado_em').eq('restaurante_id', rid!).maybeSingle()
      return data as { insights: Insight[]; gerado_em: string } | null
    },
  })

  // feed em tempo real
  useEffect(() => {
    if (!rid) return
    const canal = supabase
      .channel(`atividade-${rid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'precifica', table: 'atividade', filter: `restaurante_id=eq.${rid}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['atividade', rid] })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [rid, queryClient])

  const gerarInsights = async () => {
    setGerandoInsights(true)
    try {
      const { data, error } = await supabase.functions.invoke('insights-dashboard', { body: { regenerar: true } })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      queryClient.invalidateQueries({ queryKey: ['insights-cache', rid] })
      toast.success('Análise atualizada')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao gerar análise')
    } finally {
      setGerandoInsights(false)
    }
  }

  const comPreco = (produtos ?? []).filter((p) => (p.preco_praticado ?? 0) > 0)
  const risco = comPreco
    .filter((p) => p.status === 'abaixo_meta' || p.status === 'abaixo_minimo' || p.status === 'sem_preco' || p.status === 'dados_incompletos')
    .sort((a, b) => (a.lucro_liquido_pct ?? -999) - (b.lucro_liquido_pct ?? -999))
    .slice(0, 6)
  const maioresMargens = comPreco
    .filter((p) => p.lucro_liquido_pct != null)
    .sort((a, b) => (b.lucro_liquido_pct ?? 0) - (a.lucro_liquido_pct ?? 0))
    .slice(0, 5)
  const promocoes = comPreco
    .filter((p) => p.status === 'ok' && (p.desconto_max_seguro_pct ?? 0) > 0)
    .sort((a, b) => (b.desconto_max_seguro_pct ?? 0) - (a.desconto_max_seguro_pct ?? 0))
    .slice(0, 5)

  const curva = curvaABC(
    (insumos ?? [])
      .map((i) => ({ ...i, valor: (i.preco_compra ?? 0) * (i.qtd_por_embalagem ?? 1) * (i.fator_correcao ?? 1) }))
      .filter((i) => i.valor > 0)
  ).slice(0, 8)

  const margemCategoria = (() => {
    const map = new Map<string, { soma: number; n: number }>()
    for (const p of comPreco) {
      if (p.lucro_liquido_pct == null) continue
      const nome = categorias?.find((c) => c.id === p.categoria_id)?.nome ?? 'Sem categoria'
      const cur = map.get(nome) ?? { soma: 0, n: 0 }
      cur.soma += p.lucro_liquido_pct; cur.n += 1
      map.set(nome, cur)
    }
    return [...map.entries()]
      .map(([nome, v]) => ({ nome, margem: v.soma / v.n }))
      .sort((a, b) => b.margem - a.margem)
      .slice(0, 6)
  })()

  const alertas: { texto: string; para: string; tom: 'vermelho' | 'ambar' | 'azul' }[] = []
  if ((kpis?.produtos_abaixo_meta ?? 0) > 0) alertas.push({ texto: `${kpis!.produtos_abaixo_meta} produto(s) abaixo da meta`, para: '/produtos', tom: 'vermelho' })
  if ((kpis?.produtos_incompletos ?? 0) > 0) alertas.push({ texto: `${kpis!.produtos_incompletos} produto(s) sem ficha ou preço`, para: '/produtos', tom: 'ambar' })
  if ((desatualizados?.length ?? 0) > 0) alertas.push({ texto: `${desatualizados!.length} insumo(s) com preço desatualizado`, para: '/insumos', tom: 'azul' })
  const variacaoAlta = (variacoes ?? []).filter((v) => (v.variacao_pct ?? 0) > 10)
  if (variacaoAlta.length > 0) alertas.push({ texto: `${variacaoAlta.length} insumo(s) com alta acima de 10%`, para: '/insumos', tom: 'vermelho' })

  const vazio = (produtos ?? []).length === 0
  const nomeUsuario = session?.user?.user_metadata?.nome ?? restaurante?.nome ?? ''
  const insights = insightsCache?.insights ?? []
  const semInsights = !insightsCache

  return (
    <motion.div variants={container} initial="initial" animate="animate" className="space-y-6">
      {/* saudação */}
      <motion.div variants={item} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-verde-950 md:text-3xl">
            {saudacao()}{nomeUsuario ? `, ${nomeUsuario}` : ''}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {restaurante?.nome ? `Visão geral de ${restaurante.nome} · ` : ''}
            {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <div className="flex gap-2">
          <AnimatedButton
            variante="contorno"
            tamanho="sm"
            onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_ASSISTENTE))}
          >
            <Sparkles className="h-3.5 w-3.5" /> Perguntar à IA
          </AnimatedButton>
          <AnimatedButton variante="contorno" tamanho="sm" onClick={() => navigate('/importacoes?tipo=nota_fiscal')}>
            <FileUp className="h-3.5 w-3.5" /> Importar nota
          </AnimatedButton>
          <AnimatedButton tamanho="sm" onClick={() => navigate('/produtos?novo=1')}>
            <UtensilsCrossed className="h-3.5 w-3.5" /> Novo produto
          </AnimatedButton>
        </div>
      </motion.div>

      {/* alertas acionáveis */}
      {alertas.length > 0 && (
        <motion.div variants={item} className="flex flex-wrap gap-2">
          {alertas.map((a, i) => (
            <button key={i} onClick={() => navigate(a.para)}
              className={`glass-subtle inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all hover:scale-[1.03] ${
                a.tom === 'vermelho' ? 'text-red-700'
                : a.tom === 'ambar' ? 'text-amber-800'
                : 'text-sky-700'
              }`}>
              <CircleAlert className="h-3.5 w-3.5" /> {a.texto}
            </button>
          ))}
        </motion.div>
      )}

      {/* KPIs */}
      <motion.div variants={item} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard rotulo="Produtos" valor={kpis?.qtd_produtos} icone={UtensilsCrossed} className="cursor-pointer" onClick={() => navigate('/produtos')} />
        <KpiCard rotulo="Margem média" valor={kpis?.margem_media_pct} formatar={(v) => `${v.toFixed(1).replace('.', ',')}%`} icone={TrendingUp} className="cursor-pointer" onClick={() => navigate('/produtos')} />
        <KpiCard rotulo="CMV médio" valor={kpis?.cmv_medio_pct} formatar={(v) => `${v.toFixed(1).replace('.', ',')}%`} icone={TrendingDown} sparkCor="#d97706" className="cursor-pointer" onClick={() => navigate('/produtos')} />
        <KpiCard rotulo="Abaixo da meta" valor={kpis?.produtos_abaixo_meta} icone={AlertTriangle} sparkCor="#dc2626" className="cursor-pointer" onClick={() => navigate('/produtos')} />
        <KpiCard rotulo="Incompletos" valor={kpis?.produtos_incompletos} icone={Package} className="cursor-pointer" onClick={() => navigate('/produtos')} />
      </motion.div>

      {/* financeiro + IA */}
      <motion.div variants={item} className="grid gap-4 lg:grid-cols-3">
        <GlassCard className="grid grid-cols-[1.7fr_1fr_1fr] gap-3">
          <button onClick={() => navigate('/despesas')} className="min-w-0 rounded-2xl p-3 text-left transition-colors hover:bg-white/50">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Faturamento</p>
            <p className="mt-1 whitespace-nowrap text-lg font-bold text-verde-950 tnum">{moeda(indices?.faturamento_medio_mensal)}</p>
            <p className="text-[11px] text-slate-500">médio/mês</p>
          </button>
          <button onClick={() => navigate('/despesas')} className="min-w-0 rounded-2xl p-3 text-left transition-colors hover:bg-white/50">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">DF%</p>
            <p className="mt-1 whitespace-nowrap text-xl font-bold text-verde-950 tnum">{percentual(indices?.df_pct)}</p>
            <p className="text-[11px] text-slate-500">despesas fixas</p>
          </button>
          <button onClick={() => navigate('/despesas')} className="min-w-0 rounded-2xl p-3 text-left transition-colors hover:bg-white/50">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Markup base</p>
            <p className="mt-1 whitespace-nowrap text-xl font-bold text-ambar-600 tnum">{indices?.markup_base ? `${Number(indices.markup_base).toFixed(2)}×` : '—'}</p>
            <p className="text-[11px] text-slate-500">meta {percentual(indices?.meta_lucro_pct)}</p>
          </button>
          {cenarioPrincipal && (
            <button onClick={() => navigate('/projecao')} className="col-span-3 rounded-2xl border-t border-slate-200/50 px-3 pt-2 text-left transition-colors hover:bg-white/50">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Ponto de equilíbrio — cenário "{cenarioPrincipal.nome}"
              </p>
              <p className="mt-0.5 text-sm font-semibold text-verde-950 tnum">
                {cenarioPrincipal.ponto_equilibrio != null ? moeda(cenarioPrincipal.ponto_equilibrio) : 'inviável'}
                <span className="ml-2 text-[11px] font-normal text-slate-500">
                  margem de segurança {cenarioPrincipal.margem_seguranca_pct != null ? percentual(cenarioPrincipal.margem_seguranca_pct) : '—'}
                  {' · '}p/ meta 20%: {cenarioPrincipal.receita_meta_lucro != null ? moeda(cenarioPrincipal.receita_meta_lucro) : 'inviável c/ este mix'}
                </span>
              </p>
              <p className="text-[10px] text-slate-400">
                fixas {moeda(cenarioPrincipal.despesas_fixas)} ÷ MC ponderada {cenarioPrincipal.mc_ponderada != null ? percentual(cenarioPrincipal.mc_ponderada * 100) : '—'} · receita {moeda(cenarioPrincipal.receita)} — estimativa do mix, não contábil
              </p>
            </button>
          )}
        </GlassCard>

        <GlassPanel variante="dark" className="lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-ambar-500/20 p-1.5 ring-1 ring-ambar-400/30">
                <Sparkles className="h-4 w-4 text-ambar-400" />
              </div>
              <h3 className="text-sm font-semibold text-white">Insights da IA</h3>
            </div>
            <button
              onClick={gerarInsights}
              disabled={gerandoInsights}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-verde-100/80 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${gerandoInsights ? 'animate-spin' : ''}`} />
              {semInsights ? 'Gerar análise' : 'Atualizar'}
            </button>
          </div>
          <div className="mt-3 space-y-2.5">
            {insights.length > 0 ? (
              insights.map((ins, i) => (
                <div key={i} className="flex gap-2.5 rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/5">
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                      ins.tom === 'vermelho' ? 'bg-red-400' : ins.tom === 'verde' ? 'bg-verde-600' : 'bg-ambar-400'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">{ins.titulo}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-verde-100/60">{ins.texto}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-3 text-xs text-verde-100/50">
                {gerandoInsights ? 'Analisando seus dados…' : 'Toque em "Gerar análise" para receber recomendações sobre margens, custos e preços.'}
              </p>
            )}
            {insightsCache && (
              <p className="text-[10px] text-verde-100/30">Gerado {tempoRelativo(insightsCache.gerado_em)}</p>
            )}
          </div>
        </GlassPanel>
      </motion.div>

      {vazio ? (
        <motion.div variants={item}>
          <GlassCard padding="lg" className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-verde-100/70 float-y">
              <Store className="h-8 w-8 text-verde-700" />
            </div>
            <p className="mt-4 text-lg font-semibold text-verde-950">Comece cadastrando seus dados</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
              Cadastre insumos ou importe uma nota fiscal, depois monte produtos para ver margens e preços sugeridos.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <AnimatedButton onClick={() => navigate('/insumos')}>
                <PackagePlus className="h-4 w-4" /> Cadastrar insumos
              </AnimatedButton>
              <AnimatedButton variante="secundario" glow onClick={() => navigate('/importacoes')}>
                <FileUp className="h-4 w-4" /> Importar nota
              </AnimatedButton>
            </div>
          </GlassCard>
        </motion.div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          {/* coluna principal */}
          <div className="grid gap-4 xl:col-span-2">
            <motion.div variants={item}>
              <GlassCard>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-verde-950">Produtos em risco</h3>
                  <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/produtos')}>Ver produtos</button>
                </div>
                {risco.length > 0 ? (
                  <div className="divide-y divide-slate-200/50">
                    {risco.map((p) => (
                      <button key={p.produto_id} className="-mx-2 flex w-full items-center justify-between rounded-xl px-2 py-3 text-left transition-colors hover:bg-white/60" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                        <div>
                          <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                          <p className="text-xs text-slate-500">{p.preco_praticado ? `Praticado ${moeda(p.preco_praticado)} · ` : ''}Custo {moeda(p.custo_porcao)}</p>
                        </div>
                        <Badge tom={p.status === 'abaixo_minimo' ? 'vermelho' : 'ambar'}>{statusProdutoLabel(p.status).label}</Badge>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">Nenhum produto em risco.</p>
                )}
              </GlassCard>
            </motion.div>

            <div className="grid gap-4 md:grid-cols-2">
              <motion.div variants={item}>
                <GlassCard className="h-full">
                  <h3 className="mb-2 text-sm font-semibold text-verde-950">Maiores margens</h3>
                  {maioresMargens.length > 0 ? (
                    <div className="divide-y divide-slate-200/50">
                      {maioresMargens.map((p) => (
                        <button key={p.produto_id} className="-mx-2 flex w-full items-center justify-between rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-white/60" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                          <div>
                            <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                            <p className="text-xs text-slate-500">{p.preco_praticado ? moeda(p.preco_praticado) : '—'}</p>
                          </div>
                          <span className="text-sm font-semibold text-verde-700 tnum">{percentual(p.lucro_liquido_pct)}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-slate-500">Cadastre produtos para ver margens.</p>
                  )}
                </GlassCard>
              </motion.div>

              <motion.div variants={item}>
                <GlassCard className="h-full">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-verde-950">
                    <BadgePercent className="h-4 w-4 text-ambar-600" /> Sugeridos para promoção
                  </h3>
                  {promocoes.length > 0 ? (
                    <div className="divide-y divide-slate-200/50">
                      {promocoes.map((p) => (
                        <button key={p.produto_id} className="-mx-2 flex w-full items-center justify-between rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-white/60" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                          <div>
                            <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                            <p className="text-xs text-slate-500">Desconto c/ meta {percentual(p.desconto_max_seguro_pct)} · c/ mínimo {percentual(p.desconto_min_pct)}</p>
                          </div>
                          <Badge tom="ambar">{p.preco_praticado ? moeda(p.preco_praticado) : '—'}</Badge>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-slate-500">Nenhum produto saudável com espaço de desconto preservando a meta.</p>
                  )}
                </GlassCard>
              </motion.div>
            </div>

            <motion.div variants={item}>
              <GlassCard>
                <h3 className="mb-3 text-sm font-semibold text-verde-950">Margem por categoria</h3>
                {margemCategoria.length > 0 ? (
                  <div className="space-y-3">
                    {margemCategoria.map((c) => (
                      <div key={c.nome} className="flex items-center justify-between gap-3">
                        <span className="w-32 truncate text-sm text-slate-600">{c.nome}</span>
                        <div className="flex flex-1 items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/60">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, Math.max(0, c.margem))}%` }}
                              transition={{ type: 'spring', stiffness: 120, damping: 22 }}
                              className="h-full rounded-full bg-gradient-to-r from-verde-700 to-verde-600"
                            />
                          </div>
                          <span className="w-14 text-right text-sm font-semibold tnum">{percentual(c.margem)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">Sem dados de margem por categoria.</p>
                )}
              </GlassCard>
            </motion.div>

            <div className="grid gap-4 md:grid-cols-2">
              <motion.div variants={item}>
                <GlassCard className="h-full">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-verde-950">
                      <BarChart3 className="h-4 w-4 text-verde-700" /> Curva ABC de insumos
                    </h3>
                    <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver insumos</button>
                  </div>
                  {curva.length > 0 ? (
                    <div className="divide-y divide-slate-200/50">
                      {curva.map((i) => (
                        <div key={i.id} className="flex items-center justify-between py-2.5">
                          <div className="flex items-center gap-2">
                            <Badge tom={i.classe === 'A' ? 'verde' : i.classe === 'B' ? 'ambar' : 'padrao'}>{i.classe}</Badge>
                            <p className="text-sm font-medium">{i.nome}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-semibold tnum">{moeda(i.valor)}</p>
                            <p className="text-xs text-slate-500">até {i.pctAcumulado.toFixed(0)}%</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-slate-500">Cadastre insumos para ver a curva ABC.</p>
                  )}
                </GlassCard>
              </motion.div>

              <motion.div variants={item}>
                <GlassCard className="h-full">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-verde-950">Variação de insumos</h3>
                    <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver todos</button>
                  </div>
                  {variacoes && variacoes.length > 0 ? (
                    <div className="divide-y divide-slate-200/50">
                      {variacoes.map((v) => (
                        <div key={v.insumo_id} className="flex items-center justify-between py-2.5">
                          <div>
                            <p className="text-sm font-medium">{v.nome}</p>
                            <p className="text-xs text-slate-500">{tempoRelativo(v.preco_atualizado_em)}</p>
                          </div>
                          <DeltaArrow delta={v.variacao_pct} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-slate-500">Sem variações registradas.</p>
                  )}
                </GlassCard>
              </motion.div>
            </div>
          </div>

          {/* live feed + desatualizados */}
          <div className="space-y-4">
            <motion.div variants={item}>
              <GlassCard className="max-h-[560px] overflow-hidden">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-verde-950">
                  <Activity className="h-4 w-4 text-verde-700" /> Atividade recente
                </h3>
                <div className="-mx-5 h-full max-h-[500px] overflow-y-auto px-5">
                  {atividade && atividade.length > 0 ? (
                    <ol className="relative ml-2 space-y-4 border-l border-slate-200/70 py-2 pl-5">
                      {atividade.map((a) => {
                        const Icone = iconesAtividade[a.tipo] ?? Activity
                        return (
                          <li key={a.id} className="relative">
                            <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full bg-verde-100 ring-4 ring-white/70">
                              <Icone className="h-3 w-3 text-verde-700" />
                            </span>
                            <p className="text-[13px] font-medium leading-snug text-slate-700">{a.titulo}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">{tempoRelativo(a.criado_em)}</p>
                          </li>
                        )
                      })}
                    </ol>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-500">
                      A atividade do restaurante aparece aqui — cadastros, preços e importações.
                    </p>
                  )}
                </div>
              </GlassCard>
            </motion.div>

            {desatualizados && desatualizados.length > 0 && (
              <motion.div variants={item}>
                <GlassCard>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-verde-950">Insumos desatualizados</h3>
                    <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver todos</button>
                  </div>
                  <div className="divide-y divide-slate-200/50">
                    {desatualizados.map((d) => (
                      <div key={d.insumo_id} className="flex items-center justify-between py-2.5">
                        <div className="flex items-center gap-2">
                          <Package className="h-4 w-4 text-slate-400" />
                          <p className="text-sm font-medium">{d.nome}</p>
                        </div>
                        <Badge tom={d.dias_sem_atualizar && d.dias_sem_atualizar > 30 ? 'vermelho' : 'ambar'}>
                          {d.dias_sem_atualizar}d
                        </Badge>
                      </div>
                    ))}
                  </div>
                </GlassCard>
              </motion.div>
            )}
          </div>
        </div>
      )}
    </motion.div>
  )
}
