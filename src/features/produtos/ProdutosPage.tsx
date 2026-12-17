import { useEffect, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { UtensilsCrossed, Plus, Trash2, ArrowLeft, Upload, Check, GripVertical } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Reorder } from 'motion/react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard, SegmentedTabs, AnimatedButton } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { SelectCategoria, useCategorias } from '@/components/SelectCategoria'
import { InsumoFormDialog } from '@/features/insumos/InsumoFormDialog'
import { moeda, numero, percentual, parseMoedaBR, erroAmigavel } from '@/lib/formatadores'
import {
  custoPorcao, precoSugerido, markup, cmvPct, margemContribuicaoPct, lucroLiquidoPct,
  descontoMaxSeguro, precoSugeridoCanal, statusProduto,
} from '@/lib/calculos'

const STATUS_LABEL: Record<string, { label: string; cor: string }> = {
  ok: { label: 'Saudável', cor: 'bg-verde-100 text-verde-800' },
  abaixo_meta: { label: 'Abaixo da meta', cor: 'bg-red-100 text-red-700' },
  sem_ficha: { label: 'Sem ficha', cor: 'bg-slate-100 text-slate-600' },
  sem_preco: { label: 'Sem preço', cor: 'bg-ambar-100 text-ambar-700' },
}
function statusLabel(s: string | null) {
  return STATUS_LABEL[s ?? 'sem_ficha'] ?? STATUS_LABEL.sem_ficha
}
import type { Database } from '@/lib/database.types'

type ProdutoView = {
  produto_id: string | null; nome: string | null; categoria_id: string | null; ativo: boolean | null
  rendimento_porcoes: number | null; preco_praticado: number | null
  custo_porcao: number | null; custo_total: number | null; qtd_itens: number | null
  preco_sugerido: number | null; markup: number | null; cmv_pct: number | null
  margem_contribuicao: number | null; margem_contribuicao_pct: number | null
  lucro_liquido_pct: number | null; desconto_max_seguro_pct: number | null; status: string | null
}

type Produto = Database['precifica']['Tables']['produtos']['Row']
type Canal = Database['precifica']['Tables']['canais_venda']['Row']

export function ProdutosPage() {
  const { id } = useParams()
  if (id) return <ProdutoDetalhe id={id} />
  return <ProdutosLista />
}

