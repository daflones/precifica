import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { UtensilsCrossed, Plus, Trash2, ArrowLeft, Upload, GripVertical, Pencil, AlertTriangle, Salad, CheckCircle2, XCircle, Check, X, Ban } from 'lucide-react'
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { SelectCategoria, useCategorias } from '@/components/SelectCategoria'
import { AbasProdutos } from '@/features/produtos/AbasProdutos'
import { ImportarFichaDialog } from '@/features/importacao/ImportarFichaDialog'
import { InsumoFormDialog } from '@/features/insumos/InsumoFormDialog'
import { moeda, numero, percentual, parseMoedaBR, erroAmigavel, capitalizar, mascaraMoeda, FAMILIA_UN, convUnLocal, convParaUso } from '@/lib/formatadores'
import {
  custoPorcao, resultadoNoPreco, composicaoPreco, descontoLimite, statusProdutoV2,
  META_LUCRO_PADRAO, MARGEM_MIN_PADRAO,
} from '@/lib/calculos'

const STATUS_LABEL: Record<string, { label: string; cor: string }> = {
  ok: { label: 'Saudável', cor: 'bg-verde-100 text-verde-800' },
  abaixo_meta: { label: 'Abaixo da meta', cor: 'bg-ambar-100 text-ambar-700' },
  abaixo_minimo: { label: 'Abaixo do mínimo', cor: 'bg-red-100 text-red-700' },
  inviavel: { label: 'Meta inviável', cor: 'bg-red-100 text-red-700' },
  dados_incompletos: { label: 'Dados incompletos', cor: 'bg-ambar-100 text-ambar-700' },
  sem_ficha: { label: 'Sem ficha', cor: 'bg-slate-100 text-slate-600' },
  sem_custo: { label: 'Sem custo', cor: 'bg-slate-100 text-slate-600' },
  sem_preco: { label: 'Sem preço', cor: 'bg-ambar-100 text-ambar-700' },
}
export function statusLabel(s: string | null) {
  return STATUS_LABEL[s ?? 'sem_ficha'] ?? STATUS_LABEL.sem_ficha
}
import type { Database } from '@/lib/database.types'

export type ProdutoView = {
  produto_id: string | null; nome: string | null; categoria_id: string | null; ativo: boolean | null
  rendimento_porcoes: number | null; preco_praticado: number | null
  custo_porcao: number | null; custo_total: number | null; qtd_itens: number | null
  preco_sugerido: number | null; markup: number | null; cmv_pct: number | null
  margem_contribuicao: number | null; margem_contribuicao_pct: number | null
  lucro_liquido_pct: number | null; desconto_max_seguro_pct: number | null; status: string | null
  custo_final: number | null; tipo: string | null; custo_manual: number | null
}

type Produto = Database['precifica']['Tables']['produtos']['Row']

export function ProdutosPage({ tipo = 'prato' }: { tipo?: 'prato' | 'drink' }) {
  const { id } = useParams()
  if (id) return <ProdutoDetalhe id={id} />
  return <ProdutosLista tipo={tipo} />
}

