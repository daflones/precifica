import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ChefHat, Plus, Trash2, ArrowLeft, Upload, GripVertical, Pencil, AlertTriangle } from 'lucide-react'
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
import { ImportarFichaDialog } from '@/features/importacao/ImportarFichaDialog'
import { moeda, moedaCusto, numero, parseMoedaBR, erroAmigavel, capitalizar, FAMILIA_UN, convUnLocal, convParaUso } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type PrePreparo = Database['precifica']['Tables']['pre_preparos']['Row']
type Insumo = Database['precifica']['Tables']['insumos']['Row']
type CustoView = { pre_preparo_id: string | null; nome: string | null; rendimento_qtd: number | null; unidade_rendimento: string | null; custo_total: number | null; custo_unitario: number | null; inativo?: boolean }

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
  const [impFichaOpen, setImpFichaOpen] = useState(false)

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
      const { data: inativos } = await supabase
        .from('pre_preparos').select('id').eq('restaurante_id', restaurante!.id).eq('ativo', false)
      const ocultos = new Set((inativos ?? []).map((p) => p.id))
      // Ativos primeiro, inativos sempre no fim da lista
      return (data ?? [])
        .map((p) => ({ ...p, inativo: ocultos.has(p.pre_preparo_id ?? '') }))
        .sort((a, b) => Number(a.inativo) - Number(b.inativo))
    },
  })

  const { data: usos } = useQuery({
    queryKey: ['preparos-uso', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('vw_preparo_uso')
        .select('pre_preparo_id, n_produtos, n_preparos_pais, total_usos, produtos, preparos_pais')
        .eq('restaurante_id', restaurante!.id)
      return new Map((data ?? []).map((u) => [u.pre_preparo_id, u]))
    },
  })

  const criar = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const { data, error } = await supabase.from('pre_preparos').insert({
        restaurante_id: restaurante.id,
        nome: capitalizar(form.nome),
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
      if (!error) return 'excluido'
      // Referenciado por fichas — desativa em vez de apagar
      if (error.code === '23503') {
        const { error: errDes } = await supabase.from('pre_preparos').update({ ativo: false }).eq('id', id)
        if (errDes) throw errDes
        return 'desativado'
      }
      throw error
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparos'] })
      queryClient.invalidateQueries({ queryKey: ['preparos-uso'] })
      toast.success(res === 'desativado'
        ? 'Pré-preparo em uso em fichas — foi desativado em vez de excluído'
        : 'Pré-preparo excluído')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function resetForm() {
    setForm({ nome: '', descricao: '', rendimento_qtd: '1', unidade_rendimento: 'g' })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Pré-preparos"
        descricao="Bases e molhos com custo calculado em cascata"
        icon={ChefHat}
        acaoLabel="Novo pré-preparo"
        onAcao={() => { resetForm(); setDialogOpen(true) }}
        acoesExtra={
          <Button variante="contorno" tamanho="sm" onClick={() => setImpFichaOpen(true)}>
            <Upload className="h-4 w-4" /> Importar ficha
          </Button>
        }
      />

      <ImportarFichaDialog open={impFichaOpen} onOpenChange={setImpFichaOpen} tipo="ficha_preparo" />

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
                  <TableHead>Usado em</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.map((p) => (
                  <TableRow key={p.pre_preparo_id} className={`cursor-pointer ${p.inativo ? 'opacity-50' : ''}`} onClick={() => navigate(`/pre-preparos/${p.pre_preparo_id}`)}>
                    <TableCell className="font-medium text-verde-950">
                      {p.nome}
                      {p.inativo && <Badge tom="padrao" className="ml-2">Inativo</Badge>}
                    </TableCell>
                    <TableCell>{numero(p.rendimento_qtd)} {p.unidade_rendimento}</TableCell>
                    <TableCell>{moeda(p.custo_total)}</TableCell>
                    <TableCell className="font-medium">{moedaCusto(p.custo_unitario)}<span className="text-xs text-slate-500">/{p.unidade_rendimento}</span></TableCell>
                    <TableCell className="max-w-48">
                      {(() => {
                        const u = usos?.get(p.pre_preparo_id ?? '')
                        if (!u || (u.total_usos ?? 0) === 0) return <span className="text-xs text-amber-700">sem uso</span>
                        const tip = [u.produtos && `Produtos: ${u.produtos}`, u.preparos_pais && `Pré-preparos: ${u.preparos_pais}`].filter(Boolean).join('\n')
                        return (
                          <span className="text-xs text-slate-600" title={tip}>
                            {u.n_produtos} prod · {u.n_preparos_pais} prep
                          </span>
                        )
                      })()}
                    </TableCell>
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
  const [editOpen, setEditOpen] = useState(false)
  const [impFichaOpen, setImpFichaOpen] = useState(false)
  const [formEdit, setFormEdit] = useState({ nome: '', rendimento_qtd: '1', unidade_rendimento: 'g', ativo: true })

  const salvarEdicao = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('pre_preparos')
        .update({
          nome: capitalizar(formEdit.nome),
          rendimento_qtd: parseMoedaBR(formEdit.rendimento_qtd) || 1,
          unidade_rendimento: formEdit.unidade_rendimento,
          ativo: formEdit.ativo,
        })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparos'] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      setEditOpen(false)
      toast.success('Pré-preparo atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function abrirEdicao() {
    if (!prePreparo) return
    setFormEdit({
      nome: prePreparo.nome,
      rendimento_qtd: String(prePreparo.rendimento_qtd ?? 1).replace('.', ','),
      unidade_rendimento: prePreparo.unidade_rendimento ?? 'g',
      ativo: prePreparo.ativo ?? true,
    })
    setEditOpen(true)
  }

  const { data: prePreparo, error: erroPP, isFetched: ppFetched } = useQuery({
    queryKey: ['pre-preparo', id],
    networkMode: 'always',
    queryFn: async () => {
      const limite = new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error('A busca demorou demais — recarregue a página ou entre novamente.')), 12000),
      )
      const { data, error } = await Promise.race([
        supabase.from('pre_preparos').select('*').eq('id', id).maybeSingle(),
        limite,
      ])
      if (error) throw error
      return (data ?? null) as PrePreparo | null
    },
  })

  const [ordenados, setOrdenados] = useState<any[]>([])
  const [editQtd, setEditQtd] = useState<{ itemId: string; valor: string; un: string } | null>(null)
  const [editNome, setEditNome] = useState<{ itemId: string; tipo: 'insumo' | 'pp'; valor: string } | null>(null)
  const [editRend, setEditRend] = useState<{ qtd: string; un: string } | null>(null)

  const salvarRendimento = useMutation({
    mutationFn: async (r: { qtd: string; un: string }) => {
      const qtd = parseMoedaBR(r.qtd)
      if (!(qtd > 0)) throw new Error('Rendimento deve ser maior que zero')
      const { error } = await supabase
        .from('pre_preparos')
        .update({ rendimento_qtd: qtd, unidade_rendimento: r.un })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparos'] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      setEditRend(null)
      toast.success('Rendimento atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const { data: itens } = useQuery({
    queryKey: ['pre-preparo-itens', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pre_preparo_itens')
        .select('*, insumo:insumos(id, nome, custo_unitario, unidade_uso, unidade_compra, qtd_por_embalagem), sub:pre_preparos!sub_pre_preparo_id(nome, unidade_rendimento)')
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

  // Onde este pré-preparo é usado: produtos e pré-preparos pais
  const { data: uso } = useQuery({
    queryKey: ['preparo-uso-detalhe', id],
    queryFn: async () => {
      const [{ data: ficha }, { data: pais }] = await Promise.all([
        supabase.from('ficha_itens').select('produto_id').eq('pre_preparo_id', id),
        supabase.from('pre_preparo_itens').select('pre_preparo_id').eq('sub_pre_preparo_id', id),
      ])
      const prodIds = [...new Set((ficha ?? []).map((r) => r.produto_id).filter(Boolean))] as string[]
      const ppIds = [...new Set((pais ?? []).map((r) => r.pre_preparo_id).filter(Boolean))] as string[]
      const [{ data: prods }, { data: pps }] = await Promise.all([
        prodIds.length ? supabase.from('produtos').select('id, nome, ativo').in('id', prodIds).order('nome') : Promise.resolve({ data: [] }),
        ppIds.length ? supabase.from('pre_preparos').select('id, nome, ativo').in('id', ppIds).order('nome') : Promise.resolve({ data: [] }),
      ])
      return { produtos: prods ?? [], preparos: pps ?? [] }
    },
  })

  // Custo unitário de todos os pré-preparos (para precificar itens do tipo sub-pré-preparo)
  const { data: ppCustos } = useQuery({
    queryKey: ['pp-custos', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_pre_preparos_custo' as never).select('pre_preparo_id, custo_unitario').eq('restaurante_id', restaurante!.id) as unknown as { data: any[] }
      return new Map((data ?? []).map((v: any) => [v.pre_preparo_id, v]))
    },
  })

  const custoItem = (item: any): number => {
    if (item.insumo_id) return (item.insumo?.custo_unitario ?? 0) * item.quantidade
    const pp = ppCustos?.get(item.sub_pre_preparo_id)
    return (pp?.custo_unitario ?? 0) * item.quantidade
  }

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

  const salvarQtd = useMutation({
    mutationFn: async ({ itemId, valor, un }: { itemId: string; valor: string; un: string }) => {
      const qtd = parseMoedaBR(valor)
      if (qtd <= 0) throw new Error('Quantidade deve ser maior que zero')
      const it = ordenados.find((o: any) => o.id === itemId)
      const unBase = it?.insumo?.unidade_uso ?? it?.sub?.unidade_rendimento ?? un
      const qtdFinal = it?.insumo ? convParaUso(qtd, un, it.insumo) : convUnLocal(qtd, un, unBase)
      if (qtdFinal == null) throw new Error(`Não é possível converter ${un} para ${unBase} — confira a embalagem do insumo`)
      const { error } = await supabase.from('pre_preparo_itens').update({ quantidade: qtdFinal }).eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      queryClient.invalidateQueries({ queryKey: ['pp-custos'] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditQtd(null)
      toast.success('Quantidade atualizada')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarNome = useMutation({
    mutationFn: async ({ itemId, tipo, valor }: { itemId: string; tipo: 'insumo' | 'pp'; valor: string }) => {
      const nome = valor.trim()
      if (!nome) throw new Error('Informe o nome')
      const lista: any[] = (tipo === 'insumo' ? insumos : outrosPre) ?? []
      const norm = (s: string) => s.trim().toLowerCase()
      const alvo = lista.find((x) => norm(x.nome) === norm(nome))
        ?? (lista.filter((x) => norm(x.nome).startsWith(norm(nome))).length === 1
          ? lista.find((x) => norm(x.nome).startsWith(norm(nome))) : null)
      if (!alvo) throw new Error(`${tipo === 'insumo' ? 'Insumo' : 'Pré-preparo'} não encontrado: "${nome}"`)
      const { error } = await supabase.from('pre_preparo_itens').update(
        tipo === 'insumo' ? { insumo_id: alvo.id } : { sub_pre_preparo_id: alvo.id },
      ).eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparo-custo', id] })
      queryClient.invalidateQueries({ queryKey: ['pp-custos'] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditNome(null)
      toast.success('Ingrediente atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Salva a quantidade ao clicar FORA — o dropdown nativo do select não gera
  // mousedown, então abrir a lista de unidades não dispara save prematuro.
  const qtdEdRef = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    if (!editQtd) return
    const onDown = (e: MouseEvent) => {
      const alvo = qtdEdRef.current
      if (alvo && !alvo.contains(e.target as Node)) salvarQtd.mutate(editQtd)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editQtd])

  const rendEdRef = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    if (!editRend) return
    const onDown = (e: MouseEvent) => {
      const alvo = rendEdRef.current
      if (alvo && !alvo.contains(e.target as Node)) salvarRendimento.mutate(editRend)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRend])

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

  if (erroPP || (ppFetched && !prePreparo)) {
    return (
      <EmptyState
        icon={AlertTriangle}
        titulo="Pré-preparo não encontrado"
        descricao={erroPP ? erroAmigavel(erroPP) : 'Este pré-preparo não existe ou foi removido.'}
        acaoLabel="Voltar aos pré-preparos"
        onAcao={() => navigate('/pre-preparos')}
      />
    )
  }
  if (!prePreparo) return <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/pre-preparos')}><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        <AnimatedButton variante="secundario" tamanho="sm" glow onClick={() => setImpFichaOpen(true)}><Upload className="h-4 w-4" /> Importar ficha</AnimatedButton>
        <Button variante="contorno" tamanho="sm" onClick={abrirEdicao}><Pencil className="h-4 w-4" /> Editar</Button>
      </div>
      <PageHeader
        titulo={prePreparo.nome}
        icon={ChefHat}
        descricao={
          editRend ? (
            <span
              ref={rendEdRef}
              className="inline-flex items-center gap-1.5"
              onKeyDown={(e) => {
                if (e.key === 'Enter') salvarRendimento.mutate(editRend)
                if (e.key === 'Escape') setEditRend(null)
              }}
            >
              <span>Rendimento:</span>
              <Input
                className="h-6 w-24 px-1.5 text-xs"
                inputMode="decimal"
                autoFocus
                value={editRend.qtd}
                onChange={(e) => setEditRend({ ...editRend, qtd: e.target.value })}
              />
              <Select
                className="h-6 w-16 px-1 py-0 text-xs"
                value={editRend.un}
                onChange={(e) => setEditRend({ ...editRend, un: e.target.value })}
              >
                {['g', 'ml', 'un'].map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </span>
          ) : (
            <button
              type="button"
              className="group inline-flex items-center gap-1 text-sm text-slate-500 hover:text-verde-800"
              title="Clique para editar o rendimento"
              onClick={() => setEditRend({ qtd: String(prePreparo.rendimento_qtd ?? 1).replace('.', ','), un: prePreparo.unidade_rendimento ?? 'g' })}
            >
              Rendimento: {numero(prePreparo.rendimento_qtd)} {prePreparo.unidade_rendimento}
              <Pencil className="h-3 w-3 opacity-0 transition group-hover:opacity-60" />
            </button>
          )
        }
      />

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
                        {editNome?.itemId === item.id ? (
                          <Input
                            className="h-6 w-56 px-1.5 text-xs"
                            autoFocus
                            list={item.insumo ? 'pp-nomes-insumo' : 'pp-nomes-sub'}
                            placeholder={item.insumo ? 'Digite ou escolha o insumo…' : 'Digite ou escolha o pré-preparo…'}
                            value={editNome!.valor}
                            onChange={(e) => setEditNome({ ...editNome!, valor: e.target.value })}
                            onBlur={(e) => {
                              const alvo = e.currentTarget
                              setTimeout(() => { if (alvo.isConnected && !alvo.contains(document.activeElement)) salvarNome.mutate(editNome!) }, 150)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') salvarNome.mutate(editNome!)
                              if (e.key === 'Escape') setEditNome(null)
                            }}
                          />
                        ) : (
                          <p className="truncate text-sm font-medium text-verde-950">
                            {item.insumo?.nome ?? item.sub?.nome ?? '—'}
                            <button
                              className="ml-1.5 inline-block align-middle text-slate-400 hover:text-verde-700"
                              title="Trocar o ingrediente"
                              onClick={(e) => { e.stopPropagation(); setEditNome({ itemId: item.id, tipo: item.insumo ? 'insumo' : 'pp', valor: item.insumo?.nome ?? item.sub?.nome ?? '' }) }}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </p>
                        )}
                        {editQtd?.itemId === item.id ? (
                          <span
                            ref={qtdEdRef}
                            className="mt-0.5 inline-flex items-center gap-1"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') salvarQtd.mutate(editQtd!)
                              if (e.key === 'Escape') setEditQtd(null)
                            }}
                          >
                            <Input
                              className="h-6 w-24 px-1.5 text-xs"
                              inputMode="decimal"
                              autoFocus
                              value={editQtd!.valor}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => setEditQtd({ ...editQtd!, valor: e.target.value })}
                            />
                            <Select
                              className="h-6 w-16 px-1 py-0 text-xs"
                              value={editQtd!.un}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                // Mantém o número digitado — a unidade escolhida vale no salvar (Enter/fora)
                                setEditQtd({ ...editQtd!, un: e.target.value })
                              }}
                            >
                              {(item.insumo ? ['un', 'kg', 'g', 'l', 'ml'] : (FAMILIA_UN[item.sub?.unidade_rendimento ?? 'un'] ?? ['un'])).map((u) => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </Select>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="group inline-flex items-center gap-1 text-xs text-slate-500 hover:text-verde-800"
                            title="Clique para editar a quantidade"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => setEditQtd({
                              itemId: item.id,
                              valor: String(item.quantidade).replace('.', ','),
                              un: item.insumo?.unidade_uso ?? item.sub?.unidade_rendimento ?? 'un',
                            })}
                          >
                            {numero(item.quantidade)} {item.insumo?.unidade_uso ?? item.sub?.unidade_rendimento ?? ''}
                            <Pencil className="h-2.5 w-2.5 opacity-0 transition group-hover:opacity-60" />
                          </button>
                        )}
                      </div>
                      <Badge tom={item.insumo_id ? 'verde' : 'ambar'}>{item.insumo_id ? 'Insumo' : 'Pré-preparo'}</Badge>
                      <span
                        className={`w-20 text-right text-sm font-semibold tnum ${custoItem(item) <= 0 ? 'text-ambar-600' : ''}`}
                        title={item.insumo_id ? `${moedaCusto(item.insumo?.custo_unitario ?? 0)}/${item.insumo?.unidade_uso ?? 'un'}` : 'Custo em cascata do pré-preparo'}
                      >
                        {moeda(custoItem(item))}
                      </span>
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

              <datalist id="pp-nomes-insumo">
                {insumos?.map((i) => <option key={i.id} value={i.nome} />)}
              </datalist>
              <datalist id="pp-nomes-sub">
                {outrosPre?.map((p) => <option key={p.id} value={p.nome} />)}
              </datalist>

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
              <div className="flex justify-between text-sm"><span className="text-slate-500">Custo por {prePreparo.unidade_rendimento}</span><span className="font-semibold text-verde-800">{moedaCusto(custo?.custo_unitario)}</span></div>
              <div className="rounded-lg bg-verde-50 border border-verde-100 p-3 text-xs text-verde-800">
                O custo é calculado em cascata: insumos → pré-preparos → produtos.
              </div>
            </div>
          </GlassCard>

          <GlassCard className="mt-4">
            <h3 className="mb-3 text-sm font-semibold text-verde-950">Usado em</h3>
            <div className="space-y-3 text-sm">
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Produtos ({uso?.produtos.length ?? 0})</div>
                {uso && uso.produtos.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {uso.produtos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition hover:bg-verde-800/10 ${p.ativo ? 'bg-white/60 text-verde-900 ring-white/60' : 'bg-slate-100 text-slate-400 ring-slate-200 line-through'}`}
                        onClick={() => navigate(`/produtos/${p.id}`)}
                      >
                        {p.nome}
                      </button>
                    ))}
                  </div>
                ) : <p className="text-xs text-slate-400">Nenhum produto usa.</p>}
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Pré-preparos ({uso?.preparos.length ?? 0})</div>
                {uso && uso.preparos.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {uso.preparos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition hover:bg-verde-800/10 ${p.ativo ? 'bg-white/60 text-verde-900 ring-white/60' : 'bg-slate-100 text-slate-400 ring-slate-200 line-through'}`}
                        onClick={() => navigate(`/pre-preparos/${p.id}`)}
                      >
                        {p.nome}
                      </button>
                    ))}
                  </div>
                ) : <p className="text-xs text-slate-400">Nenhum pré-preparo usa.</p>}
              </div>
            </div>
          </GlassCard>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar pré-preparo</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={formEdit.nome} onChange={(e) => setFormEdit({ ...formEdit, nome: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>Rendimento</Label><Input inputMode="decimal" value={formEdit.rendimento_qtd} onChange={(e) => setFormEdit({ ...formEdit, rendimento_qtd: e.target.value })} /></div>
              <div className="space-y-1.5">
                <Label>Unidade de rendimento</Label>
                <Select value={formEdit.unidade_rendimento} onChange={(e) => setFormEdit({ ...formEdit, unidade_rendimento: e.target.value })}>
                  <option value="g">g</option><option value="ml">ml</option><option value="un">un</option>
                </Select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={formEdit.ativo}
                onChange={(e) => setFormEdit({ ...formEdit, ativo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-verde-700"
              />
              Ativo (desmarcar remove o pré-preparo das listas de seleção)
            </label>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setEditOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => salvarEdicao.mutate()} disabled={salvarEdicao.isPending || !formEdit.nome.trim()}>
              {salvarEdicao.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportarFichaDialog open={impFichaOpen} onOpenChange={setImpFichaOpen} tipo="ficha_preparo" />
    </div>
  )
}