function ProdutosLista() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(params.get('novo') === '1')
  const [filtro, setFiltro] = useState('todos')
  const [form, setForm] = useState({ nome: '', categoria_id: '', descricao: '', rendimento_porcoes: '1', preco_praticado: '' })

  useEffect(() => {
    if (params.get('novo') === '1') {
      params.delete('novo')
      setParams(params, { replace: true })
    }
  }, [params, setParams])

  const { data: produtos, isLoading } = useQuery({
    queryKey: ['produtos-precificacao', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<ProdutoView[]> => {
      const { data, error } = await supabase
        .from('vw_produtos_precificacao' as never)
        .select('*')
        .eq('restaurante_id', restaurante!.id)
        .order('nome') as unknown as { data: ProdutoView[]; error: any }
      if (error) throw error
      return data ?? []
    },
  })

  const { data: categorias } = useCategorias('produto')

  const criar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from('produtos').insert({
        restaurante_id: restaurante!.id,
        nome: form.nome.trim(),
        categoria_id: form.categoria_id || null,
        descricao: form.descricao || null,
        rendimento_porcoes: parseMoedaBR(form.rendimento_porcoes) || 1,
        preco_praticado: form.preco_praticado ? parseMoedaBR(form.preco_praticado) : null,
      }).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (novoId) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success('Produto criado')
      setDialogOpen(false)
      setForm({ nome: '', categoria_id: '', descricao: '', rendimento_porcoes: '1', preco_praticado: '' })
      navigate(`/produtos/${novoId}`)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const filtrados = useMemo(() => {
    const lista = produtos ?? []
    if (filtro === 'risco') return lista.filter((p) => p.status === 'abaixo_meta' || p.status === 'sem_preco')
    if (filtro === 'sem_ficha') return lista.filter((p) => p.status === 'sem_ficha')
    return lista
  }, [produtos, filtro])

  const grupos = useMemo(() => {
    const map = new Map<string, { nome: string; itens: ProdutoView[] }>()
    for (const p of filtrados) {
      const catNome = categorias?.find((c) => c.id === p.categoria_id)?.nome ?? 'Sem categoria'
      const key = p.categoria_id ?? 'sem'
      if (!map.has(key)) map.set(key, { nome: catNome, itens: [] })
      map.get(key)!.itens.push(p)
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome))
  }, [filtrados, categorias])

  const contagem = useMemo(() => {
    const lista = produtos ?? []
    return {
      todos: lista.length,
      risco: lista.filter((p) => p.status === 'abaixo_meta' || p.status === 'sem_preco').length,
      sem_ficha: lista.filter((p) => p.status === 'sem_ficha').length,
    }
  }, [produtos])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          idGrupo="produtos-status"
          valor={filtro}
          onChange={setFiltro}
          segmentos={[
            { valor: 'todos', rotulo: 'Todos', contador: contagem.todos },
            { valor: 'risco', rotulo: 'Em risco', contador: contagem.risco },
            { valor: 'sem_ficha', rotulo: 'Sem ficha', contador: contagem.sem_ficha },
          ]}
        />
        <AnimatedButton tamanho="sm" onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4" /> Novo produto
        </AnimatedButton>
      </div>

      {isLoading ? (
        <div className="glass h-40 animate-pulse rounded-3xl" />
      ) : grupos.length > 0 ? (
        grupos.map((g) => (
          <GlassCard key={g.nome} padding="none" className="overflow-hidden">
            <div className="border-b border-white/40 bg-white/30 px-5 py-3">
              <h3 className="text-sm font-semibold text-verde-950">{g.nome}</h3>
            </div>
            <div className="p-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead>Custo/porção</TableHead>
                    <TableHead>Preço praticado</TableHead>
                    <TableHead>Preço sugerido</TableHead>
                    <TableHead>Markup</TableHead>
                    <TableHead>CMV</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {g.itens.map((p) => {
                    const s = statusLabel(p.status)
                    return (
                      <TableRow key={p.produto_id} className="cursor-pointer" onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                        <TableCell className="font-medium text-verde-950">{p.nome}</TableCell>
                        <TableCell>{moeda(p.custo_porcao)}</TableCell>
                        <TableCell>{p.preco_praticado ? moeda(p.preco_praticado) : '—'}</TableCell>
                        <TableCell className="font-semibold text-verde-800">{p.preco_sugerido ? moeda(p.preco_sugerido) : '—'}</TableCell>
                        <TableCell>{p.markup ? `${p.markup.toFixed(2)}×` : '—'}</TableCell>
                        <TableCell>{p.cmv_pct != null ? percentual(p.cmv_pct) : '—'}</TableCell>
                        <TableCell><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s.cor}`}>{s.label}</span></TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </GlassCard>
        ))
      ) : (
        <EmptyState icon={UtensilsCrossed} titulo="Nenhum produto" descricao="Cadastre produtos do cardápio e monte a ficha técnica para calcular o preço ideal." acaoLabel="Cadastrar produto" onAcao={() => setDialogOpen(true)} />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo produto</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Filé ao molho" /></div>
            <div className="space-y-1.5"><Label>Categoria</Label>
              <SelectCategoria tipo="produto" value={form.categoria_id} onChange={(v) => setForm({ ...form, categoria_id: v })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Rendimento (porções)</Label><Input inputMode="decimal" value={form.rendimento_porcoes} onChange={(e) => setForm({ ...form, rendimento_porcoes: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Preço praticado (R$)</Label><Input inputMode="decimal" value={form.preco_praticado} onChange={(e) => setForm({ ...form, preco_praticado: e.target.value })} placeholder="0,00" /></div>
            </div>
            <div className="space-y-1.5"><Label>Descrição (opcional)</Label><Input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => criar.mutate()} disabled={criar.isPending || !form.nome.trim()}>{criar.isPending ? 'Salvando…' : 'Criar e montar ficha'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ProdutoDetalhe({ id }: { id: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [novoItem, setNovoItem] = useState({ tipo: 'insumo' as 'insumo' | 'pre_preparo', ref_id: '', quantidade: '' })
  const [insumoDialogOpen, setInsumoDialogOpen] = useState(false)
  const [importarOpen, setImportarOpen] = useState(false)
  const [textoImport, setTextoImport] = useState('')
  const [enviandoImp, setEnviandoImp] = useState(false)
  const [precoEdit, setPrecoEdit] = useState<string | null>(null)
  const [canalSel, setCanalSel] = useState<string | null>(null)
  const [descontoSim, setDescontoSim] = useState(0)
  const [ordenados, setOrdenados] = useState<any[]>([])

  const { data: produto } = useQuery({
    queryKey: ['produto', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('produtos').select('*').eq('id', id).single()
      if (error) throw error
      return data as Produto
    },
  })

  const { data: itens } = useQuery({
    queryKey: ['ficha-itens', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ficha_itens')
        .select('*, insumo:insumos(id, nome, custo_unitario, unidade_uso), pp:pre_preparos(id, nome, unidade_rendimento)')
        .eq('produto_id', id)
        .order('ordem')
      if (error) throw error
      return (data ?? []) as any[]
    },
  })

  useEffect(() => {
    if (itens) setOrdenados(itens)
  }, [itens])

  const reordenar = useMutation({
    mutationFn: async (lista: any[]) => {
      await Promise.all(
        lista.map((it, i) => supabase.from('ficha_itens').update({ ordem: i + 1 }).eq('id', it.id)),
      )
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] }),
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const { data: insumos } = useQuery({
    queryKey: ['insumos-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Database['precifica']['Tables']['insumos']['Row'][]> => {
      const { data } = await supabase.from('insumos').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  const { data: prePreparos } = useQuery({
    queryKey: ['pp-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Database['precifica']['Tables']['pre_preparos']['Row'][]> => {
      const { data } = await supabase.from('pre_preparos').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  const { data: ppCustos } = useQuery({
    queryKey: ['pp-custos', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_pre_preparos_custo' as never).select('pre_preparo_id, custo_unitario, rendimento_qtd, unidade_rendimento').eq('restaurante_id', restaurante!.id) as unknown as { data: any[] }
      return new Map((data ?? []).map((v: any) => [v.pre_preparo_id, v]))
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

  const { data: canais } = useQuery({
    queryKey: ['canais', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Canal[]> => {
      const { data } = await supabase.from('canais_venda').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  const custoItem = (item: any): number => {
    if (item.insumo_id) return (item.insumo?.custo_unitario ?? 0) * item.quantidade
    const pp = ppCustos?.get(item.pre_preparo_id)
    return (pp?.custo_unitario ?? 0) * item.quantidade
  }

  const calculo = useMemo(() => {
    if (!produto) return null
    const custoTotal = (itens ?? []).reduce((acc, it) => acc + custoItem(it), 0)
    const porcao = custoPorcao(custoTotal, produto.rendimento_porcoes || 1)
    const lucroPct = produto.meta_lucro_pct ?? indices?.meta_lucro_pct ?? 15
    const soma = (indices?.dv_pct ?? 0) + (indices?.df_pct ?? 0) + lucroPct
    const precoS = precoSugerido(porcao, soma)
    const precoPraticado = precoEdit != null ? parseMoedaBR(precoEdit) : (produto.preco_praticado ?? 0)
    return {
      custoTotal, porcao, soma, lucroPct, precoS,
      mk: markup(soma),
      cmv: precoPraticado > 0 ? cmvPct(precoPraticado, porcao) : null,
      mcPct: precoPraticado > 0 ? margemContribuicaoPct(precoPraticado, porcao, indices?.dv_pct ?? 0) : null,
      lucroPctReal: precoPraticado > 0 ? lucroLiquidoPct(precoPraticado, porcao, indices?.dv_pct ?? 0, indices?.df_pct ?? 0) : null,
      descontoMax: descontoMaxSeguro(precoPraticado, precoS),
      canais: (canais ?? []).map((c) => ({
        nome: c.nome,
        preco: precoSugeridoCanal(porcao, soma, c.comissao_pct, c.taxa_pagamento_pct),
      })),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produto, itens, indices, canais, ppCustos, precoEdit])

  const adicionar = useMutation({
    mutationFn: async () => {
      const qtd = parseMoedaBR(novoItem.quantidade)
      if (!novoItem.ref_id || qtd <= 0) throw new Error('Preencha item e quantidade')
      const { error } = await supabase.from('ficha_itens').insert({
        restaurante_id: restaurante!.id,
        produto_id: id,
        insumo_id: novoItem.tipo === 'insumo' ? novoItem.ref_id : null,
        pre_preparo_id: novoItem.tipo === 'pre_preparo' ? novoItem.ref_id : null,
        quantidade: qtd,
        ordem: (itens?.length ?? 0) + 1,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
      setNovoItem({ tipo: 'insumo', ref_id: '', quantidade: '' })
      toast.success('Item adicionado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const remover = useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from('ficha_itens').delete().eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] }); toast.success('Item removido') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarPreco = useMutation({
    mutationFn: async (valor: number | null) => {
      const { error } = await supabase.from('produtos').update({ preco_praticado: valor }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setPrecoEdit(null)
      toast.success('Preço atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  async function importarFicha() {
    if (!restaurante?.id || !produto || !textoImport.trim()) return
    setEnviandoImp(true)
    try {
      const { data: imp, error } = await supabase
        .from('importacoes')
        .insert({ restaurante_id: restaurante.id, tipo: 'ficha_produto', formato: 'texto', texto_original: `Ficha do produto "${produto.nome}":\n${textoImport}` })
        .select('id')
        .single()
      if (error) throw error
      const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: imp.id } })
      if (fnErr) {
        await supabase.from('importacoes').update({ status: 'erro', erro_msg: fnErr.message }).eq('id', imp.id)
        throw fnErr
      }
      toast.success('Ficha enviada — revise os itens extraídos')
      setImportarOpen(false)
      setTextoImport('')
      navigate(`/importacoes/${imp.id}?produto=${id}`)
    } catch (e) {
      toast.error(erroAmigavel(e))
    } finally {
      setEnviandoImp(false)
    }
  }

  const unidadeItem = novoItem.ref_id
    ? novoItem.tipo === 'insumo'
      ? insumos?.find((i) => i.id === novoItem.ref_id)?.unidade_uso
      : prePreparos?.find((p) => p.id === novoItem.ref_id)?.unidade_rendimento
    : undefined

  if (!produto || !calculo) return <div className="glass h-40 animate-pulse rounded-3xl" />
  const statusReal = (itens?.length ?? 0) === 0 ? 'sem_ficha' : statusProduto({
    qtdItens: itens?.length ?? 0,
    precoPraticado: produto.preco_praticado,
    lucroLiquidoPct: calculo.lucroPctReal,
    lucroPctMeta: calculo.lucroPct,
  })

  const precoPraticadoSim = precoEdit != null ? parseMoedaBR(precoEdit) : (produto.preco_praticado ?? 0)
  const lucroSim =
    precoPraticadoSim > 0
      ? lucroLiquidoPct(precoPraticadoSim * (1 - descontoSim / 100), calculo.porcao, indices?.dv_pct ?? 0, indices?.df_pct ?? 0)
      : null

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/produtos')}><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        <AnimatedButton variante="secundario" tamanho="sm" glow onClick={() => setImportarOpen(true)}><Upload className="h-4 w-4" /> Importar ficha</AnimatedButton>
      </div>
      <PageHeader titulo={produto.nome} descricao={produto.descricao ?? `Rendimento: ${numero(produto.rendimento_porcoes)} porções`} icon={UtensilsCrossed} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <GlassCard>
            <h3 className="mb-3 text-sm font-semibold text-verde-950">Ficha técnica</h3>
            <div className="space-y-4">
              {ordenados.length > 0 ? (
                <Reorder.Group axis="y" values={ordenados} onReorder={setOrdenados} className="space-y-1.5">
                  {ordenados.map((item: any) => (
                    <Reorder.Item
                      key={item.id}
                      value={item}
                      onDragEnd={() => reordenar.mutate(ordenados)}
                      className="flex cursor-grab items-center gap-3 rounded-xl border border-white/50 bg-white/50 px-3 py-2.5 shadow-sm transition-shadow active:cursor-grabbing"
                      whileDrag={{ scale: 1.02, boxShadow: '0 12px 32px rgba(12,46,31,0.18)' }}
                    >
                      <GripVertical className="h-4 w-4 shrink-0 text-slate-300" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-verde-950">{item.insumo?.nome ?? item.pp?.nome ?? '—'}</p>
                        <p className="text-xs text-slate-500">
                          {numero(item.quantidade)} {item.insumo?.unidade_uso ?? item.pp?.unidade_rendimento ?? ''}
                        </p>
                      </div>
                      <Badge tom={item.insumo_id ? 'verde' : 'ambar'}>{item.insumo_id ? 'Insumo' : 'Pré-preparo'}</Badge>
                      <span className="w-20 text-right text-sm font-semibold tnum">{moeda(custoItem(item))}</span>
                      <Button variante="ghost" tamanho="sm" onClick={(e) => { e.stopPropagation(); remover.mutate(item.id) }}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Ficha vazia — adicione ingredientes abaixo.</p>
              )}
              {ordenados.length > 1 && (
                <p className="text-center text-[11px] text-slate-400">Arraste para reordenar a ficha</p>
              )}

              <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/30 p-4 space-y-3">
                <p className="text-sm font-medium text-slate-700">Adicionar ingrediente</p>
                <div className="grid grid-cols-3 gap-3">
                  <Select value={novoItem.tipo} onChange={(e) => setNovoItem({ ...novoItem, tipo: e.target.value as 'insumo' | 'pre_preparo', ref_id: '' })}>
                    <option value="insumo">Insumo</option>
                    <option value="pre_preparo">Pré-preparo</option>
                  </Select>
                  <Select
                    value={novoItem.ref_id}
                    onChange={(e) => {
                      if (e.target.value === '__novo_insumo__') setInsumoDialogOpen(true)
                      else setNovoItem({ ...novoItem, ref_id: e.target.value })
                    }}
                  >
                    <option value="">Selecione…</option>
                    {novoItem.tipo === 'insumo'
                      ? insumos?.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)
                      : prePreparos?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    {novoItem.tipo === 'insumo' && <option value="__novo_insumo__">+ Novo insumo…</option>}
                  </Select>
                  <div className="relative">
                    <Input inputMode="decimal" placeholder="Qtd." value={novoItem.quantidade} onChange={(e) => setNovoItem({ ...novoItem, quantidade: e.target.value })} className={unidadeItem ? 'pr-10' : undefined} />
                    {unidadeItem && (
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">{unidadeItem}</span>
                    )}
                  </div>
                </div>
                <AnimatedButton tamanho="sm" onClick={() => adicionar.mutate()} disabled={adicionar.isPending}>
                  <Plus className="h-4 w-4" /> Adicionar
                </AnimatedButton>
              </div>
            </div>
          </GlassCard>
        </div>

        <div>
          <GlassCard forte className="sticky top-24 space-y-4">
            <h3 className="text-sm font-semibold text-verde-950">Painel de preço</h3>
            <Linha label="Custo da porção" valor={moeda(calculo.porcao)} />
            <Linha label="Custo total da ficha" valor={moeda(calculo.custoTotal)} />
            <div className="space-y-2 border-t border-slate-200/60 pt-3">
              <Linha label="DV% + DF% + meta lucro" valor={percentual(calculo.soma)} />
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">Preço sugerido</p>
                  <p className="text-xl font-bold text-verde-800 tnum">{calculo.precoS ? moeda(calculo.precoS) : '—'}</p>
                </div>
                {calculo.precoS && (
                  <Button variante="contorno" tamanho="sm" onClick={() => setPrecoEdit(calculo.precoS!.toFixed(2).replace('.', ','))}>
                    Aplicar sugerido
                  </Button>
                )}
              </div>
              <Linha label="Markup" valor={calculo.mk ? `${calculo.mk.toFixed(2)}×` : '—'} />
            </div>

            <div className="space-y-2 border-t border-slate-200/60 pt-3">
              <Label className="text-xs text-slate-500">Preço praticado (R$)</Label>
              <div className="flex gap-2">
                <Input
                  inputMode="decimal"
                  value={precoEdit ?? (produto.preco_praticado?.toString() ?? '')}
                  onChange={(e) => setPrecoEdit(e.target.value)}
                  placeholder="0,00"
                  className="h-9 bg-white/70"
                />
                <AnimatedButton tamanho="sm" onClick={() => salvarPreco.mutate(precoEdit ? parseMoedaBR(precoEdit) : null)} disabled={salvarPreco.isPending}>
                  Salvar
                </AnimatedButton>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200/60 pt-3 text-sm">
              <Linha label="CMV" valor={calculo.cmv != null ? percentual(calculo.cmv) : '—'} />
              <Linha label="Margem de contribuição" valor={calculo.mcPct != null ? percentual(calculo.mcPct) : '—'} />
              <Linha label="Lucro líquido" valor={calculo.lucroPctReal != null ? percentual(calculo.lucroPctReal) : '—'} />
              <Linha label="Desconto máx. seguro" valor={calculo.descontoMax != null ? percentual(calculo.descontoMax) : '—'} />
            </div>

            {/* mini-simulador de desconto */}
            {precoPraticadoSim > 0 && (
              <div className="space-y-2 rounded-2xl bg-white/40 p-3 ring-1 ring-white/50">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Simular desconto</span>
                  <span className="font-bold text-ambar-600 tnum">-{descontoSim}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={descontoSim}
                  onChange={(e) => setDescontoSim(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
                {descontoSim > 0 && (
                  <div className="space-y-1 text-xs">
                    <Linha label="Preço com desconto" valor={moeda(precoPraticadoSim * (1 - descontoSim / 100))} />
                    <Linha
                      label="Lucro resultante"
                      valor={
                        lucroSim == null
                          ? '—'
                          : `${lucroSim.toFixed(1).replace('.', ',')}% ${lucroSim >= calculo.lucroPct ? '· dentro da meta' : '· abaixo da meta'}`
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {/* preço por canal — seletor estilo checkout */}
            {calculo.canais.length > 0 && (
              <div className="space-y-2 border-t border-slate-200/60 pt-3">
                <p className="text-xs font-medium text-slate-500">Preço por canal</p>
                <div className="space-y-1.5">
                  {calculo.canais.map((c) => {
                    const sel = canalSel === c.nome
                    return (
                      <button
                        key={c.nome}
                        onClick={() => setCanalSel(sel ? null : c.nome)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-sm transition-all ${
                          sel
                            ? 'border-verde-600/50 bg-verde-800 text-white shadow-sm'
                            : 'border-white/50 bg-white/40 text-slate-700 hover:bg-white/70'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          {c.nome}
                          {sel && <Check className="h-3.5 w-3.5 text-ambar-400" />}
                        </span>
                        <span className="font-semibold tnum">{c.preco ? moeda(c.preco) : '—'}</span>
                      </button>
                    )
                  })}
                </div>
                {canalSel && (
                  <Button
                    variante="secundario"
                    tamanho="sm"
                    className="w-full"
                    onClick={() => {
                      const c = calculo.canais.find((x) => x.nome === canalSel)
                      if (c?.preco) setPrecoEdit(c.preco.toFixed(2).replace('.', ','))
                    }}
                  >
                    Usar preço de {canalSel}
                  </Button>
                )}
              </div>
            )}

            <Badge tom={statusReal === 'ok' ? 'verde' : statusReal === 'abaixo_meta' ? 'vermelho' : statusReal === 'sem_preco' ? 'ambar' : 'padrao'} className="w-full justify-center">
              {statusLabel(statusReal).label}
            </Badge>
          </GlassCard>
        </div>
      </div>

      <InsumoFormDialog
        open={insumoDialogOpen}
        onOpenChange={setInsumoDialogOpen}
        onSalvo={(novoId) => setNovoItem((n) => ({ ...n, tipo: 'insumo', ref_id: novoId }))}
      />

      <Dialog open={importarOpen} onOpenChange={setImportarOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Importar ficha — {produto.nome}</DialogTitle></DialogHeader>
          <div className="space-y-1.5">
            <Label>Ficha técnica em texto</Label>
            <Textarea
              rows={10}
              value={textoImport}
              onChange={(e) => setTextoImport(e.target.value)}
              placeholder={'Cole ou escreva a ficha técnica. Ex.:\n\n200 g de blend\n30 g de cheddar\n2 fatias de bacon'}
              className="font-mono text-xs"
            />
            <p className="text-xs text-slate-500">Cole só os ingredientes (um por linha) — o nome do produto já é identificado. A IA extrai os itens e você revisa antes de salvar.</p>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setImportarOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={importarFicha} disabled={enviandoImp || !textoImport.trim()}>
              {enviandoImp ? 'Enviando…' : 'Importar e revisar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Linha({ label, valor, destaque }: { label: string; valor: string; destaque?: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-slate-500">{label}</span>
      <span className={destaque ? 'font-bold text-verde-800 text-base' : 'font-medium text-slate-800'}>{valor}</span>
    </div>
  )
}