function ProdutosLista({ tipo }: { tipo: 'prato' | 'drink' }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(params.get('novo') === '1')
  const [filtro, setFiltro] = useState('todos')
  const [editPrecoLista, setEditPrecoLista] = useState<{ id: string; valor: string } | null>(null)
  const [modoPrecos, setModoPrecos] = useState(false)
  const [impFichaOpen, setImpFichaOpen] = useState(false)
  const [precosMap, setPrecosMap] = useState<Record<string, string>>({})
  const [confirmAcao, setConfirmAcao] = useState<{ titulo: string; mensagem: string; acao: () => void } | null>(null)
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

  const produtosTipo = useMemo(() => (produtos ?? []).filter((p) => (p.tipo ?? 'prato') === tipo), [produtos, tipo])

  const criar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from('produtos').insert({
        restaurante_id: restaurante!.id,
        nome: capitalizar(form.nome),
        categoria_id: form.categoria_id || null,
        descricao: form.descricao || null,
        rendimento_porcoes: parseMoedaBR(form.rendimento_porcoes) || 1,
        preco_praticado: form.preco_praticado ? parseMoedaBR(form.preco_praticado) : null,
        tipo,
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

  const salvarPrecoLista = useMutation({
    mutationFn: async ({ produtoId, valor }: { produtoId: string; valor: string }) => {
      const { error } = await supabase
        .from('produtos')
        .update({ preco_praticado: valor.trim() === '' ? null : parseMoedaBR(valor) })
        .eq('id', produtoId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditPrecoLista(null)
      toast.success('Preço praticado atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Modo edição de preços: abre o campo "Preço praticado" em todas as linhas
  const iniciarEdicaoPrecos = () => {
    if (!produtos) return
    setEditPrecoLista(null)
    setPrecosMap(Object.fromEntries(
      produtosTipo.filter((p) => p.produto_id).map((p) => [p.produto_id!, p.preco_praticado != null ? String(p.preco_praticado).replace('.', ',') : '']),
    ))
    setModoPrecos(true)
  }

  const salvarTodosPrecos = useMutation({
    mutationFn: async () => {
      const alterados = Object.entries(precosMap).filter(([id, valor]) => {
        const p = produtosTipo.find((x) => x.produto_id === id)
        const novo = valor.trim() === '' ? null : parseMoedaBR(valor)
        return novo !== (p?.preco_praticado ?? null)
      })
      const resultados = await Promise.all(alterados.map(([id, valor]) =>
        supabase
          .from('produtos')
          .update({ preco_praticado: valor.trim() === '' ? null : parseMoedaBR(valor) })
          .eq('id', id),
      ))
      const erro = resultados.find((r) => r.error)?.error
      if (erro) throw erro
      return alterados.length
    },
    onSuccess: (n) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setModoPrecos(false)
      setPrecosMap({})
      toast.success(n > 0 ? `${n} preço(s) atualizado(s)` : 'Nenhum preço alterado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const alternarAtivo = useMutation({
    mutationFn: async (p: ProdutoView) => {
      const { error } = await supabase.from('produtos').update({ ativo: !(p.ativo ?? true) }).eq('id', p.produto_id!)
      if (error) throw error
    },
    onSuccess: (_d, p) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success(p.ativo === false ? 'Produto reativado' : 'Produto desativado — some dos canais e projeções')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluirProduto = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('produtos').delete().eq('id', id)
      if (!error) return 'excluido'
      // Produto referenciado por fichas/vendas não pode ser apagado — desativa
      if (error.code === '23503') {
        const { error: errDes } = await supabase.from('produtos').update({ ativo: false }).eq('id', id)
        if (errDes) throw errDes
        return 'desativado'
      }
      throw error
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success(res === 'desativado'
        ? 'Produto em uso em fichas/vendas — foi desativado em vez de excluído'
        : 'Produto excluído')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const aplicarSugeridoLista = (p: ProdutoView) => {
    if (p.preco_sugerido == null) return
    const aplicar = () => salvarPrecoLista.mutate({ produtoId: p.produto_id!, valor: String(p.preco_sugerido).replace('.', ',') })
    if (p.status === 'dados_incompletos') {
      setConfirmAcao({
        titulo: 'Aplicar preço sugerido',
        mensagem: 'Dados incompletos: há itens sem custo e o preço sugerido é estimativa — pode estar abaixo do custo real. Aplicar mesmo assim?',
        acao: aplicar,
      })
      return
    }
    aplicar()
  }

  const filtrados = useMemo(() => {
    const lista = produtosTipo
    if (filtro === 'risco') return lista.filter((p) => p.status === 'abaixo_meta' || p.status === 'abaixo_minimo' || p.status === 'sem_preco' || p.status === 'dados_incompletos' || p.status === 'inviavel')
    if (filtro === 'sem_ficha') return lista.filter((p) => p.status === 'sem_ficha')
    return lista
  }, [produtosTipo, filtro])

  const grupos = useMemo(() => {
    const map = new Map<string, { nome: string; itens: ProdutoView[] }>()
    for (const p of filtrados) {
      const catNome = categorias?.find((c) => c.id === p.categoria_id)?.nome ?? 'Sem categoria'
      const key = p.categoria_id ?? 'sem'
      if (!map.has(key)) map.set(key, { nome: catNome, itens: [] })
      map.get(key)!.itens.push(p)
    }
    for (const g of map.values()) {
      g.itens.sort((a, b) => Number(b.ativo) - Number(a.ativo))
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome))
  }, [filtrados, categorias])

  const contagem = useMemo(() => {
    const lista = produtosTipo
    return {
      todos: lista.length,
      risco: lista.filter((p) => p.status === 'abaixo_meta' || p.status === 'abaixo_minimo' || p.status === 'sem_preco' || p.status === 'dados_incompletos' || p.status === 'inviavel').length,
      sem_ficha: lista.filter((p) => p.status === 'sem_ficha').length,
    }
  }, [produtosTipo])

  const rotulo = tipo === 'drink' ? 'drink' : 'produto'

  return (
    <div className="space-y-6">
      <AbasProdutos atual={tipo} />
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
        <div className="flex items-center gap-2">
          {modoPrecos ? (
            <>
              <AnimatedButton tamanho="sm" onClick={() => salvarTodosPrecos.mutate()} disabled={salvarTodosPrecos.isPending}>
                <Check className="h-4 w-4" /> {salvarTodosPrecos.isPending ? 'Salvando…' : 'Salvar tudo'}
              </AnimatedButton>
              <AnimatedButton variante="fantasma" tamanho="sm" onClick={() => { setModoPrecos(false); setPrecosMap({}) }}>
                <X className="h-4 w-4" /> Cancelar
              </AnimatedButton>
            </>
          ) : (
            <AnimatedButton variante="secundario" tamanho="sm" onClick={iniciarEdicaoPrecos}>
              <Pencil className="h-4 w-4" /> Editar preços
            </AnimatedButton>
          )}
          <AnimatedButton variante="secundario" tamanho="sm" onClick={() => setImpFichaOpen(true)}>
            <Upload className="h-4 w-4" /> Importar ficha
          </AnimatedButton>
          <AnimatedButton tamanho="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" /> Novo {rotulo}
          </AnimatedButton>
        </div>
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
                    <TableHead>Custo final</TableHead>
                    <TableHead>Preço praticado</TableHead>
                    <TableHead>Preço sugerido</TableHead>
                    <TableHead>Markup</TableHead>
                    <TableHead>CMV</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-20">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {g.itens.map((p) => {
                    const s = statusLabel(p.status)
                    return (
                      <TableRow key={p.produto_id} className={`cursor-pointer ${p.ativo === false ? 'opacity-50' : ''}`} onClick={() => navigate(`/produtos/${p.produto_id}`)}>
                        <TableCell className="font-medium text-verde-950">
                          {p.nome}
                          {p.ativo === false && <Badge tom="padrao" className="ml-2">Inativo</Badge>}
                        </TableCell>
                        <TableCell>{moeda(p.custo_porcao)}</TableCell>
                        <TableCell title="Custo porção + despesas variáveis e fixas no preço praticado">{p.custo_final != null ? moeda(p.custo_final) : '—'}</TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {modoPrecos ? (
                            <Input
                              className="h-7 w-24 px-2 text-sm"
                              inputMode="decimal"
                              value={precosMap[p.produto_id!] ?? ''}
                              onChange={(e) => setPrecosMap({ ...precosMap, [p.produto_id!]: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarPrecoLista.mutate({ produtoId: p.produto_id!, valor: precosMap[p.produto_id!] ?? '' })
                              }}
                            />
                          ) : editPrecoLista?.id === p.produto_id ? (
                            <Input
                              className="h-7 w-24 px-2 text-sm"
                              inputMode="decimal"
                              autoFocus
                              value={editPrecoLista!.valor}
                              onChange={(e) => setEditPrecoLista({ id: p.produto_id!, valor: e.target.value })}
                              onBlur={() => salvarPrecoLista.mutate({ produtoId: p.produto_id!, valor: editPrecoLista!.valor })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarPrecoLista.mutate({ produtoId: p.produto_id!, valor: editPrecoLista!.valor })
                                if (e.key === 'Escape') setEditPrecoLista(null)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="group inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/60"
                              title="Clique para editar o preço praticado"
                              onClick={() => setEditPrecoLista({ id: p.produto_id!, valor: p.preco_praticado ? String(p.preco_praticado).replace('.', ',') : '' })}
                            >
                              {p.preco_praticado ? moeda(p.preco_praticado) : '—'}
                              <Pencil className="h-3 w-3 text-slate-300 opacity-0 transition group-hover:opacity-100" />
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-verde-800">{p.preco_sugerido ? moeda(p.preco_sugerido) : '—'}</span>
                            {p.preco_sugerido != null && (
                              <button
                                type="button"
                                className="rounded-md bg-verde-800/10 px-1.5 py-0.5 text-[10px] font-medium text-verde-800 ring-1 ring-verde-800/20 hover:bg-verde-800/20"
                                title={p.status === 'dados_incompletos' ? 'Aplicar como praticado — dados incompletos, pedirá confirmação' : 'Aplicar como preço praticado'}
                                onClick={(e) => { e.stopPropagation(); aplicarSugeridoLista(p) }}
                              >
                                Aplicar
                              </button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{p.markup ? `${p.markup.toFixed(2)}×` : '—'}</TableCell>
                        <TableCell>{p.cmv_pct != null ? percentual(p.cmv_pct) : '—'}</TableCell>
                        <TableCell><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s.cor}`}>{s.label}</span></TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className="rounded-md p-1 hover:bg-white/70"
                              title={p.ativo === false ? 'Reativar produto' : 'Desativar produto'}
                              onClick={() => alternarAtivo.mutate(p)}
                            >
                              {p.ativo === false
                                ? <CheckCircle2 className="h-4 w-4 text-verde-700" />
                                : <XCircle className="h-4 w-4 text-slate-400" />}
                            </button>
                            <button
                              type="button"
                              className="rounded-md p-1 hover:bg-red-50"
                              title="Excluir produto"
                              onClick={() => setConfirmAcao({
                                titulo: `Excluir "${p.nome}"?`,
                                mensagem: 'Remove o produto e sua ficha técnica. Se ele estiver em uso em vendas ou outras fichas, será apenas desativado.',
                                acao: () => excluirProduto.mutate(p.produto_id!),
                              })}
                            >
                              <Trash2 className="h-4 w-4 text-red-600" />
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </GlassCard>
        ))
      ) : (
        <EmptyState icon={UtensilsCrossed} titulo={`Nenhum ${rotulo}`} descricao={tipo === 'drink' ? 'Cadastre drinks do bar e monte a ficha técnica para calcular o preço ideal.' : 'Cadastre produtos do cardápio e monte a ficha técnica para calcular o preço ideal.'} acaoLabel={`Cadastrar ${rotulo}`} onAcao={() => setDialogOpen(true)} />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo {rotulo}</DialogTitle></DialogHeader>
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

      <ImportarFichaDialog open={impFichaOpen} onOpenChange={setImpFichaOpen} tipo="ficha_produto" tipoProduto={tipo} />

      <ConfirmDialog
        aberto={confirmAcao != null}
        titulo={confirmAcao?.titulo ?? ''}
        mensagem={confirmAcao?.mensagem ?? ''}
        tom="perigo"
        confirmar="Aplicar mesmo assim"
        onCancelar={() => setConfirmAcao(null)}
        onConfirmar={() => { confirmAcao?.acao(); setConfirmAcao(null) }}
      />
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
  const [custoBebida, setCustoBebida] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [formEdit, setFormEdit] = useState({ nome: '', categoria_id: '', descricao: '', rendimento_porcoes: '1', ativo: true })
  const [canalSel, setCanalSel] = useState<string | null>(null) // null = canal base ("Geral")
  const [editCanalPreco, setEditCanalPreco] = useState<{ canalId: string; valor: string } | null>(null)
  const [editQtd, setEditQtd] = useState<{ itemId: string; valor: string; un: string } | null>(null)
  const [editNome, setEditNome] = useState<{ itemId: string; tipo: 'insumo' | 'pp'; valor: string } | null>(null)
  const [descontoSim, setDescontoSim] = useState(0)
  const [compSel, setCompSel] = useState<'praticado' | 'sugerido' | 'minimo' | 'equilibrio'>('praticado')
  const [ordenados, setOrdenados] = useState<any[]>([])
  const [novoOutro, setNovoOutro] = useState({ nome: '', categoria: 'embalagem', modo: 'insumo' as 'insumo' | 'valor', insumo_id: '', quantidade: '1', valor: '', canais: [] as string[] })
  const [moverItem, setMoverItem] = useState<any | null>(null)
  const [moverCanais, setMoverCanais] = useState<string[]>([])
  const [ultimoMovido, setUltimoMovido] = useState<{ item: any; outroId: string } | null>(null)
  const [confirmAcao, setConfirmAcao] = useState<{ titulo: string; mensagem: string; acao: () => void } | null>(null)

  const { data: produto, error: erroProduto, isFetched: produtoFetched } = useQuery({
    queryKey: ['produto', id],
    // 'always' impede a query de ficar pausada se o navegador reportar offline por engano
    networkMode: 'always',
    queryFn: async () => {
      const limite = new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error('A busca demorou demais — recarregue a página ou entre novamente.')), 12000),
      )
      const { data, error } = await Promise.race([
        supabase.from('produtos').select('*').eq('id', id).maybeSingle(),
        limite,
      ])
      if (error) throw error
      return (data ?? null) as Produto | null
    },
  })

  const { data: itens } = useQuery({
    queryKey: ['ficha-itens', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ficha_itens')
        .select('*, insumo:insumos(id, nome, custo_unitario, unidade_uso, unidade_compra, qtd_por_embalagem, categoria_id, sem_custo), pp:pre_preparos(id, nome, unidade_rendimento)')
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

  const { data: canais } = useQuery({
    queryKey: ['canais', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('canais_venda').select('id, nome').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return (data ?? []) as { id: string; nome: string }[]
    },
  })

  const { data: motorRows } = useQuery({
    queryKey: ['produto-motor', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('vw_produto_motor_calc').select('*').eq('produto_id', id!)
      if (error) throw error
      return data
    },
  })

  const { data: categoriasInsumo } = useCategorias('insumo')

  const { data: outrosCustos } = useQuery({
    queryKey: ['outros-custos', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('produto_outros_custos')
        .select('*, insumo:insumos(id, nome, custo_unitario, unidade_uso), canais:produto_outros_custos_canais(canal_id)')
        .eq('produto_id', id)
        .eq('ativo', true)
        .order('nome')
      if (error) throw error
      return (data ?? []) as any[]
    },
  })

  const invalidarCustos = () => {
    queryClient.invalidateQueries({ queryKey: ['outros-custos', id] })
    queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
    queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
    queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
    queryClient.invalidateQueries({ queryKey: ['insumos'] })
  }

  const adicionarOutro = useMutation({
    mutationFn: async () => {
      const nome = novoOutro.nome.trim()
      if (!nome) throw new Error('Informe o nome do custo')
      const usaInsumo = novoOutro.modo === 'insumo'
      const qtd = parseMoedaBR(novoOutro.quantidade)
      const valor = parseMoedaBR(novoOutro.valor)
      if (usaInsumo && (!novoOutro.insumo_id || qtd <= 0)) throw new Error('Selecione o insumo e a quantidade')
      if (!usaInsumo && (!valor || valor <= 0)) throw new Error('Informe o valor por unidade vendida')
      const { data, error } = await supabase.from('produto_outros_custos').insert({
        restaurante_id: restaurante!.id,
        produto_id: id,
        nome: capitalizar(nome),
        categoria: novoOutro.categoria,
        insumo_id: usaInsumo ? novoOutro.insumo_id : null,
        quantidade: usaInsumo ? qtd : null,
        valor_unitario: usaInsumo ? null : valor,
      }).select('id').single()
      if (error) throw error
      if (novoOutro.canais.length > 0) {
        const { error: e2 } = await supabase.from('produto_outros_custos_canais')
          .insert(novoOutro.canais.map((canal_id) => ({ outro_custo_id: data.id, canal_id })))
        if (e2) throw e2
      }
    },
    onSuccess: () => {
      invalidarCustos()
      setNovoOutro({ nome: '', categoria: 'embalagem', modo: 'insumo', insumo_id: '', quantidade: '1', valor: '', canais: [] })
      toast.success('Outro custo adicionado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const removerOutro = useMutation({
    mutationFn: async (ocId: string) => {
      const { error } = await supabase.from('produto_outros_custos').update({ ativo: false }).eq('id', ocId)
      if (error) throw error
    },
    onSuccess: () => { invalidarCustos(); toast.success('Outro custo removido (histórico preservado)') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Migração assistida: componente de embalagem da ficha → Outros custos (§3.4)
  const moverParaOutros = useMutation({
    mutationFn: async ({ item, canaisAlvo }: { item: any; canaisAlvo: string[] }) => {
      const { data, error } = await supabase.from('produto_outros_custos').insert({
        restaurante_id: restaurante!.id,
        produto_id: id,
        nome: item.insumo?.nome ?? 'Outro custo',
        categoria: 'embalagem',
        insumo_id: item.insumo_id,
        quantidade: item.quantidade,
      }).select('id').single()
      if (error) throw error
      if (canaisAlvo.length > 0) {
        const { error: e2 } = await supabase.from('produto_outros_custos_canais')
          .insert(canaisAlvo.map((canal_id) => ({ outro_custo_id: data.id, canal_id })))
        if (e2) throw e2
      }
      const { error: e3 } = await supabase.from('ficha_itens').delete().eq('id', item.id)
      if (e3) throw e3
      return { outroId: data.id as string }
    },
    onSuccess: (r, vars) => {
      invalidarCustos()
      setMoverItem(null)
      setUltimoMovido({ item: vars.item, outroId: r.outroId })
      toast.success('Movido para Outros custos — desfazer disponível abaixo')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  async function desfazerMovido() {
    if (!ultimoMovido) return
    const m = ultimoMovido
    const { error: e1 } = await supabase.from('ficha_itens').insert({
      restaurante_id: restaurante!.id,
      produto_id: id,
      insumo_id: m.item.insumo_id,
      quantidade: m.item.quantidade,
      ordem: m.item.ordem,
      canal_id: m.item.canal_id ?? null,
    })
    if (e1) { toast.error(erroAmigavel(e1)); return }
    const { error: e2 } = await supabase.from('produto_outros_custos').delete().eq('id', m.outroId)
    if (e2) { toast.error(erroAmigavel(e2)); return }
    invalidarCustos()
    setUltimoMovido(null)
    toast.success('Desfeito — componente restaurado na ficha')
  }

  const salvarPrecoCanal = useMutation({
    mutationFn: async ({ canalId, valor }: { canalId: string; valor: string }) => {
      // campo vazio → preco null (volta ao base) mantendo a flag vende da linha
      const { error } = await supabase.from('produto_canal_precos').upsert(
        { restaurante_id: restaurante!.id, produto_id: id!, canal_id: canalId, preco: valor.trim() ? parseMoedaBR(valor) : null },
        { onConflict: 'produto_id,canal_id' },
      )
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditCanalPreco(null)
      toast.success('Preço do canal atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarVende = useMutation({
    mutationFn: async ({ canalId, vende }: { canalId: string; vende: boolean }) => {
      const { error } = await supabase.from('produto_canal_precos').upsert(
        { restaurante_id: restaurante!.id, produto_id: id!, canal_id: canalId, vende },
        { onConflict: 'produto_id,canal_id' },
      )
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      toast.success('Disponibilidade do canal atualizada')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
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
    const linha =
      (motorRows ?? []).find((r) => r.canal_id === canalSel) ??
      (motorRows ?? []).find((r) => r.canal_id === null) ??
      null
    return { custoTotal, porcao, linha }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produto, itens, motorRows, canalSel, ppCustos])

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
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setNovoItem({ tipo: 'insumo', ref_id: '', quantidade: '' })
      toast.success('Item adicionado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const definirCanalItem = useMutation({
    mutationFn: async ({ itemId, canalId }: { itemId: string; canalId: string | null }) => {
      const { error } = await supabase.from('ficha_itens').update({ canal_id: canalId }).eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success('Canal do item atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarQtd = useMutation({
    mutationFn: async ({ itemId, valor, un }: { itemId: string; valor: string; un: string }) => {
      const qtd = parseMoedaBR(valor)
      if (qtd <= 0) throw new Error('Quantidade deve ser maior que zero')
      const it = ordenados.find((o: any) => o.id === itemId)
      const unBase = it?.insumo?.unidade_uso ?? it?.pp?.unidade_rendimento ?? un
      const qtdFinal = it?.insumo ? convParaUso(qtd, un, it.insumo) : convUnLocal(qtd, un, unBase)
      if (qtdFinal == null) throw new Error(`Não é possível converter ${un} para ${unBase} — confira a embalagem do insumo`)
      const { error } = await supabase.from('ficha_itens').update({ quantidade: qtdFinal }).eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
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
      const lista: any[] = (tipo === 'insumo' ? insumos : prePreparos) ?? []
      const norm = (s: string) => s.trim().toLowerCase()
      const alvo = lista.find((x) => norm(x.nome) === norm(nome))
        ?? (lista.filter((x) => norm(x.nome).startsWith(norm(nome))).length === 1
          ? lista.find((x) => norm(x.nome).startsWith(norm(nome))) : null)
      if (!alvo) throw new Error(`${tipo === 'insumo' ? 'Insumo' : 'Pré-preparo'} não encontrado: "${nome}"`)
      const { error } = await supabase.from('ficha_itens').update(
        tipo === 'insumo' ? { insumo_id: alvo.id } : { pre_preparo_id: alvo.id },
      ).eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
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

  const remover = useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from('ficha_itens').delete().eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ficha-itens', id] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success('Item removido')
    },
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
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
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

  const salvarEdicao = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('produtos')
        .update({
          nome: capitalizar(formEdit.nome),
          categoria_id: formEdit.categoria_id || null,
          descricao: formEdit.descricao.trim() || null,
          rendimento_porcoes: parseMoedaBR(formEdit.rendimento_porcoes) || 1,
          ativo: formEdit.ativo,
        })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditOpen(false)
      toast.success('Produto atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarCustoManual = useMutation({
    mutationFn: async (valor: string) => {
      const { error } = await supabase
        .from('produtos')
        .update({ custo_manual: valor.trim() === '' ? null : (parseMoedaBR(valor) ?? null) })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto', id] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setCustoBebida(null)
      toast.success('Custo atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarCategoria = useMutation({
    mutationFn: async (categoriaId: string) => {
      const { error } = await supabase
        .from('produtos')
        .update({ categoria_id: categoriaId || null })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produto', id] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success('Categoria atualizada')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function abrirEdicao() {
    if (!produto) return
    setFormEdit({
      nome: produto.nome,
      categoria_id: produto.categoria_id ?? '',
      descricao: produto.descricao ?? '',
      rendimento_porcoes: String(produto.rendimento_porcoes ?? 1).replace('.', ','),
      ativo: produto.ativo ?? true,
    })
    setEditOpen(true)
  }

  if (erroProduto || (produtoFetched && !produto)) {
    return (
      <EmptyState
        icon={AlertTriangle}
        titulo="Produto não encontrado"
        descricao={erroProduto ? erroAmigavel(erroProduto) : 'Este produto não existe ou foi removido.'}
        acaoLabel="Voltar aos produtos"
        onAcao={() => navigate('/produtos')}
      />
    )
  }
  if (!produto || !calculo) {
    return (
      <div className="flex h-40 items-center justify-center gap-3 text-slate-500">
        <Salad className="h-6 w-6 animate-pulse text-verde-800" />
        <p className="text-sm">Carregando produto…</p>
      </div>
    )
  }
  const linha = calculo.linha
  const entrada = linha
    ? {
        c: linha.c_direto ?? 0,
        f: linha.f_unitaria ?? 0,
        fPct: linha.fixa_pct ?? null,
        u: linha.u_unidade ?? 0,
        k: linha.k_unidade ?? 0,
        vPct: (linha.v ?? 0) * 100,
        tPct: (linha.t ?? 0) * 100,
        mPct: (linha.m ?? META_LUCRO_PADRAO / 100) * 100,
        mminPct: (linha.mmin ?? MARGEM_MIN_PADRAO / 100) * 100,
        cmvMetaPct: linha.g != null ? linha.g * 100 : null,
      }
    : null
  const precoPraticadoCanal = linha?.preco_praticado ?? produto.preco_praticado ?? 0
  const precoPraticado = precoEdit != null ? parseMoedaBR(precoEdit) : precoPraticadoCanal
  const incompleto = (linha?.itens_sem_custo ?? 0) > 0
  const ehBebida = produto.tipo === 'bebida'
  const statusReal: string = ehBebida
    ? (produto.custo_manual ?? 0) > 0
      ? statusProdutoV2({
          qtdItens: 1,
          itensSemCusto: 0,
          precoPraticado,
          pMeta: linha?.p_meta ?? null,
          pMin: linha?.p_min ?? null,
          metaInviavel: linha?.meta_inviavel ?? false,
          configInvalida: linha?.config_invalida ?? false,
        })
      : 'sem_custo'
    : (itens?.length ?? 0) === 0
      ? 'sem_ficha'
      : statusProdutoV2({
          qtdItens: linha?.qtd_itens ?? itens?.length ?? 0,
          itensSemCusto: linha?.itens_sem_custo ?? 0,
          precoPraticado,
          pMeta: linha?.p_meta ?? null,
          pMin: linha?.p_min ?? null,
          metaInviavel: linha?.meta_inviavel ?? false,
          configInvalida: linha?.config_invalida ?? false,
        })
  const res = entrada ? resultadoNoPreco(entrada, precoPraticado) : null
  const descBloqueado = statusReal === 'dados_incompletos'
  const dMeta = descBloqueado ? null : descontoLimite(precoPraticado, linha?.p_sugerido ?? null)
  const dMin = descBloqueado ? null : descontoLimite(precoPraticado, linha?.p_min ?? null)
  const semCustoNomes = (ordenados ?? []).filter((it) => custoItem(it) <= 0 && !it.insumo?.sem_custo).map((it) => it.insumo?.nome ?? it.pp?.nome ?? '?')
    .concat((outrosCustos ?? []).filter((oc) => custoOutro(oc) <= 0).map((oc) => oc.nome))
  const candidatosLegado = (ordenados ?? []).filter((it) =>
    it.insumo_id && it.canal_id == null &&
    (/embalag|sacola|talher|descart/i.test(it.insumo?.nome ?? '') ||
     (categoriasInsumo ?? []).find((c) => c.id === it.insumo?.categoria_id)?.nome?.toLowerCase() === 'embalagem'))
  function custoOutro(oc: any): number {
    return oc.insumo_id ? (oc.insumo?.custo_unitario ?? 0) * (oc.quantidade ?? 1) : (oc.valor_unitario ?? 0)
  }
  const precoSim = precoPraticado * (1 - descontoSim / 100)
  const resSim = entrada && descontoSim > 0 ? resultadoNoPreco(entrada, precoSim) : null
  const precoComp =
    compSel === 'sugerido' ? (linha?.p_sugerido ?? null)
    : compSel === 'minimo' ? (linha?.p_min ?? null)
    : compSel === 'equilibrio' ? (linha?.p_eq ?? null)
    : precoPraticado
  const comp = entrada && precoComp != null && precoComp > 0 ? composicaoPreco(entrada, precoComp) : null
  const outrosCanais = (motorRows ?? []).filter((r) => r.canal_id !== null)

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate(produto.tipo === 'drink' ? '/drinks' : produto.tipo === 'bebida' ? '/bebidas' : '/produtos')}><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        {produto.tipo !== 'bebida' && (
          <AnimatedButton variante="secundario" tamanho="sm" glow onClick={() => setImportarOpen(true)}><Upload className="h-4 w-4" /> Importar ficha</AnimatedButton>
        )}
        <Button variante="contorno" tamanho="sm" onClick={abrirEdicao}><Pencil className="h-4 w-4" /> Editar</Button>
      </div>
      <PageHeader
        titulo={produto.nome}
        icon={UtensilsCrossed}
        descricao={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            {produto.descricao ?? `Rendimento: ${numero(produto.rendimento_porcoes)} porções`}
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1">
              Categoria:
              <SelectCategoria
                tipo="produto"
                value={produto.categoria_id ?? ''}
                onChange={(v) => salvarCategoria.mutate(v)}
                className="h-6 w-36 px-1.5 py-0 text-xs"
              />
            </span>
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {ehBebida ? (
            <GlassCard>
              <h3 className="mb-3 text-sm font-semibold text-verde-950">Custo</h3>
              <p className="mb-3 text-[11px] leading-snug text-slate-500">
                Bebidas não usam ficha técnica — informe o custo por unidade vendida.
              </p>
              <div className="flex max-w-xs items-center gap-3">
                <Label className="shrink-0">Custo (R$)</Label>
                <Input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={custoBebida ?? (produto.custo_manual != null ? String(produto.custo_manual).replace('.', ',') : '')}
                  onChange={(e) => setCustoBebida(e.target.value)}
                  onBlur={() => { if (custoBebida != null) salvarCustoManual.mutate(custoBebida) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                />
              </div>
            </GlassCard>
          ) : (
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
                            list={item.insumo ? 'ficha-nomes-insumo' : 'ficha-nomes-pp'}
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
                            {item.insumo?.nome ?? item.pp?.nome ?? '—'}
                            <button
                              className="ml-1.5 inline-block align-middle text-slate-400 hover:text-verde-700"
                              title="Trocar o ingrediente"
                              onClick={(e) => { e.stopPropagation(); setEditNome({ itemId: item.id, tipo: item.insumo ? 'insumo' : 'pp', valor: item.insumo?.nome ?? item.pp?.nome ?? '' }) }}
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
                              {(item.insumo ? ['un', 'kg', 'g', 'l', 'ml'] : (FAMILIA_UN[item.pp?.unidade_rendimento ?? 'un'] ?? ['un'])).map((u) => (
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
                              un: item.insumo?.unidade_uso ?? item.pp?.unidade_rendimento ?? 'un',
                            })}
                          >
                            {numero(item.quantidade)} {item.insumo?.unidade_uso ?? item.pp?.unidade_rendimento ?? ''}
                            <Pencil className="h-2.5 w-2.5 opacity-0 transition group-hover:opacity-60" />
                          </button>
                        )}
                      </div>
                      <Badge tom={item.insumo_id ? 'verde' : 'ambar'}>{item.insumo_id ? 'Insumo' : 'Pré-preparo'}</Badge>
                      {(canais?.length ?? 0) > 0 && (
                        <select
                          className="rounded-lg border border-slate-200 bg-white/70 px-1.5 py-0.5 text-[11px] text-slate-600"
                          title="Canal em que este componente é usado — ex.: embalagem só no delivery"
                          value={item.canal_id ?? ''}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = e.target.value || null
                            if (v) {
                              setConfirmAcao({
                                titulo: `Restringir "${item.insumo?.nome ?? item.pp?.nome}" a um canal`,
                                mensagem: 'Esse componente passará a contar apenas no canal escolhido e será removido do custo dos demais canais.',
                                acao: () => definirCanalItem.mutate({ itemId: item.id, canalId: v }),
                              })
                              e.target.value = item.canal_id ?? ''
                              return
                            }
                            definirCanalItem.mutate({ itemId: item.id, canalId: v })
                          }}
                        >
                          <option value="">Todos</option>
                          {canais?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                      )}
                      <span
                        className={`w-20 text-right text-sm font-semibold tnum ${custoItem(item) <= 0 ? 'text-ambar-600' : ''}`}
                        title={custoItem(item) <= 0 ? 'Item sem custo — deixa o produto como "Dados incompletos"' : undefined}
                      >
                        {moeda(custoItem(item))}
                      </span>
                      <Button variante="ghost" tamanho="sm" onClick={(e) => { e.stopPropagation(); remover.mutate(item.id) }}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Ficha vazia — adicione ingredientes abaixo.</p>
              )}
              {ordenados.length > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-white/60 bg-white/70 px-3 py-2 text-sm">
                  <span className="text-slate-600">Custo dos ingredientes{(produto?.rendimento_porcoes ?? 1) > 1 ? ` · ${numero(produto?.rendimento_porcoes)} porções` : ''}</span>
                  <span className="font-semibold text-verde-800 tnum">
                    {moeda(calculo?.custoTotal ?? 0)}
                    {(produto?.rendimento_porcoes ?? 1) > 1 && (
                      <span className="ml-2 text-xs font-normal text-slate-500">({moeda(calculo?.porcao ?? 0)}/porção)</span>
                    )}
                  </span>
                </div>
              )}
              {ordenados.length > 1 && (
                <p className="text-center text-[11px] text-slate-400">Arraste para reordenar a ficha</p>
              )}

              <datalist id="ficha-nomes-insumo">
                {insumos?.map((i) => <option key={i.id} value={i.nome} />)}
              </datalist>
              <datalist id="ficha-nomes-pp">
                {prePreparos?.map((p) => <option key={p.id} value={p.nome} />)}
              </datalist>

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
          )}

          <GlassCard>
            <h3 className="mb-1 text-sm font-semibold text-verde-950">Outros custos</h3>
            <p className="mb-3 text-[11px] leading-snug text-slate-500">
              Embalagem, descartáveis e custos diretos que não são ingredientes. Entram no custo do produto
              <strong> somente nos canais marcados</strong> (sem marcação = todos).
            </p>

            {/* migração assistida do legado (§3.4) */}
            {candidatosLegado.map((it) => (
              <div key={it.id} className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-ambar-50 px-3 py-2 text-xs text-ambar-800 ring-1 ring-ambar-200">
                <span><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />"{it.insumo?.nome}" é componente de embalagem na ficha — vale para todos os canais.</span>
                <Button variante="contorno" tamanho="sm" onClick={() => { setMoverItem(it); setMoverCanais([]) }}>Mover p/ Outros custos</Button>
              </div>
            ))}
            {ultimoMovido && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-verde-50 px-3 py-2 text-xs text-verde-800 ring-1 ring-verde-200">
                <span>"{ultimoMovido.item.insumo?.nome}" movido da ficha para Outros custos.</span>
                <Button variante="fantasma" tamanho="sm" onClick={desfazerMovido}>Desfazer</Button>
              </div>
            )}

            {(outrosCustos ?? []).length > 0 && (
              <div className="mb-3 space-y-1.5">
                {outrosCustos!.map((oc) => {
                  const custo = custoOutro(oc)
                  const canaisOc = (oc.canais ?? []) as { canal_id: string }[]
                  const nomesCanais = canaisOc.length > 0
                    ? canaisOc.map((x) => canais?.find((c) => c.id === x.canal_id)?.nome ?? x.canal_id.slice(0, 8)).join(', ')
                    : 'Todos'
                  const dupFicha = oc.insumo_id && ordenados.some((it) => it.insumo_id === oc.insumo_id && (it.canal_id == null || canaisOc.some((x) => x.canal_id === it.canal_id)))
                  return (
                    <div key={oc.id} className="flex items-center gap-3 rounded-xl border border-white/50 bg-white/50 px-3 py-2.5 shadow-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-verde-950">{oc.nome}</p>
                        <p className="text-[11px] text-slate-500">
                          {oc.insumo_id ? `insumo ×${numero(oc.quantidade ?? 1)}` : 'valor fixo/unid.'} · canais: {nomesCanais}
                          {dupFicha && <span className="ml-1 font-medium text-ambar-600" title="Também está na ficha — o motor conta uma vez">· duplicado na ficha</span>}
                        </p>
                      </div>
                      <Badge tom="padrao">{oc.categoria}</Badge>
                      <span className={`w-20 text-right text-sm font-semibold tnum ${custo <= 0 ? 'text-ambar-600' : ''}`} title={custo <= 0 ? 'Sem custo — deixa o produto como "Dados incompletos"' : undefined}>
                        {moeda(custo)}
                      </span>
                      <Button variante="ghost" tamanho="sm" onClick={() => removerOutro.mutate(oc.id)}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/30 p-4 space-y-3">
              <p className="text-sm font-medium text-slate-700">Adicionar outro custo</p>
              <div className="flex flex-wrap gap-1.5">
                {[['Embalagem delivery', 'embalagem'], ['Embalagem para viagem', 'embalagem'], ['Caixa de pizza', 'embalagem'], ['Talheres descartáveis', 'descartavel'], ['Guardanapo', 'descartavel'], ['Sacola', 'embalagem']].map(([n, cat]) => (
                  <button
                    key={n}
                    type="button"
                    className="rounded-full bg-white/60 px-2.5 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200 hover:bg-white"
                    onClick={() => setNovoOutro({ ...novoOutro, nome: n, categoria: cat })}
                  >{n}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label className="text-xs">Nome</Label><Input value={novoOutro.nome} onChange={(e) => setNovoOutro({ ...novoOutro, nome: e.target.value })} placeholder="Ex.: Embalagem delivery" /></div>
                <div className="space-y-1"><Label className="text-xs">Categoria</Label>
                  <Select value={novoOutro.categoria} onChange={(e) => setNovoOutro({ ...novoOutro, categoria: e.target.value })}>
                    <option value="embalagem">Embalagem</option>
                    <option value="descartavel">Descartável</option>
                    <option value="brinde">Brinde</option>
                    <option value="outro">Outro</option>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1"><Label className="text-xs">Forma do custo</Label>
                  <Select value={novoOutro.modo} onChange={(e) => setNovoOutro({ ...novoOutro, modo: e.target.value as 'insumo' | 'valor' })}>
                    <option value="insumo">Insumo vinculado + quantidade</option>
                    <option value="valor">Valor fixo R$/unidade</option>
                  </Select>
                </div>
                {novoOutro.modo === 'insumo' ? (
                  <>
                    <div className="space-y-1"><Label className="text-xs">Insumo</Label>
                      <Select value={novoOutro.insumo_id} onChange={(e) => setNovoOutro({ ...novoOutro, insumo_id: e.target.value })}>
                        <option value="">Selecione…</option>
                        {insumos?.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1"><Label className="text-xs">Quantidade</Label><Input inputMode="decimal" value={novoOutro.quantidade} onChange={(e) => setNovoOutro({ ...novoOutro, quantidade: e.target.value })} /></div>
                  </>
                ) : (
                  <div className="space-y-1"><Label className="text-xs">Valor por unidade (R$)</Label><Input inputMode="decimal" value={novoOutro.valor} onChange={(e) => setNovoOutro({ ...novoOutro, valor: e.target.value })} placeholder="0,30" /></div>
                )}
              </div>
              {(canais?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <Label className="text-xs">Canais em que se aplica (nenhum marcado = todos)</Label>
                  <div className="flex flex-wrap gap-3">
                    {canais!.map((c) => (
                      <label key={c.id} className="flex items-center gap-1.5 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={novoOutro.canais.includes(c.id)}
                          onChange={(e) => setNovoOutro({ ...novoOutro, canais: e.target.checked ? [...novoOutro.canais, c.id] : novoOutro.canais.filter((x) => x !== c.id) })}
                        />
                        {c.nome}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <AnimatedButton tamanho="sm" onClick={() => adicionarOutro.mutate()} disabled={adicionarOutro.isPending}>
                <Plus className="h-4 w-4" /> Adicionar outro custo
              </AnimatedButton>
            </div>
          </GlassCard>
        </div>

        <div>
          <GlassCard forte className="sticky top-24 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-verde-950">Painel de preço</h3>
              <Badge
                tom={statusReal === 'ok' ? 'verde' : statusReal === 'abaixo_minimo' || statusReal === 'inviavel' ? 'vermelho' : statusReal === 'sem_ficha' ? 'padrao' : 'ambar'}
                title={statusReal === 'dados_incompletos' ? 'Há itens da ficha sem custo — valores são estimativa' : undefined}
              >
                {statusLabel(statusReal).label}
              </Badge>
            </div>

            {/* seletor de canal */}
            {outrosCanais.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <CanalChip ativo={canalSel === null} onClick={() => { setCanalSel(null); setPrecoEdit(null); setDescontoSim(0) }}>Geral</CanalChip>
                {outrosCanais.map((r) => (
                  <CanalChip key={r.canal_id} ativo={canalSel === r.canal_id} onClick={() => { setCanalSel(r.canal_id); setPrecoEdit(null); setDescontoSim(0) }}>
                    {r.canal_nome}
                  </CanalChip>
                ))}
              </div>
            )}

            {incompleto && (
              <p className="rounded-xl bg-ambar-50 px-3 py-2 text-xs text-ambar-800 ring-1 ring-ambar-200">
                <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                {linha!.itens_sem_custo} item(ns) sem custo{semCustoNomes.length > 0 ? ` (${semCustoNomes.join(', ')})` : ''} — os valores abaixo são estimativa e o desconto máximo fica indisponível.
              </p>
            )}
            {linha?.outros_custos_dup && (
              <p className="rounded-xl bg-ambar-50 px-3 py-2 text-xs text-ambar-800 ring-1 ring-ambar-200">
                <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                Duplicidade: item de Outros custos também está na ficha — contado uma vez; remova uma das entradas.
              </p>
            )}
            {linha?.meta_inviavel && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
                Taxas + margens somam 100% ou mais neste canal — meta inviável. Revise taxas ou custos.
              </p>
            )}
            {linha?.rateio_fonte === 'provisorio' && (
              <p className="text-[11px] leading-snug text-slate-400" title="Sem cenário de referência, as despesas fixas são rateadas proporcionalmente ao preço de referência.">
                Rateio de despesas fixas <strong>provisório</strong> — em Projeção, marque um cenário como referência (★) e inclua este produto nele para validar as metas de {META_LUCRO_PADRAO}%/{MARGEM_MIN_PADRAO}% no mês.
              </p>
            )}

            {/* referências */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/40 p-3 ring-1 ring-white/50">
              <RefBox label={`Sugerido · ${META_LUCRO_PADRAO}%`} valor={linha?.p_sugerido ?? null} title="Menor preço que entrega a meta de lucro" destaque />
              <RefBox label={`Mínimo · ${MARGEM_MIN_PADRAO}%`} valor={linha?.p_min ?? null} title="Menor preço ainda saudável" />
              <RefBox label="Equilíbrio" valor={linha?.p_eq ?? null} title="Preço que empata custos e taxas" />
            </div>
            {linha?.p_sugerido != null && canalSel === null && (
              <Button
                variante="contorno"
                tamanho="sm"
                className="w-full"
                onClick={() => {
                  const aplicar = () => setPrecoEdit(linha.p_sugerido!.toFixed(2).replace('.', ','))
                  if (incompleto) {
                    setConfirmAcao({
                      titulo: 'Aplicar preço sugerido',
                      mensagem: `Dados incompletos: ${semCustoNomes.join(', ') || 'itens'} sem custo. O preço sugerido é estimativa e pode estar abaixo do custo real. Aplicar mesmo assim?`,
                      acao: aplicar,
                    })
                    return
                  }
                  aplicar()
                }}
              >
                Aplicar sugerido ({moeda(linha.p_sugerido)}){incompleto ? ' — estimativa' : ''}
              </Button>
            )}

            {/* preço praticado do canal */}
            <div className="space-y-2 border-t border-slate-200/60 pt-3">
              <Label className="text-xs text-slate-500">
                Preço praticado{linha?.canal_nome ? ` — ${linha.canal_nome}` : ' (base)'} (R$)
              </Label>
              <div className="flex gap-2">
                <Input
                  inputMode="decimal"
                  value={precoEdit ?? (precoPraticadoCanal > 0 ? precoPraticadoCanal.toFixed(2).replace('.', ',') : '')}
                  onChange={(e) => setPrecoEdit(e.target.value)}
                  placeholder="0,00"
                  className="h-9 bg-white/70"
                />
                <AnimatedButton
                  tamanho="sm"
                  disabled={salvarPreco.isPending || salvarPrecoCanal.isPending}
                  onClick={() => {
                    if (canalSel) salvarPrecoCanal.mutate({ canalId: canalSel, valor: precoEdit ?? '' })
                    else salvarPreco.mutate(precoEdit ? parseMoedaBR(precoEdit) : null)
                  }}
                >
                  Salvar
                </AnimatedButton>
              </div>
              {canalSel && <p className="text-[10px] text-slate-400">Preço próprio deste canal — apagar o campo volta ao preço base ({moeda(linha?.preco_base ?? 0)}).</p>}
            </div>

            {/* indicadores */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-slate-200/60 pt-3">
              <Linha label="CMV" title="Custo direto / preço" valor={res?.cmvPct != null ? percentual(res.cmvPct) : '—'} />
              <Linha label="Markup ref." title="Sugerido / custo direto" valor={linha?.p_sugerido != null && (linha.c_direto ?? 0) > 0 ? `${(linha.p_sugerido / linha.c_direto!).toFixed(2)}×` : '—'} />
              <Linha label="Markup prat." title="Praticado / custo direto" valor={res?.markupPraticado != null ? `${res.markupPraticado.toFixed(2)}×` : '—'} />
              <Linha label="Margem contrib." title="Preço − custo direto − variáveis" valor={res ? `${moeda(res.mc)} · ${res.mcPct != null ? percentual(res.mcPct) : '—'}` : '—'} />
              <Linha label="Lucro estimado" title="Margem de contribuição − fixas rateadas" valor={res ? `${moeda(res.lucroEstimado)} · ${res.margemPct != null ? percentual(res.margemPct) : '—'}` : '—'} destaque />
              <Linha label="Custo c/ DV+DF" title="Custo total estimado no preço praticado" valor={res ? moeda(res.custoTotal) : '—'} />
              <Linha
                label="PE item (unid./mês)"
                title="Ponto de equilíbrio mensal do item: despesas fixas atribuídas no cenário ÷ margem de contribuição unitária"
                valor={
                  incompleto ? 'indisponível'
                  : res && res.mc <= 0 ? 'inviável (MC ≤ 0)'
                  : linha?.pe_unidades_mes != null ? `${numero(linha.pe_unidades_mes)}${linha.rateio_fonte === 'provisorio' ? '*' : ''}`
                  : '—'
                }
              />
            </div>
            {linha?.rateio_fonte === 'provisorio' && linha?.pe_unidades_mes != null && (
              <p className="text-[10px] text-slate-400">* Estimativa provisória — sem cenário de referência o rateio usa faturamento ÷ preço.</p>
            )}

            {/* composição do preço */}
            {comp && (
              <div className="space-y-2 border-t border-slate-200/60 pt-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-500">Composição do preço</p>
                  <div className="flex gap-1">
                    {(['praticado', 'sugerido', 'minimo', 'equilibrio'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCompSel(k)}
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-medium transition ${compSel === k ? 'bg-verde-800 text-white' : 'bg-white/50 text-slate-500 hover:bg-white/80'}`}
                      >
                        {{ praticado: 'Praticado', sugerido: 'Sugerido', minimo: 'Mínimo', equilibrio: 'Equilíbrio' }[k]}
                      </button>
                    ))}
                  </div>
                </div>
                {precoComp != null && precoComp > 0 ? (
                  <>
                    {(() => {
                      const base = comp.lucroEstimado >= 0 ? precoComp : comp.custoTotal
                      const seg = (v: number) => `${(v / base) * 100}%`
                      return (
                        <div className="flex h-3.5 w-full overflow-hidden rounded-full ring-1 ring-slate-200">
                          <div className="bg-verde-800" style={{ width: seg(comp.ingredientes) }} title="Ingredientes" />
                          <div className="bg-slate-400" style={{ width: seg(comp.fixas) }} title="Fixas" />
                          <div className="bg-sky-400" style={{ width: seg(comp.variaveisUnit + comp.porPedido) }} title="Variáveis por unidade/pedido" />
                          <div className="bg-ambar-400" style={{ width: seg(comp.variaveisPct) }} title="Variáveis %" />
                          <div className="bg-red-400" style={{ width: seg(comp.taxasCanal) }} title="Taxas do canal" />
                          {comp.lucroEstimado >= 0 && <div className="bg-verde-500" style={{ width: seg(comp.lucroEstimado) }} title="Lucro estimado" />}
                        </div>
                      )
                    })()}
                    {comp.lucroEstimado < 0 && (
                      <p className="text-[11px] text-red-600">Prejuízo de {moeda(Math.abs(comp.lucroEstimado))} no preço exibido — a barra mostra a proporção dos custos.</p>
                    )}
                    <div className="space-y-1 text-xs">
                      <Linha label="Ingredientes" valor={moeda(comp.ingredientes)} />
                      <Linha label="Despesas fixas atribuídas" valor={moeda(comp.fixas)} />
                      {(comp.variaveisUnit > 0 || comp.porPedido > 0) && <Linha label="Variáveis por unidade/pedido" valor={moeda(comp.variaveisUnit + comp.porPedido)} />}
                      <Linha label={`Variáveis gerais (${percentual((linha?.v ?? 0) * 100)})`} valor={moeda(comp.variaveisPct)} />
                      {comp.taxasCanal > 0 && <Linha label={`Taxas do canal (${percentual((linha?.t ?? 0) * 100)})`} valor={moeda(comp.taxasCanal)} />}
                      <Linha label="Custo total estimado" valor={moeda(comp.custoTotal)} />
                      <Linha label="Lucro estimado" valor={moeda(comp.lucroEstimado)} destaque={comp.lucroEstimado >= 0} />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">Sem preço {compSel === 'praticado' ? 'praticado' : 'de referência'} para compor.</p>
                )}
              </div>
            )}

            {/* limites de desconto */}
            <div className="space-y-1.5 border-t border-slate-200/60 pt-3">
              <Linha label={`Desconto p/ manter ${META_LUCRO_PADRAO}%`} title="Desconto máximo preservando o preço sugerido" valor={descBloqueado ? 'indisponível' : dMeta != null ? percentual(dMeta) : '—'} />
              <Linha label={`Desconto p/ manter ${MARGEM_MIN_PADRAO}%`} title="Desconto máximo preservando o preço mínimo" valor={descBloqueado ? 'indisponível' : dMin != null ? percentual(dMin) : '—'} />
              {descBloqueado && (
                <p className="text-[11px] text-ambar-700">Indisponível até completar os custos — desconto calculado com dado faltando seria enganoso.</p>
              )}
              {dMeta === 0 && dMin === 0 && precoPraticado > 0 && !incompleto && (
                <p className="text-[11px] text-red-600">Preço já abaixo dos limites — desconto máximo é 0%.</p>
              )}
            </div>

            {/* simulador de desconto */}
            {precoPraticado > 0 && (
              <div className="space-y-2 rounded-2xl bg-white/40 p-3 ring-1 ring-white/50">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Simular desconto{linha?.canal_nome ? ` em ${linha.canal_nome}` : ''}</span>
                  <span className="font-bold text-ambar-600 tnum">-{descontoSim}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={descontoSim}
                  onChange={(e) => setDescontoSim(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
                {descontoSim > 0 && resSim && (
                  <div className="space-y-1 text-xs">
                    <Linha label="Preço com desconto" valor={moeda(precoSim)} />
                    <Linha
                      label="Lucro estimado"
                      valor={`${moeda(resSim.lucroEstimado)} · ${resSim.margemPct != null ? percentual(resSim.margemPct) : '—'} · ${
                        resSim.margemPct == null ? '—'
                        : resSim.margemPct >= META_LUCRO_PADRAO ? 'metas atingidas'
                        : resSim.margemPct >= MARGEM_MIN_PADRAO ? 'acima do mínimo, abaixo da meta'
                        : resSim.lucroEstimado >= 0 ? 'margem insuficiente'
                        : resSim.mc > 0 ? 'negativo após rateio'
                        : 'contribuição não positiva'
                      }`}
                    />
                    {linha?.p_min != null && precoSim < linha.p_min && (
                      <p className="text-[11px] text-red-600">Abaixo do mínimo saudável ({moeda(linha.p_min)}).</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* comparativo por canal — sugerido/mínimo/praticado/lucro/estado */}
            {outrosCanais.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-200/60 pt-3">
                <p className="text-xs font-medium text-slate-500">Preço por canal</p>
                {outrosCanais.map((r) => {
                  const editando = editCanalPreco?.canalId === r.canal_id
                  const resC = resultadoNoPreco(
                    { c: r.c_direto ?? 0, f: r.f_unitaria ?? 0, fPct: r.fixa_pct ?? null, u: r.u_unidade ?? 0, k: r.k_unidade ?? 0, vPct: (r.v ?? 0) * 100, tPct: (r.t ?? 0) * 100 },
                    r.preco_praticado ?? 0,
                  )
                  const estC = statusProdutoV2({
                    qtdItens: r.qtd_itens ?? 0,
                    itensSemCusto: r.itens_sem_custo ?? 0,
                    precoPraticado: r.preco_praticado,
                    pMeta: r.p_meta, pMin: r.p_min,
                    metaInviavel: r.meta_inviavel ?? false,
                    configInvalida: r.config_invalida ?? false,
                  })
                  const sel = canalSel === r.canal_id
                  const vendeC = r.vende !== false
                  return (
                    <div
                      key={r.canal_id}
                      className={`rounded-xl border px-3 py-2 text-sm transition ${sel ? 'border-verde-600/50 bg-verde-800 text-white' : 'border-white/50 bg-white/40 text-slate-700'} ${vendeC ? '' : 'opacity-60'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button type="button" className="flex items-center gap-1.5 text-xs font-medium" onClick={() => { setCanalSel(sel ? null : r.canal_id); setPrecoEdit(null); setDescontoSim(0) }}>
                          {!vendeC ? <Ban className={`h-3.5 w-3.5 ${sel ? 'text-ambar-300' : 'text-slate-400'}`} />
                            : estC === 'ok' ? <CheckCircle2 className={`h-3.5 w-3.5 ${sel ? 'text-ambar-300' : 'text-verde-600'}`} />
                            : (estC === 'abaixo_minimo' || estC === 'inviavel') ? <XCircle className={`h-3.5 w-3.5 ${sel ? 'text-ambar-300' : 'text-red-500'}`} />
                            : <AlertTriangle className={`h-3.5 w-3.5 ${sel ? 'text-ambar-300' : 'text-ambar-500'}`} />}
                          {r.canal_nome}
                        </button>
                        <div className="flex items-center gap-1.5">
                          {vendeC && (editando ? (
                            <Input
                              className={`h-7 w-28 px-2 text-right text-sm ${sel ? 'bg-white text-slate-800' : ''}`}
                              inputMode="decimal"
                              autoFocus
                              value={editCanalPreco.valor}
                              onChange={(e) => setEditCanalPreco({ canalId: r.canal_id!, valor: mascaraMoeda(e.target.value) })}
                              onBlur={() => salvarPrecoCanal.mutate(editCanalPreco)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarPrecoCanal.mutate(editCanalPreco)
                                if (e.key === 'Escape') setEditCanalPreco(null)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="group inline-flex items-center gap-1.5 rounded px-1 py-0.5"
                              title="Preço praticado — clique para editar"
                              onClick={() => setEditCanalPreco({ canalId: r.canal_id!, valor: r.preco_canal_definido != null ? moeda(r.preco_canal_definido) : '' })}
                            >
                              <span className={`font-semibold tnum ${r.preco_canal_definido != null ? (sel ? 'text-ambar-300' : 'text-amber-700') : ''}`}>
                                {r.preco_praticado != null ? moeda(r.preco_praticado) : '—'}
                              </span>
                              <Pencil className={`h-3 w-3 ${sel ? 'text-white/60 group-hover:text-white' : 'text-slate-400 group-hover:text-slate-600'}`} />
                            </button>
                          ))}
                          <button
                            type="button"
                            title={vendeC ? 'Vendido neste canal — clique para bloquear' : 'Não vendido neste canal — clique para liberar'}
                            disabled={salvarVende.isPending}
                            onClick={() => salvarVende.mutate({ canalId: r.canal_id!, vende: !vendeC })}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 transition ${vendeC
                              ? sel ? 'bg-white/10 text-white/80 ring-white/30 hover:bg-white/20' : 'bg-verde-50 text-verde-800 ring-verde-200 hover:bg-verde-100'
                              : sel ? 'bg-white/10 text-ambar-300 ring-ambar-300/40 hover:bg-white/20' : 'bg-slate-100 text-slate-500 ring-slate-200 hover:bg-slate-200'}`}
                          >
                            {vendeC ? 'vende' : 'não vende'}
                          </button>
                        </div>
                      </div>
                      {vendeC ? (
                        <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] tnum ${sel ? 'text-white/80' : 'text-slate-500'}`}>
                          <span title="Preço sugerido (meta 20%)">Sug {r.p_sugerido != null ? moeda(r.p_sugerido) : '—'}</span>
                          <span title="Preço mínimo (12%)">Mín {r.p_min != null ? moeda(r.p_min) : '—'}</span>
                          <span title="Lucro estimado no preço praticado">
                            Lucro {resC.lucroEstimado != null ? `${moeda(resC.lucroEstimado)} · ${resC.margemPct != null ? percentual(resC.margemPct) : '—'}` : '—'}
                          </span>
                          <span className={
                            estC === 'ok' ? (sel ? 'text-ambar-300' : 'text-verde-700')
                            : estC === 'abaixo_minimo' || estC === 'inviavel' ? (sel ? 'text-ambar-300' : 'text-red-600')
                            : (sel ? 'text-white/70' : 'text-ambar-600')
                          }>
                            {statusLabel(estC).label}
                          </span>
                        </div>
                      ) : (
                        <p className={`mt-1 text-[10px] ${sel ? 'text-white/70' : 'text-slate-400'}`}>Não vendido neste canal — fora do cardápio e das projeções dele.</p>
                      )}
                    </div>
                  )
                })}
                <p className="text-[10px] text-slate-400">Âmbar = preço definido por você; padrão = preço base. Sug/Mín = referências do motor para o canal. "vende" liga/desliga a venda no canal.</p>
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      {/* diálogo de migração assistida ficha → Outros custos */}
      <Dialog open={moverItem != null} onOpenChange={(o) => { if (!o) setMoverItem(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Mover "{moverItem?.insumo?.nome}" para Outros custos</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-xs leading-snug text-slate-600">
              O item sairá da ficha técnica e passará a contar <strong>apenas nos canais marcados</strong>.
              Custo por unidade: <strong>{moverItem ? moeda(custoItem(moverItem)) : '—'}</strong>.
              Sem marcação = todos os canais.
            </p>
            <div className="space-y-1.5">
              {canais?.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={moverCanais.includes(c.id)}
                    onChange={(e) => setMoverCanais(e.target.checked ? [...moverCanais, c.id] : moverCanais.filter((x) => x !== c.id))}
                  />
                  {c.nome}
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">A operação é reversível pelo botão "Desfazer" exibido em Outros custos.</p>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setMoverItem(null)}>Cancelar</Button>
            <Button
              variante="primario"
              disabled={moverParaOutros.isPending}
              onClick={() => moverItem && moverParaOutros.mutate({ item: moverItem, canaisAlvo: moverCanais })}
            >
              {moverParaOutros.isPending ? 'Movendo…' : 'Confirmar movimentação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        aberto={confirmAcao != null}
        titulo={confirmAcao?.titulo ?? ''}
        mensagem={confirmAcao?.mensagem ?? ''}
        tom="perigo"
        confirmar="Confirmar"
        onCancelar={() => setConfirmAcao(null)}
        onConfirmar={() => { confirmAcao?.acao(); setConfirmAcao(null) }}
      />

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

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar produto</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={formEdit.nome} onChange={(e) => setFormEdit({ ...formEdit, nome: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Categoria</Label>
                <SelectCategoria tipo="produto" value={formEdit.categoria_id} onChange={(v) => setFormEdit({ ...formEdit, categoria_id: v })} />
              </div>
              <div className="space-y-1.5"><Label>Rendimento (porções)</Label><Input inputMode="decimal" value={formEdit.rendimento_porcoes} onChange={(e) => setFormEdit({ ...formEdit, rendimento_porcoes: e.target.value })} /></div>
            </div>
            <div className="space-y-1.5"><Label>Descrição</Label><Textarea rows={3} value={formEdit.descricao} onChange={(e) => setFormEdit({ ...formEdit, descricao: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={formEdit.ativo}
                onChange={(e) => setFormEdit({ ...formEdit, ativo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-verde-700"
              />
              Ativo (desmarcar remove o produto das listas de venda)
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
    </div>
  )
}

function Linha({ label, valor, destaque, title }: { label: string; valor: string; destaque?: boolean; title?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm" title={title}>
      <span className="text-slate-500">{label}</span>
      <span className={destaque ? 'font-bold text-verde-800 text-base' : 'font-medium text-slate-800 tnum'}>{valor}</span>
    </div>
  )
}

function CanalChip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
        ativo ? 'bg-verde-800 text-white shadow-sm' : 'bg-white/50 text-slate-600 ring-1 ring-white/60 hover:bg-white/80'
      }`}
    >
      {children}
    </button>
  )
}

function RefBox({ label, valor, title, destaque }: { label: string; valor: number | null; title?: string; destaque?: boolean }) {
  return (
    <div className="text-center" title={title}>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`tnum text-sm font-bold ${destaque ? 'text-verde-800' : 'text-slate-700'}`}>{valor != null ? moeda(valor) : '—'}</p>
    </div>
  )
}
