import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, TrendingUp, TrendingDown, AlertTriangle, Package,
  UtensilsCrossed, CircleAlert, BadgePercent, BarChart3,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { moeda, numero, percentual, tempoRelativo } from '@/lib/formatadores'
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
  status: string | null; categoria_id: string | null
}

type InsumoRow = { id: string; nome: string; custo_unitario: number | null; preco_compra: number | null; qtd_por_embalagem: number | null; fator_correcao: number | null }
type Variacao = { insumo_id: string | null; nome: string | null; variacao_pct: number | null; custo_unitario: number | null; preco_atualizado_em: string | null }
type Desatualizado = { insumo_id: string | null; nome: string | null; dias_sem_atualizar: number | null }

export function DashboardPage() {
  const navigate = useNavigate()
  const { data: restaurante } = useRestaurante()

  const { data: kpis } = useQuery({
    queryKey: ['dashboard-kpis', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_dashboard_kpis').select('*').eq('restaurante_id', restaurante!.id).single()
      return data as Kpis
    },
  })

  const { data: indices } = useQuery({
    queryKey: ['restaurante-indices', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_restaurante_indices').select('*').eq('restaurante_id', restaurante!.id).single()
      return data as any
    },
  })

  const { data: produtos } = useQuery({
    queryKey: ['produtos-precificacao', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<ProdutoView[]> => {
      const { data } = await supabase.from('vw_produtos_precificacao' as never).select('*').eq('restaurante_id', restaurante!.id) as unknown as { data: ProdutoView[] }
      return data ?? []
    },
  })

  const { data: categorias } = useQuery({
    queryKey: ['categorias-produto', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('categorias').select('id, nome').eq('restaurante_id', restaurante!.id).eq('tipo', 'produto')
      return data ?? []
    },
  })

  const { data: insumos } = useQuery({
    queryKey: ['insumos-custo', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<InsumoRow[]> => {
      const { data } = await supabase.from('insumos').select('id, nome, custo_unitario, preco_compra, qtd_por_embalagem, fator_correcao').eq('restaurante_id', restaurante!.id).eq('ativo', true)
      return data ?? []
    },
  })

  const { data: variacoes } = useQuery({
    queryKey: ['insumos-variacao', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Variacao[]> => {
      const { data } = await supabase.from('vw_insumos_variacao').select('insumo_id, nome, variacao_pct, custo_unitario, preco_atualizado_em').eq('restaurante_id', restaurante!.id).order('variacao_pct', { ascending: false, nullsFirst: false }).limit(8)
      return data ?? []
    },
  })

  const { data: desatualizados } = useQuery({
    queryKey: ['insumos-desatualizados', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Desatualizado[]> => {
      const { data } = await supabase.from('vw_insumos_desatualizados').select('insumo_id, nome, dias_sem_atualizar').eq('restaurante_id', restaurante!.id).order('dias_sem_atualizar', { ascending: false }).limit(5)
      return data ?? []
    },
  })

  const comPreco = (produtos ?? []).filter((p) => (p.preco_praticado ?? 0) > 0)
  const risco = comPreco
    .filter((p) => p.status === 'abaixo_meta' || p.status === 'sem_preco')
    .sort((a, b) => (a.lucro_liquido_pct ?? -999) - (b.lucro_liquido_pct ?? -999))
    .slice(0, 6)
  const maioresMargens = comPreco
    .filter((p) => p.lucro_liquido_pct != null)
    .sort((a, b) => (b.lucro_liquido_pct ?? 0) - (a.lucro_liquido_pct ?? 0))
    .slice(0, 5)
  // sugestão de promoção: margem de contribuição alta → há espaço para desconto
  const promocoes = comPreco
    .filter((p) => (p.margem_contribuicao_pct ?? 0) >= 60 && p.status === 'ok')
    .sort((a, b) => (b.margem_contribuicao_pct ?? 0) - (a.margem_contribuicao_pct ?? 0))
    .slice(0, 5)

  // curva ABC de insumos por valor de compra (proxy de importância)
  const curva = curvaABC(
    (insumos ?? [])
      .map((i) => ({ ...i, valor: (i.preco_compra ?? 0) * (i.qtd_por_embalagem ?? 1) * (i.fator_correcao ?? 1) }))
      .filter((i) => i.valor > 0)
  ).slice(0, 8)

  // margem por categoria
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
  if ((kpis?.produtos_abaixo_meta ?? 0) > 0) alertas.push({ texto: `${kpis!.produtos_abaixo_meta} produto(s) abaixo da meta de lucro`, para: '/produtos', tom: 'vermelho' })
  if ((kpis?.produtos_incompletos ?? 0) > 0) alertas.push({ texto: `${kpis!.produtos_incompletos} produto(s) sem ficha ou preço`, para: '/produtos', tom: 'ambar' })
  if ((desatualizados?.length ?? 0) > 0) alertas.push({ texto: `${desatualizados!.length} insumo(s) com preço desatualizado`, para: '/insumos', tom: 'azul' })
  const variacaoAlta = (variacoes ?? []).filter((v) => (v.variacao_pct ?? 0) > 10)
  if (variacaoAlta.length > 0) alertas.push({ texto: `${variacaoAlta.length} insumo(s) com alta acima de 10%`, para: '/insumos', tom: 'vermelho' })

  const vazio = (produtos ?? []).length === 0

  return (
    <div className="space-y-6">
      <PageHeader titulo="Dashboard" descricao={restaurante?.nome ? `Visão geral de ${restaurante.nome}` : 'Visão geral do seu negócio'} icon={LayoutDashboard} />

      {alertas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {alertas.map((a, i) => (
            <button key={i} onClick={() => navigate(a.para)}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                a.tom === 'vermelho' ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                : a.tom === 'ambar' ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
              }`}>
              <CircleAlert className="h-3.5 w-3.5" /> {a.texto}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard titulo="Produtos" valor={numero(kpis?.qtd_produtos)} icon={UtensilsCrossed} onClick={() => navigate('/produtos')} />
        <KpiCard titulo="Margem média" valor={percentual(kpis?.margem_media_pct)} icon={TrendingUp} destaque="verde" onClick={() => navigate('/produtos')} />
        <KpiCard titulo="CMV médio" valor={percentual(kpis?.cmv_medio_pct)} icon={TrendingDown} destaque="ambar" onClick={() => navigate('/produtos')} />
        <KpiCard titulo="Abaixo da meta" valor={numero(kpis?.produtos_abaixo_meta)} icon={AlertTriangle} destaque={(kpis?.produtos_abaixo_meta ?? 0) > 0 ? 'vermelho' : 'verde'} onClick={() => navigate('/produtos')} />
        <KpiCard titulo="Incompletos" valor={numero(kpis?.produtos_incompletos)} icon={Package} destaque={(kpis?.produtos_incompletos ?? 0) > 0 ? 'ambar' : 'verde'} onClick={() => navigate('/produtos')} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="cursor-pointer" onClick={() => navigate('/despesas')}>
          <CardContent className="pt-6">
            <p className="text-xs font-medium text-slate-500">Faturamento médio</p>
            <p className="mt-1 text-2xl font-bold text-verde-950">{moeda(indices?.faturamento_medio_mensal)}</p>
            <p className="mt-1 text-xs text-slate-500">mês</p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer" onClick={() => navigate('/despesas')}>
          <CardContent className="pt-6">
            <p className="text-xs font-medium text-slate-500">DF% (despesas fixas)</p>
            <p className="mt-1 text-2xl font-bold text-verde-950">{percentual(indices?.df_pct)}</p>
            <p className="mt-1 text-xs text-slate-500">sobre faturamento</p>
          </CardContent>
        </Card>
        <Card className="cursor-pointer" onClick={() => navigate('/despesas')}>
          <CardContent className="pt-6">
            <p className="text-xs font-medium text-slate-500">Markup base</p>
            <p className="mt-1 text-2xl font-bold text-ambar-600">{indices?.markup_base ? `${indices.markup_base.toFixed(2)}×` : '—'}</p>
            <p className="mt-1 text-xs text-slate-500">meta: {percentual(indices?.meta_lucro_pct)}</p>
          </CardContent>
        </Card>
      </div>

      {vazio ? (
        <Card>
          <CardContent className="py-12 text-center">
            <UtensilsCrossed className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-medium text-verde-950">Comece cadastrando seus dados</p>
            <p className="mt-1 text-sm text-slate-500">Cadastre insumos ou importe uma nota fiscal, depois monte produtos.</p>
            <div className="mt-4 flex justify-center gap-2">
              <button className="rounded-lg bg-verde-800 px-4 py-2 text-sm font-medium text-white hover:bg-verde-700" onClick={() => navigate('/insumos')}>Cadastrar insumos</button>
              <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" onClick={() => navigate('/importacoes')}>Importar nota</button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Produtos em risco</CardTitle></CardHeader>
            <CardContent>
              {risco.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {risco.map((p) => (
                    <button key={p.produto_id} className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                      <div>
                        <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                        <p className="text-xs text-slate-500">{p.preco_praticado ? `Praticado ${moeda(p.preco_praticado)} · ` : ''}Custo {moeda(p.custo_porcao)}</p>
                      </div>
                      <Badge tom={p.status === 'abaixo_meta' ? 'vermelho' : 'ambar'}>{p.status === 'abaixo_meta' ? 'Abaixo da meta' : 'Sem preço'}</Badge>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Nenhum produto em risco.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Maiores margens</CardTitle></CardHeader>
            <CardContent>
              {maioresMargens.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {maioresMargens.map((p) => (
                    <button key={p.produto_id} className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                      <div>
                        <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                        <p className="text-xs text-slate-500">{p.preco_praticado ? moeda(p.preco_praticado) : '—'}</p>
                      </div>
                      <span className="text-sm font-semibold text-verde-700">{percentual(p.lucro_liquido_pct)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Cadastre produtos para ver margens.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><BadgePercent className="h-4 w-4 text-ambar-600" /> Sugeridos para promoção</CardTitle></CardHeader>
            <CardContent>
              {promocoes.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {promocoes.map((p) => (
                    <button key={p.produto_id} className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                      <div>
                        <p className="text-sm font-medium text-verde-950">{p.nome}</p>
                        <p className="text-xs text-slate-500">Margem contrib. {percentual(p.margem_contribuicao_pct)}</p>
                      </div>
                      <Badge tom="ambar">{p.preco_praticado ? moeda(p.preco_praticado) : '—'}</Badge>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Nenhum produto com margem suficiente para promoção.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Margem por categoria</CardTitle></CardHeader>
            <CardContent>
              {margemCategoria.length > 0 ? (
                <div className="space-y-3">
                  {margemCategoria.map((c) => (
                    <div key={c.nome} className="flex items-center justify-between">
                      <span className="text-sm text-slate-600">{c.nome}</span>
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-verde-600 rounded-full" style={{ width: `${Math.min(100, Math.max(0, c.margem))}%` }} />
                        </div>
                        <span className="w-14 text-right text-sm font-semibold">{percentual(c.margem)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Sem dados de margem por categoria.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base"><BarChart3 className="h-4 w-4 text-verde-700" /> Curva ABC de insumos</CardTitle>
              <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver insumos</button>
            </CardHeader>
            <CardContent>
              {curva.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {curva.map((i) => (
                    <div key={i.id} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-2">
                        <Badge tom={i.classe === 'A' ? 'verde' : i.classe === 'B' ? 'ambar' : 'padrao'}>{i.classe}</Badge>
                        <p className="text-sm font-medium">{i.nome}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">{moeda(i.valor)}</p>
                        <p className="text-xs text-slate-500">até {i.pctAcumulado.toFixed(0)}%</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Cadastre insumos para ver a curva ABC.</p>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Variação de insumos</CardTitle>
                <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver todos</button>
              </CardHeader>
              <CardContent>
                {variacoes && variacoes.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {variacoes.map((v) => (
                      <div key={v.insumo_id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="text-sm font-medium">{v.nome}</p>
                          <p className="text-xs text-slate-500">{tempoRelativo(v.preco_atualizado_em)}</p>
                        </div>
                        <span className={`text-sm font-semibold ${(v.variacao_pct ?? 0) > 0 ? 'text-red-600' : (v.variacao_pct ?? 0) < 0 ? 'text-verde-700' : 'text-slate-500'}`}>
                          {(v.variacao_pct ?? 0) > 0 ? '+' : ''}{(v.variacao_pct ?? 0).toFixed(1).replace('.', ',')}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">Sem variações registradas.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Insumos desatualizados</CardTitle>
                <button className="text-xs font-medium text-verde-800 hover:underline" onClick={() => navigate('/insumos')}>Ver todos</button>
              </CardHeader>
              <CardContent>
                {desatualizados && desatualizados.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {desatualizados.map((d) => (
                      <div key={d.insumo_id} className="flex items-center justify-between py-2.5">
                        <div className="flex items-center gap-2">
                          <Package className="h-4 w-4 text-slate-400" />
                          <p className="text-sm font-medium">{d.nome}</p>
                        </div>
                        <Badge tom={d.dias_sem_atualizar && d.dias_sem_atualizar > 30 ? 'vermelho' : 'ambar'}>
                          {d.dias_sem_atualizar} dias
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">Todos os preços atualizados.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

function KpiCard({ titulo, valor, icon: Icon, destaque, onClick }: { titulo: string; valor: string; icon: any; destaque?: 'verde' | 'ambar' | 'vermelho'; onClick?: () => void }) {
  const cor = destaque === 'verde' ? 'text-verde-700' : destaque === 'ambar' ? 'text-ambar-600' : destaque === 'vermelho' ? 'text-red-600' : 'text-verde-950'
  return (
    <Card className="cursor-pointer" onClick={onClick}>
      <CardContent className="pt-5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500">{titulo}</p>
          <Icon className="h-4 w-4 text-slate-400" />
        </div>
        <p className={`mt-2 text-2xl font-bold ${cor}`}>{valor ?? '—'}</p>
      </CardContent>
    </Card>
  )
}
