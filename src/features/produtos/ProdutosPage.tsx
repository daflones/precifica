import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { UtensilsCrossed, Plus, Trash2, ArrowLeft, Upload } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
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
type Categoria = Database['precifica']['Tables']['categorias']['Row']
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
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ nome: '', categoria_id: '', descricao: '', rendimento_porcoes: '1', preco_praticado: '' })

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

  const { data: categorias } = useQuery({
    queryKey: ['categorias-produto', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('categorias').select('id, nome').eq('restaurante_id', restaurante!.id).eq('tipo', 'produto').order('ordem')
      return (data ?? []) as Pick<Categoria, 'id' | 'nome'>[]
    },
  })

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

  const grupos = useMemo(() => {
    const map = new Map<string, { nome: string; itens: ProdutoView[] }>()
    for (const p of produtos ?? []) {
      const catNome = categorias?.find((c) => c.id === p.categoria_id)?.nome ?? 'Sem categoria'
      const key = p.categoria_id ?? 'sem'
      if (!map.has(key)) map.set(key, { nome: catNome, itens: [] })
      map.get(key)!.itens.push(p)
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome))
  }, [produtos, categorias])

  return (
    <div className="space-y-6">
      <PageHeader titulo="Produtos" descricao="Cardápio com ficha técnica e precificação" icon={UtensilsCrossed} acaoLabel="Novo produto" onAcao={() => setDialogOpen(true)} />

      {isLoading ? (
        <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />
      ) : grupos.length > 0 ? (
        grupos.map((g) => (
          <Card key={g.nome}>
            <CardHeader><CardTitle className="text-base">{g.nome}</CardTitle></CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>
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
              <Select value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}>
                <option value="">—</option>
                {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Select>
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
  const [precoEdit, setPrecoEdit] = useState<string | null>(null)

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
      const { data } = await supabase.from('vw_pre_paros_custo' as never).select('pre_preparo_id, custo_unitario, rendimento_qtd, unidade_rendimento').eq('restaurante_id', restaurante!.id) as unknown as { data: any[] }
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

  if (!produto || !calculo) return <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />
  const statusReal = (itens?.length ?? 0) === 0 ? 'sem_ficha' : statusProduto({
    qtdItens: itens?.length ?? 0,
    precoPraticado: produto.preco_praticado,
    lucroLiquidoPct: calculo.lucroPctReal,
    lucroPctMeta: calculo.lucroPct,
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/produtos')}><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        <Button variante="contorno" tamanho="sm" onClick={() => navigate('/importacoes?tipo=ficha_produto')}><Upload className="h-4 w-4" /> Importar ficha</Button>
      </div>
      <PageHeader titulo={produto.nome} descricao={produto.descricao ?? `Rendimento: ${numero(produto.rendimento_porcoes)} porções`} icon={UtensilsCrossed} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader><CardTitle>Ficha técnica</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {itens && itens.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ingrediente</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Quantidade</TableHead>
                      <TableHead>Custo</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itens.map((item: any) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.insumo?.nome ?? item.pp?.nome ?? '—'}</TableCell>
                        <TableCell><Badge tom={item.insumo_id ? 'verde' : 'ambar'}>{item.insumo_id ? 'Insumo' : 'Pré-preparo'}</Badge></TableCell>
                        <TableCell>{numero(item.quantidade)} {item.insumo?.unidade_uso ?? item.pp?.unidade_rendimento ?? ''}</TableCell>
                        <TableCell>{moeda(custoItem(item))}</TableCell>
                        <TableCell className="text-right">
                          <Button variante="fantasma" tamanho="sm" onClick={() => remover.mutate(item.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-slate-500 py-6 text-center">Ficha vazia — adicione ingredientes abaixo.</p>
              )}

              <div className="rounded-lg border border-dashed border-slate-300 p-4 space-y-3">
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
                      : prePreparos?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </Select>
                  <Input inputMode="decimal" placeholder="Qtd." value={novoItem.quantidade} onChange={(e) => setNovoItem({ ...novoItem, quantidade: e.target.value })} />
                </div>
                <Button variante="primario" tamanho="sm" onClick={() => adicionar.mutate()} disabled={adicionar.isPending}>
                  <Plus className="h-4 w-4" /> Adicionar
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div>
          <Card className="sticky top-6">
            <CardHeader><CardTitle>Painel de preço</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Linha label="Custo da porção" valor={moeda(calculo.porcao)} />
              <Linha label="Custo total da ficha" valor={moeda(calculo.custoTotal)} />
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <Linha label="DV% + DF% + meta lucro" valor={percentual(calculo.soma)} />
                <Linha label="Preço sugerido" valor={calculo.precoS ? moeda(calculo.precoS) : '—'} destaque />
                <Linha label="Markup" valor={calculo.mk ? `${calculo.mk.toFixed(2)}×` : '—'} />
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <Label className="text-xs text-slate-500">Preço praticado (R$)</Label>
                <div className="flex gap-2">
                  <Input
                    inputMode="decimal"
                    value={precoEdit ?? (produto.preco_praticado?.toString() ?? '')}
                    onChange={(e) => setPrecoEdit(e.target.value)}
                    placeholder="0,00"
                    className="h-9"
                  />
                  <Button variante="primario" tamanho="sm" onClick={() => salvarPreco.mutate(precoEdit ? parseMoedaBR(precoEdit) : null)} disabled={salvarPreco.isPending}>
                    Aplicar
                  </Button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2 text-sm">
                <Linha label="CMV" valor={calculo.cmv != null ? percentual(calculo.cmv) : '—'} />
                <Linha label="Margem de contribuição" valor={calculo.mcPct != null ? percentual(calculo.mcPct) : '—'} />
                <Linha label="Lucro líquido" valor={calculo.lucroPctReal != null ? percentual(calculo.lucroPctReal) : '—'} />
                <Linha label="Desconto máx. seguro" valor={calculo.descontoMax != null ? percentual(calculo.descontoMax) : '—'} />
              </div>

              {calculo.canais.length > 0 && (
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <p className="text-xs font-medium text-slate-500">Preço por canal</p>
                  {calculo.canais.map((c) => (
                    <Linha key={c.nome} label={c.nome} valor={c.preco ? moeda(c.preco) : '—'} />
                  ))}
                </div>
              )}

              <Badge tom={statusReal === 'ok' ? 'verde' : statusReal === 'abaixo_meta' ? 'vermelho' : statusReal === 'sem_preco' ? 'ambar' : 'padrao'} className="w-full justify-center">
                {statusLabel(statusReal).label}
              </Badge>
            </CardContent>
          </Card>
        </div>
      </div>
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
