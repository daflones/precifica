import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ChefHat, Plus, Trash2, ArrowLeft, Upload, GripVertical } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Reorder } from 'motion/react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard, AnimatedButton } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { moeda, numero, parseMoedaBR, erroAmigavel } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type PrePreparo = Database['precifica']['Tables']['pre_preparos']['Row']
type Insumo = Database['precifica']['Tables']['insumos']['Row']
type CustoView = { pre_preparo_id: string | null; nome: string | null; rendimento_qtd: number | null; unidade_rendimento: string | null; custo_total: number | null; custo_unitario: number | null }

export function PrePreparosPage() {
  const { id } = useParams()
  if (id) return <PrePreparoDetalhe id={id} />
  return <PrePreparosLista />
}

function PrePreparosLista() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(params.get('novo') === '1')
  useEffect(() => {
    if (params.get('novo') === '1') {
      params.delete('novo')
      setParams(params, { replace: true })
    }
  }, [params, setParams])
  const [form, setForm] = useState({ nome: '', descricao: '', rendimento_qtd: '1', unidade_rendimento: 'g' })

  const { data: lista, isLoading } = useQuery({
    queryKey: ['pre-preparos', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<CustoView[]> => {
      const { data, error } = await supabase
        .from('vw_pre_preparos_custo' as never)
        .select('*')
        .eq('restaurante_id', restaurante!.id)
        .order('nome') as unknown as { data: CustoView[]; error: any }
      if (error) throw error
      return data ?? []
    },
  })

  const criar = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const { data, error } = await supabase.from('pre_preparos').insert({
        restaurante_id: restaurante.id,
        nome: form.nome.trim(),
        descricao: form.descricao || null,
        rendimento_qtd: parseMoedaBR(form.rendimento_qtd) || 1,
        unidade_rendimento: form.unidade_rendimento,
      }).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (novoId) => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparos'] })
      toast.success('Pré-preparo criado')
      setDialogOpen(false); resetForm()
      navigate(`/pre-preparos/${novoId}`)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('pre_preparos').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['pre-preparos'] }); toast.success('Pré-preparo excluído') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function resetForm() {
    setForm({ nome: '', descricao: '', rendimento_qtd: '1', unidade_rendimento: 'g' })
  }

  return (
    <div className="space-y-6">
      <PageHeader titulo="Pré-preparos" descricao="Bases e molhos com custo calculado em cascata" icon={ChefHat} acaoLabel="Novo pré-preparo" onAcao={() => { resetForm(); setDialogOpen(true) }} />

      <GlassCard padding="none" className="overflow-hidden">
        <div className="border-b border-white/40 bg-white/30 px-5 py-3">
          <h3 className="text-sm font-semibold text-verde-950">Pré-preparos cadastrados</h3>
        </div>
        <div className="p-2">
          {isLoading ? (
            <div className="glass h-40 animate-pulse rounded-3xl" />
          ) : lista && lista.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Rendimento</TableHead>
                  <TableHead>Custo total</TableHead>
                  <TableHead>Custo/unidade</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.map((p) => (
                  <TableRow key={p.pre_preparo_id} className="cursor-pointer" onClick={() => navigate(`/pre-preparos/${p.pre_preparo_id}`)}>
                    <TableCell className="font-medium text-verde-950">{p.nome}</TableCell>
                    <TableCell>{numero(p.rendimento_qtd)} {p.unidade_rendimento}</TableCell>
                    <TableCell>{moeda(p.custo_total)}</TableCell>
                    <TableCell className="font-medium">{moeda(p.custo_unitario)}<span className="text-xs text-slate-500">/{p.unidade_rendimento}</span></TableCell>
                    <TableCell><Badge tom={p.custo_total && p.custo_total > 0 ? 'verde' : 'ambar'}>{p.custo_total && p.custo_total > 0 ? 'Precificado' : 'Sem custo'}</Badge></TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(p.pre_preparo_id!)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState icon={ChefHat} titulo="Nenhum pré-preparo" descricao="Crie molhos, bases e caldos para usar nas fichas técnicas." acaoLabel="Criar pré-preparo" onAcao={() => setDialogOpen(true)} />
          )}
        </div>
      </GlassCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo pré-preparo</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Molho de tomate" /></div>
            <div className="space-y-1.5"><Label>Descrição (opcional)</Label><Input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Rendimento</Label><Input inputMode="decimal" value={form.rendimento_qtd} onChange={(e) => setForm({ ...form, rendimento_qtd: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Unidade</Label>
                <Select value={form.unidade_rendimento} onChange={(e) => setForm({ ...form, unidade_rendimento: e.target.value })}>
                  <option value="g">g</option><option value="ml">ml</option><option value="un">un</option>
                </Select>
              </div>
            </div>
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

function PrePreparoDetalhe({ id }: { id: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [novoItem, setNovoItem] = useState({ tipo: 'insumo' as 'insumo' | 'pre_preparo', ref_id: '', quantidade: '' })

  const { data: prePreparo } = useQuery({
    queryKey: ['pre-preparo', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('pre_preparos').select('*').eq('id', id).single()
      if (error) throw error
      return data as PrePreparo
    },
  })

  const [ordenados, setOrdenados] = useState<any[]>([])

  const { data: itens } = useQuery({
    queryKey: ['pre-preparo-itens', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pre_preparo_itens')
        .select('*, insumo:insumos(nome, custo_unitario, unidade_uso), sub:pre_preparos!sub_pre_preparo_id(nome, unidade_rendimento)')
        .eq('pre_preparo_id', id)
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
        lista.map((it, i) => supabase.from('pre_preparo_itens').update({ ordem: i + 1 }).eq('id', it.id)),
      )
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pre-preparo-itens', id] }),
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const { data: insumos } = useQuery({
    queryKey: ['insumos-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Insumo[]> => {
      const { data } = await supabase.from('insumos').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  const { data: outrosPre } = useQuery({
    queryKey: ['pre-preparos-opcoes', restaurante?.id, id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<PrePreparo[]> => {
      const { data } = await supabase.from('pre_preparos').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).neq('id', id).order('nome')
      return data ?? []
    },
  })

  const { data: custo } = useQuery({
    queryKey: ['pre-preparo-custo', id],
    queryFn: async (): Promise<CustoView | null> => {
      const { data } = await supabase.from('vw_pre_preparos_custo' as never).select('*').eq('pre_preparo_id', id).maybeSingle() as unknown as { data: CustoView | null }
      return data
    },
    refetchInterval: 5000,
  })

  const adicionar = useMutation({
    mutationFn: async () => {
      const qtd = parseMoedaBR(novoItem.quantidade)
      if (!novoItem.ref_id || qtd <= 0) throw new Error('Preencha item e quantidade')
      const { error } = await supabase.from('pre_preparo_itens').insert({
        restaurante_id: restaurante!.id,
        pre_preparo_id: id,
        insumo_id: novoItem.tipo === 'insumo' ? novoItem.ref_id : null,
        sub_pre_preparo_id: novoItem.tipo === 'pre_preparo' ? novoItem.ref_id : null,
        quantidade: qtd,
        ordem: (itens?.length ?? 0) + 1,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      setNovoItem({ tipo: 'insumo', ref_id: '', quantidade: '' })
      toast.success('Item adicionado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const remover = useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from('pre_preparo_itens').delete().eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      toast.success('Item removido')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  if (!prePreparo) return <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/pre-preparos')}><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        <AnimatedButton variante="secundario" tamanho="sm" glow onClick={() => navigate('/importacoes?tipo=ficha_preparo')}><Upload className="h-4 w-4" /> Importar ficha</AnimatedButton>
      </div>
      <PageHeader titulo={prePreparo.nome} descricao={`Rendimento: ${numero(prePreparo.rendimento_qtd)} ${prePreparo.unidade_rendimento}`} icon={ChefHat} />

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
                        <p className="truncate text-sm font-medium text-verde-950">{item.insumo?.nome ?? item.sub?.nome ?? '—'}</p>
                        <p className="text-xs text-slate-500">
                          {numero(item.quantidade)} {item.insumo?.unidade_uso ?? item.sub?.unidade_rendimento ?? ''}
                        </p>
                      </div>
                      <Badge tom={item.insumo_id ? 'verde' : 'ambar'}>{item.insumo_id ? 'Insumo' : 'Pré-preparo'}</Badge>
                      <Button variante="fantasma" tamanho="sm" onClick={(e) => { e.stopPropagation(); remover.mutate(item.id) }}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Ficha vazia — adicione ingredientes abaixo。</p>
              )}
              {ordenados.length > 1 && (
                <p className="text-center text-[11px] text-slate-400">Arraste para reordenar</p>
              )}

              <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/30 p-4 space-y-3">
                <p className="text-sm font-medium text-slate-700">Adicionar ingrediente</p>
                <div className="grid grid-cols-3 gap-3">
                  <Select value={novoItem.tipo} onChange={(e) => setNovoItem({ ...novoItem, tipo: e.target.value as 'insumo' | 'pre_preparo', ref_id: '' })}>
                    <option value="insumo">Insumo</option>
                    <option value="pre_preparo">Pré-preparo</option>
                  </Select>
                  <Select value={novoItem.ref_id} onChange={(e) => setNovoItem({ ...novoItem, ref_id: e.target.value })}>
                    <option value="">Selecione…</option>
                    {novoItem.tipo === 'insumo'
                      ? insumos?.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)
                      : outrosPre?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </Select>
                  <Input inputMode="decimal" placeholder="Qtd." value={novoItem.quantidade} onChange={(e) => setNovoItem({ ...novoItem, quantidade: e.target.value })} />
                </div>
                <AnimatedButton tamanho="sm" onClick={() => adicionar.mutate()} disabled={adicionar.isPending}>
                  <Plus className="h-4 w-4" /> Adicionar
                </AnimatedButton>
              </div>
            </div>
          </GlassCard>
        </div>

        <div>
          <GlassCard forte className="sticky top-24">
            <h3 className="mb-3 text-sm font-semibold text-verde-950">Custo</h3>
            <div className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Custo total</span><span className="font-semibold">{moeda(custo?.custo_total)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Custo por {prePreparo.unidade_rendimento}</span><span className="font-semibold text-verde-800">{moeda(custo?.custo_unitario)}</span></div>
              <div className="rounded-lg bg-verde-50 border border-verde-100 p-3 text-xs text-verde-800">
                O custo é calculado em cascata: insumos → pré-preparos → produtos.
              </div>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  )
}
