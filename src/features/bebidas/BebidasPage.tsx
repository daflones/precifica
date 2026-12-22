import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CupSoda, Plus, Trash2, Upload, Pencil, CheckCircle2, XCircle, Check, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { GlassCard, SegmentedTabs, AnimatedButton } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { SelectCategoria, useCategorias } from '@/components/SelectCategoria'
import { AbasProdutos } from '@/features/produtos/AbasProdutos'
import { statusLabel, type ProdutoView } from '@/features/produtos/ProdutosPage'
import { moeda, percentual, parseMoedaBR, erroAmigavel, capitalizar } from '@/lib/formatadores'

/** Bebidas = produtos de venda direta (ficha técnica opcional) */
export function BebidasPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [filtro, setFiltro] = useState('todas')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [importarOpen, setImportarOpen] = useState(false)
  const [listaTexto, setListaTexto] = useState('')
  const [listaCategoriaId, setListaCategoriaId] = useState('')
  const [editPreco, setEditPreco] = useState<{ id: string; valor: string } | null>(null)
  const [editCusto, setEditCusto] = useState<{ id: string; valor: string } | null>(null)
  const [modoPrecos, setModoPrecos] = useState(false)
  const [precosMap, setPrecosMap] = useState<Record<string, string>>({})
  const [custosMap, setCustosMap] = useState<Record<string, string>>({})
  const [confirmAcao, setConfirmAcao] = useState<{ titulo: string; mensagem: string; acao: () => void } | null>(null)
  const [form, setForm] = useState({ nome: '', categoria_id: '', preco_praticado: '', custo: '' })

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

  const bebidas = useMemo(() => (produtos ?? []).filter((p) => p.tipo === 'bebida'), [produtos])

  const filtradas = useMemo(
    () => filtro === 'sem_custo' ? bebidas.filter((p) => p.status === 'sem_custo')
      : filtro === 'sem_preco' ? bebidas.filter((p) => !p.preco_praticado) : bebidas,
    [bebidas, filtro],
  )

  const grupos = useMemo(() => {
    const map = new Map<string, { nome: string; itens: ProdutoView[] }>()
    for (const p of filtradas) {
      const catNome = categorias?.find((c) => c.id === p.categoria_id)?.nome ?? 'Sem categoria'
      const key = p.categoria_id ?? 'sem'
      if (!map.has(key)) map.set(key, { nome: catNome, itens: [] })
      map.get(key)!.itens.push(p)
    }
    for (const g of map.values()) g.itens.sort((a, b) => Number(b.ativo) - Number(a.ativo))
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome))
  }, [filtradas, categorias])

  const salvarPreco = useMutation({
    mutationFn: async ({ produtoId, valor }: { produtoId: string; valor: string }) => {
      const { error } = await supabase
        .from('produtos')
        .update({ preco_praticado: valor.trim() === '' ? null : parseMoedaBR(valor) })
        .eq('id', produtoId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditPreco(null)
      toast.success('Preço praticado atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarCusto = useMutation({
    mutationFn: async ({ produtoId, valor }: { produtoId: string; valor: string }) => {
      const { error } = await supabase
        .from('produtos')
        .update({ custo_manual: valor.trim() === '' ? null : parseMoedaBR(valor) })
        .eq('id', produtoId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setEditCusto(null)
      toast.success('Custo atualizado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const iniciarEdicaoPrecos = () => {
    setEditPreco(null)
    setEditCusto(null)
    setPrecosMap(Object.fromEntries(
      bebidas.filter((p) => p.produto_id).map((p) => [p.produto_id!, p.preco_praticado != null ? String(p.preco_praticado).replace('.', ',') : '']),
    ))
    setCustosMap(Object.fromEntries(
      bebidas.filter((p) => p.produto_id).map((p) => [p.produto_id!, p.custo_manual != null ? String(p.custo_manual).replace('.', ',') : '']),
    ))
    setModoPrecos(true)
  }

  const salvarTodosPrecos = useMutation({
    mutationFn: async () => {
      const alterados = bebidas.filter((p) => {
        const id = p.produto_id!
        const novoPreco = (precosMap[id] ?? '').trim() === '' ? null : parseMoedaBR(precosMap[id])
        const novoCusto = (custosMap[id] ?? '').trim() === '' ? null : parseMoedaBR(custosMap[id])
        return novoPreco !== (p.preco_praticado ?? null) || novoCusto !== (p.custo_manual ?? null)
      })
      const resultados = await Promise.all(alterados.map((p) => {
        const id = p.produto_id!
        return supabase
          .from('produtos')
          .update({
            preco_praticado: (precosMap[id] ?? '').trim() === '' ? null : parseMoedaBR(precosMap[id]),
            custo_manual: (custosMap[id] ?? '').trim() === '' ? null : parseMoedaBR(custosMap[id]),
          })
          .eq('id', id)
      }))
      const erro = resultados.find((r) => r.error)?.error
      if (erro) throw erro
      return alterados.length
    },
    onSuccess: (n) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      setModoPrecos(false)
      setPrecosMap({})
      setCustosMap({})
      toast.success(n > 0 ? `${n} bebida(s) atualizada(s)` : 'Nenhum valor alterado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const aplicarSugerido = (p: ProdutoView) => {
    if (p.preco_sugerido == null) return
    const aplicar = () => salvarPreco.mutate({ produtoId: p.produto_id!, valor: String(p.preco_sugerido).replace('.', ',') })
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

  const criar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('produtos').insert({
        restaurante_id: restaurante!.id,
        nome: capitalizar(form.nome),
        categoria_id: form.categoria_id || null,
        rendimento_porcoes: 1,
        preco_praticado: form.preco_praticado ? parseMoedaBR(form.preco_praticado) : null,
        custo_manual: form.custo ? parseMoedaBR(form.custo) : null,
        tipo: 'bebida',
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success('Bebida criada')
      setDialogOpen(false)
      setForm({ nome: '', categoria_id: '', preco_praticado: '', custo: '' })
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const linhasImportar = useMemo(() => listaTexto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((linha) => {
      let partes = linha.split(/[;\t]/)
      if (partes.length === 1) {
        const m = linha.match(/^(.*\S)\s*[-–:=]\s*(\d[\d.,]*)$/)
        partes = m ? [m[1], m[2]] : [linha]
      }
      const preco = partes[1] ? parseMoedaBR(partes[1].replace(/[^\d,.-]/g, '')) : null
      return { nome: capitalizar(partes[0].trim()), preco }
    })
    .filter((l) => l.nome), [listaTexto])

  const importarLista = useMutation({
    mutationFn: async () => {
      const existentes = new Set((produtos ?? []).map((p) => (p.nome ?? '').trim().toLowerCase()))
      const vistos = new Set<string>()
      const novos = linhasImportar.filter((l) => {
        const k = l.nome.toLowerCase()
        if (existentes.has(k) || vistos.has(k)) return false
        vistos.add(k)
        return true
      })
      const pulados = linhasImportar.length - novos.length
      if (novos.length === 0) return { criados: 0, pulados }
      const { error } = await supabase.from('produtos').insert(novos.map((l) => ({
        restaurante_id: restaurante!.id,
        nome: l.nome,
        categoria_id: listaCategoriaId || null,
        rendimento_porcoes: 1,
        preco_praticado: l.preco,
        tipo: 'bebida',
      })))
      if (error) throw error
      return { criados: novos.length, pulados }
    },
    onSuccess: ({ criados, pulados }) => {
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success(pulados ? `${criados} bebida(s) criada(s) — ${pulados} ignorada(s) (duplicada)` : `${criados} bebida(s) criada(s)`)
      setImportarOpen(false)
      setListaTexto('')
      setListaCategoriaId('')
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
      toast.success(p.ativo === false ? 'Bebida reativada' : 'Bebida desativada — some dos canais e projeções')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluirBebida = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('produtos').delete().eq('id', id)
      if (!error) return 'excluido'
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
        ? 'Bebida em uso em vendas — foi desativada em vez de excluída'
        : 'Bebida excluída')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  return (
    <div className="space-y-6">
      <AbasProdutos atual="bebida" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          idGrupo="bebidas-status"
          valor={filtro}
          onChange={setFiltro}
          segmentos={[
            { valor: 'todas', rotulo: 'Todas', contador: bebidas.length },
            { valor: 'sem_custo', rotulo: 'Sem custo', contador: bebidas.filter((p) => p.status === 'sem_custo').length },
            { valor: 'sem_preco', rotulo: 'Sem preço', contador: bebidas.filter((p) => !p.preco_praticado).length },
          ]}
        />
        <div className="flex items-center gap-2">
          {modoPrecos ? (
            <>
              <AnimatedButton tamanho="sm" onClick={() => salvarTodosPrecos.mutate()} disabled={salvarTodosPrecos.isPending}>
                <Check className="h-4 w-4" /> {salvarTodosPrecos.isPending ? 'Salvando…' : 'Salvar tudo'}
              </AnimatedButton>
              <AnimatedButton variante="fantasma" tamanho="sm" onClick={() => { setModoPrecos(false); setPrecosMap({}); setCustosMap({}) }}>
                <X className="h-4 w-4" /> Cancelar
              </AnimatedButton>
            </>
          ) : (
            <AnimatedButton variante="secundario" tamanho="sm" onClick={iniciarEdicaoPrecos}>
              <Pencil className="h-4 w-4" /> Editar valores
            </AnimatedButton>
          )}
          <AnimatedButton variante="secundario" tamanho="sm" onClick={() => setImportarOpen(true)}>
            <Upload className="h-4 w-4" /> Importar lista
          </AnimatedButton>
          <AnimatedButton tamanho="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" /> Nova bebida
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
                    <TableHead>Bebida</TableHead>
                    <TableHead title="Custo por unidade — editável; se a bebida tiver ficha técnica, o custo vem da ficha">Custo</TableHead>
                    <TableHead title="Custo direto + despesas variáveis e fixas rateadas sobre o preço praticado">Custo final</TableHead>
                    <TableHead>Preço praticado</TableHead>
                    <TableHead>Preço sugerido</TableHead>
                    <TableHead title="Preço sugerido / custo direto">Markup</TableHead>
                    <TableHead title="Custo direto / preço praticado">CMV</TableHead>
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
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {modoPrecos ? (
                            (p.qtd_itens ?? 0) > 0 ? (
                              <span className="px-1 text-slate-400" title="Custo vem da ficha técnica">{p.custo_porcao != null ? moeda(p.custo_porcao) : '—'}</span>
                            ) : (
                              <Input
                                className="h-7 w-24 px-2 text-sm"
                                inputMode="decimal"
                                value={custosMap[p.produto_id!] ?? ''}
                                onChange={(e) => setCustosMap({ ...custosMap, [p.produto_id!]: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') salvarTodosPrecos.mutate()
                                }}
                              />
                            )
                          ) : (p.qtd_itens ?? 0) > 0 ? (
                            <span className="px-1 text-slate-600" title="Custo vem da ficha técnica — edite os ingredientes no detalhe">{p.custo_porcao != null ? moeda(p.custo_porcao) : '—'}</span>
                          ) : editCusto?.id === p.produto_id ? (
                            <Input
                              className="h-7 w-24 px-2 text-sm"
                              inputMode="decimal"
                              autoFocus
                              value={editCusto!.valor}
                              onChange={(e) => setEditCusto({ id: p.produto_id!, valor: e.target.value })}
                              onBlur={() => salvarCusto.mutate({ produtoId: p.produto_id!, valor: editCusto!.valor })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarCusto.mutate({ produtoId: p.produto_id!, valor: editCusto!.valor })
                                if (e.key === 'Escape') setEditCusto(null)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="group inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/60"
                              title="Clique para editar o custo por unidade"
                              onClick={() => setEditCusto({ id: p.produto_id!, valor: p.custo_manual != null ? String(p.custo_manual).replace('.', ',') : '' })}
                            >
                              {p.custo_manual != null ? moeda(p.custo_manual) : '—'}
                              <Pencil className="h-3 w-3 text-slate-300 opacity-0 transition group-hover:opacity-100" />
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="text-slate-600" title="Custo direto + variáveis + fixas no preço praticado">
                            {(p.custo_porcao ?? 0) > 0 && p.custo_final != null ? moeda(p.custo_final) : '—'}
                          </span>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {modoPrecos ? (
                            <Input
                              className="h-7 w-24 px-2 text-sm"
                              inputMode="decimal"
                              value={precosMap[p.produto_id!] ?? ''}
                              onChange={(e) => setPrecosMap({ ...precosMap, [p.produto_id!]: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarPreco.mutate({ produtoId: p.produto_id!, valor: precosMap[p.produto_id!] ?? '' })
                              }}
                            />
                          ) : editPreco?.id === p.produto_id ? (
                            <Input
                              className="h-7 w-24 px-2 text-sm"
                              inputMode="decimal"
                              autoFocus
                              value={editPreco!.valor}
                              onChange={(e) => setEditPreco({ id: p.produto_id!, valor: e.target.value })}
                              onBlur={() => salvarPreco.mutate({ produtoId: p.produto_id!, valor: editPreco!.valor })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') salvarPreco.mutate({ produtoId: p.produto_id!, valor: editPreco!.valor })
                                if (e.key === 'Escape') setEditPreco(null)
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="group inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/60"
                              title="Clique para editar o preço praticado"
                              onClick={() => setEditPreco({ id: p.produto_id!, valor: p.preco_praticado ? String(p.preco_praticado).replace('.', ',') : '' })}
                            >
                              {p.preco_praticado ? moeda(p.preco_praticado) : '—'}
                              <Pencil className="h-3 w-3 text-slate-300 opacity-0 transition group-hover:opacity-100" />
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-verde-800">{(p.custo_porcao ?? 0) > 0 && p.preco_sugerido != null ? moeda(p.preco_sugerido) : '—'}</span>
                            {(p.custo_porcao ?? 0) > 0 && p.preco_sugerido != null && (
                              <button
                                type="button"
                                className="rounded-md bg-verde-800/10 px-1.5 py-0.5 text-[10px] font-medium text-verde-800 ring-1 ring-verde-800/20 hover:bg-verde-800/20"
                                title={p.status === 'dados_incompletos' ? 'Aplicar como praticado — dados incompletos, pedirá confirmação' : 'Aplicar como preço praticado'}
                                onClick={(e) => { e.stopPropagation(); aplicarSugerido(p) }}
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
                              title={p.ativo === false ? 'Reativar bebida' : 'Desativar bebida'}
                              onClick={() => alternarAtivo.mutate(p)}
                            >
                              {p.ativo === false
                                ? <CheckCircle2 className="h-4 w-4 text-verde-700" />
                                : <XCircle className="h-4 w-4 text-slate-400" />}
                            </button>
                            <button
                              type="button"
                              className="rounded-md p-1 hover:bg-red-50"
                              title="Excluir bebida"
                              onClick={() => setConfirmAcao({
                                titulo: `Excluir "${p.nome}"?`,
                                mensagem: 'Se a bebida estiver em uso em vendas ou fichas, será apenas desativada.',
                                acao: () => excluirBebida.mutate(p.produto_id!),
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
        <EmptyState icon={CupSoda} titulo="Nenhuma bebida" descricao="Cadastre bebidas vendidas sem ficha técnica — refrigerante, suco de caixinha, água — ou importe uma lista." acaoLabel="Nova bebida" onAcao={() => setDialogOpen(true)} />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova bebida</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Refrigerante lata" /></div>
            <div className="space-y-1.5"><Label>Categoria</Label>
              <SelectCategoria tipo="produto" value={form.categoria_id} onChange={(v) => setForm({ ...form, categoria_id: v })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Custo por unidade (R$)</Label><Input inputMode="decimal" value={form.custo} onChange={(e) => setForm({ ...form, custo: e.target.value })} placeholder="0,00" /></div>
              <div className="space-y-1.5"><Label>Preço praticado (R$)</Label><Input inputMode="decimal" value={form.preco_praticado} onChange={(e) => setForm({ ...form, preco_praticado: e.target.value })} placeholder="0,00" /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => criar.mutate()} disabled={criar.isPending || !form.nome.trim()}>{criar.isPending ? 'Salvando…' : 'Criar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importarOpen} onOpenChange={setImportarOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Importar bebidas em lista</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Categoria (aplicada a todas)</Label>
              <SelectCategoria tipo="produto" value={listaCategoriaId} onChange={setListaCategoriaId} />
            </div>
            <div className="space-y-1.5">
              <Label>Uma bebida por linha — nome; preço (opcional)</Label>
              <Textarea
                className="min-h-40 font-mono text-sm"
                placeholder={'Refrigerante lata; 6,00\nSuco de caixinha; 5,00\nÁgua mineral'}
                value={listaTexto}
                onChange={(e) => setListaTexto(e.target.value)}
              />
              <p className="text-xs text-slate-500">
                Aceita <b>;</b>, tab ou <b>nome - 6,00</b>. Linha sem preço fica sem preço praticado.
                Nomes repetidos ou já cadastrados são ignorados.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setImportarOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => importarLista.mutate()} disabled={importarLista.isPending || linhasImportar.length === 0}>
              {importarLista.isPending ? 'Importando…' : `Importar ${linhasImportar.length} bebida(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        aberto={confirmAcao != null}
        titulo={confirmAcao?.titulo ?? ''}
        mensagem={confirmAcao?.mensagem ?? ''}
        tom="perigo"
        onCancelar={() => setConfirmAcao(null)}
        onConfirmar={() => { confirmAcao?.acao(); setConfirmAcao(null) }}
      />
    </div>
  )
}
