import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { TrendingUp, Plus, Trash2, Star, Calculator, Pencil } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { moeda, numero, percentual, parseMoedaBR, erroAmigavel, mascaraMoeda } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type CenarioItem = Database['precifica']['Tables']['cenario_itens']['Row']
type Produto = Database['precifica']['Tables']['produtos']['Row']
type Canal = Database['precifica']['Tables']['canais_venda']['Row']
type Resumo = {
  cenario_id: string | null; nome: string | null; principal: boolean | null
  receita: number | null; despesas_fixas: number | null; despesas_variaveis: number | null
  margem_contribuicao: number | null; cmv: number | null
  lucro_estimado: number | null; margem_liquida_pct: number | null; ponto_equilibrio: number | null
  mc_ponderada: number | null; margem_seguranca_pct: number | null
  receita_meta_lucro: number | null; receita_meta_min: number | null
}

export function ProjecaoPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selecionado, setSelecionado] = useState<string | null>(null)
  const [form, setForm] = useState({ nome: '', observacao: '' })
  const [novoItem, setNovoItem] = useState({ produto_id: '', quantidade: '10', canal_id: '', preco_simulado: '' })
  const [editPreco, setEditPreco] = useState<{ id: string; valor: string } | null>(null)
  const [editQtd, setEditQtd] = useState<{ id: string; valor: string } | null>(null)

  const { data: resumos, isLoading } = useQuery({
    queryKey: ['cenarios-resumo', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Resumo[]> => {
      const { data, error } = await supabase.from('vw_cenarios_resumo' as never).select('*').eq('restaurante_id', restaurante!.id).order('nome') as unknown as { data: Resumo[]; error: any }
      if (error) throw error
      return data ?? []
    },
  })

  const { data: produtos } = useQuery({
    queryKey: ['produtos-nomes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Produto[]> => {
      const { data } = await supabase.from('produtos').select('*').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  const { data: sugeridos } = useQuery({
    queryKey: ['produtos-sugerido', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_produtos_precificacao' as never).select('produto_id, preco_sugerido').eq('restaurante_id', restaurante!.id) as unknown as { data: { produto_id: string; preco_sugerido: number | null }[] | null }
      const map: Record<string, number> = {}
      for (const r of data ?? []) if (r.preco_sugerido != null) map[r.produto_id] = r.preco_sugerido
      return map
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

  const { data: itens } = useQuery({
    queryKey: ['cenario-itens', selecionado],
    enabled: Boolean(selecionado),
    queryFn: async (): Promise<CenarioItem[]> => {
      const { data, error } = await supabase.from('cenario_itens').select('*').eq('cenario_id', selecionado!).order('criado_em')
      if (error) throw error
      return data ?? []
    },
  })

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['cenarios-resumo'] })
    queryClient.invalidateQueries({ queryKey: ['cenario-itens'] })
  }

  const criar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from('cenarios_projecao').insert({
        restaurante_id: restaurante!.id,
        nome: form.nome.trim(),
        observacao: form.observacao || null,
      }).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (id) => {
      invalidar()
      toast.success('Cenário criado')
      setDialogOpen(false)
      setForm({ nome: '', observacao: '' })
      setSelecionado(id)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const adicionarItem = useMutation({
    mutationFn: async () => {
      if (!selecionado || !novoItem.produto_id) throw new Error('Selecione um produto')
      const qtd = parseMoedaBR(novoItem.quantidade)
      if (qtd <= 0) throw new Error('Quantidade inválida')
      const canalId = novoItem.canal_id || null
      let busca = supabase.from('cenario_itens')
        .select('id, quantidade')
        .eq('cenario_id', selecionado)
        .eq('produto_id', novoItem.produto_id)
      busca = canalId ? busca.eq('canal_id', canalId) : busca.is('canal_id', null)
      const { data: existente } = await busca.maybeSingle()
      if (existente) {
        const { error } = await supabase.from('cenario_itens')
          .update({ quantidade: Number(existente.quantidade) + qtd })
          .eq('id', existente.id)
        if (error) throw error
        return 'somado' as const
      }
      const { error } = await supabase.from('cenario_itens').insert({
        restaurante_id: restaurante!.id,
        cenario_id: selecionado,
        produto_id: novoItem.produto_id,
        quantidade: qtd,
        canal_id: canalId,
        preco_simulado: novoItem.preco_simulado ? parseMoedaBR(novoItem.preco_simulado) : null,
      })
      if (error) throw error
      return 'novo' as const
    },
    onSuccess: (res) => {
      invalidar()
      setNovoItem({ produto_id: '', quantidade: '10', canal_id: '', preco_simulado: '' })
      toast.success(res === 'somado' ? 'Produto já estava no cenário — quantidade somada' : 'Item adicionado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const marcarPrincipal = useMutation({
    mutationFn: async ({ id, principal }: { id: string; principal: boolean }) => {
      if (principal) {
        const { error } = await supabase.from('cenarios_projecao').update({ principal: false }).eq('restaurante_id', restaurante!.id)
        if (error) throw error
      }
      const { error } = await supabase.from('cenarios_projecao').update({ principal }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      invalidar()
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      toast.success(v.principal
        ? 'Cenário definido como referência — o rateio de fixas dos produtos inclusos passa a ser real'
        : 'Referência removida — rateio de fixas volta ao provisório')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const removerItem = useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from('cenario_itens').delete().eq('id', itemId)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); toast.success('Item removido') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarPreco = useMutation({
    mutationFn: async ({ id, valor }: { id: string; valor: string }) => {
      const preco = valor.trim() ? parseMoedaBR(valor) : null
      const { error } = await supabase.from('cenario_itens').update({ preco_simulado: preco }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); setEditPreco(null) },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarQtd = useMutation({
    mutationFn: async ({ id, valor }: { id: string; valor: string }) => {
      const qtd = parseMoedaBR(valor)
      if (qtd <= 0) throw new Error('Quantidade deve ser maior que zero')
      const { error } = await supabase.from('cenario_itens').update({ quantidade: qtd }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); setEditQtd(null) },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const resumoSel = resumos?.find((r) => r.cenario_id === selecionado)
  const nomeProduto = (pid: string) => produtos?.find((p) => p.id === pid)?.nome ?? '—'
  const produtoPorId = (pid: string) => produtos?.find((p) => p.id === pid)
  const precoEfetivo = (it: CenarioItem) =>
    it.preco_simulado ?? produtoPorId(it.produto_id)?.preco_praticado ?? sugeridos?.[it.produto_id] ?? null

  return (
    <div className="space-y-6">
      <PageHeader titulo="Projeção de receita" descricao="Simule cenários de vendas com produtos, quantidades e preços" icon={TrendingUp} acaoLabel="Novo cenário" onAcao={() => setDialogOpen(true)} />

      {resumos && resumos.length > 1 && (
        <GlassCard>
          <div><h3 className="text-base font-semibold text-verde-950">Comparativo de cenários</h3></div>
          <div className="space-y-2">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={resumos.map((r) => ({ nome: r.nome ?? 'Cenário', lucro: Number(r.lucro_estimado ?? 0), receita: Number(r.receita ?? 0) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="nome" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: any) => moeda(Number(v))} cursor={{ fill: '#f1f5f9' }} />
                  <Bar dataKey="lucro" name="Lucro estimado" radius={[6, 6, 0, 0]}>
                    {resumos.map((r, i) => (
                      <Cell key={i} fill={r.principal ? '#f59e0b' : '#1a533d'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </GlassCard>
      )}

      {isLoading ? (
        <div className="h-40 glass animate-pulse rounded-3xl" />
      ) : resumos && resumos.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {resumos.map((r) => (
            <GlassCard key={r.cenario_id} className={`cursor-pointer transition-shadow ${selecionado === r.cenario_id ? 'ring-2 ring-verde-700' : ''}`} onClick={() => setSelecionado(r.cenario_id)}>
              <div className="pb-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-verde-950">{r.nome}</h3>
                  <div className="flex items-center gap-1.5">
                    {r.principal && <Badge tom="verde">Referência</Badge>}
                    <button
                      type="button"
                      title={r.principal ? 'Cenário de referência do rateio de fixas — clique para desmarcar' : 'Definir como cenário de referência (rateio de fixas nos produtos)'}
                      className="rounded-md p-1 hover:bg-white/70"
                      onClick={(e) => { e.stopPropagation(); marcarPrincipal.mutate({ id: r.cenario_id!, principal: !r.principal }) }}
                    >
                      <Star className={`h-4 w-4 ${r.principal ? 'fill-amber-400 text-amber-500' : 'text-slate-300 hover:text-amber-400'}`} />
                    </button>
                  </div>
                </div>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Receita</span><span className="font-semibold">{moeda(r.receita)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Lucro estimado</span><span className={`font-semibold ${r.lucro_estimado && r.lucro_estimado >= 0 ? 'text-verde-700' : 'text-red-600'}`}>{moeda(r.lucro_estimado)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Margem líquida</span><span className="font-medium">{percentual(r.margem_liquida_pct)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Ponto de equilíbrio</span><span className="font-medium">{r.ponto_equilibrio != null ? moeda(r.ponto_equilibrio) : '—'}</span></div>
                {r.margem_seguranca_pct != null && (
                  <div className="flex justify-between"><span className="text-slate-500">Margem de segurança</span><span className={`font-medium ${r.margem_seguranca_pct < 20 ? 'text-red-600' : ''}`}>{percentual(r.margem_seguranca_pct)}</span></div>
                )}
                <div className="flex justify-between"><span className="text-slate-500">Receita p/ meta 20%</span><span className="font-medium">{r.receita_meta_lucro != null ? moeda(r.receita_meta_lucro) : 'meta inviável c/ este mix'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Receita p/ mínimo 12%</span><span className="font-medium">{r.receita_meta_min != null ? moeda(r.receita_meta_min) : 'meta inviável c/ este mix'}</span></div>
                <p className="pt-1 text-[10px] leading-snug text-slate-400">
                  Premissas: fixas {moeda(r.despesas_fixas)}/mês · MC ponderada {r.mc_ponderada != null ? percentual(r.mc_ponderada * 100) : '—'} — estimativa sobre o mix do cenário, não resultado contábil.
                </p>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <EmptyState icon={Calculator} titulo="Nenhum cenário" descricao="Crie cenários para simular receita, despesas e lucro com seus produtos." acaoLabel="Criar primeiro cenário" onAcao={() => setDialogOpen(true)} />
      )}

      {selecionado && (
        <GlassCard>
          <div><h3 className="text-base font-semibold text-verde-950">Itens do cenário — {resumoSel?.nome}</h3></div>
          <div className="space-y-4">
            {itens && itens.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead>Canal</TableHead>
                    <TableHead>Quantidade</TableHead>
                    <TableHead>Preço simulado</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itens.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="font-medium">{nomeProduto(it.produto_id)}</TableCell>
                      <TableCell className="text-sm text-slate-500">{canais?.find((c) => c.id === it.canal_id)?.nome ?? 'Padrão'}</TableCell>
                      <TableCell>
                        {editQtd?.id === it.id ? (
                          <Input
                            className="h-8 w-28"
                            inputMode="decimal"
                            autoFocus
                            value={editQtd.valor}
                            onChange={(e) => setEditQtd({ id: it.id, valor: e.target.value })}
                            onBlur={() => salvarQtd.mutate(editQtd)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') salvarQtd.mutate(editQtd)
                              if (e.key === 'Escape') setEditQtd(null)
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className="group inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-slate-100"
                            title="Quantidade projetada no mês — clique para editar"
                            onClick={() => setEditQtd({ id: it.id, valor: String(it.quantidade ?? '').replace('.', ',') })}
                          >
                            <span className="text-slate-700">{numero(it.quantidade)}</span>
                            <Pencil className="h-3 w-3 text-slate-400 group-hover:text-slate-600" />
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        {editPreco?.id === it.id ? (
                          <Input
                            className="h-8 w-32"
                            inputMode="decimal"
                            autoFocus
                            value={editPreco.valor}
                            onChange={(e) => setEditPreco({ id: it.id, valor: mascaraMoeda(e.target.value) })}
                            onBlur={() => salvarPreco.mutate(editPreco)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') salvarPreco.mutate(editPreco)
                              if (e.key === 'Escape') setEditPreco(null)
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className="group inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-slate-100"
                            title={it.preco_simulado != null ? 'Preço simulado — clique para editar' : 'Preço atual do produto — clique para simular outro valor'}
                            onClick={() => setEditPreco({ id: it.id, valor: precoEfetivo(it) != null ? moeda(precoEfetivo(it)!) : '' })}
                          >
                            <span className={it.preco_simulado != null ? 'font-medium text-amber-700' : 'text-slate-700'}>
                              {precoEfetivo(it) != null ? moeda(precoEfetivo(it)!) : '—'}
                            </span>
                            <Pencil className="h-3 w-3 text-slate-400 group-hover:text-slate-600" />
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variante="fantasma" tamanho="sm" onClick={() => removerItem.mutate(it.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-center text-sm text-slate-500">Nenhum item — adicione produtos abaixo.</p>
            )}

            <div className="rounded-lg border border-dashed border-slate-300 p-4 space-y-3">
              <p className="text-sm font-medium text-slate-700">Adicionar produto</p>
              <div className="grid grid-cols-4 gap-3">
                <Select
                  value={novoItem.produto_id}
                  onChange={(e) => {
                    const p = produtoPorId(e.target.value)
                    const preco = p?.preco_praticado ?? sugeridos?.[e.target.value]
                    setNovoItem({ ...novoItem, produto_id: e.target.value, preco_simulado: preco != null ? moeda(preco) : '' })
                  }}
                >
                  <option value="">Produto…</option>
                  {produtos?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </Select>
                <Input inputMode="decimal" placeholder="Qtd./mês" value={novoItem.quantidade} onChange={(e) => setNovoItem({ ...novoItem, quantidade: e.target.value })} />
                <Select value={novoItem.canal_id} onChange={(e) => setNovoItem({ ...novoItem, canal_id: e.target.value })}>
                  <option value="">Canal padrão</option>
                  {canais?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
                <Input inputMode="decimal" placeholder="Preço (opcional)" value={novoItem.preco_simulado} onChange={(e) => setNovoItem({ ...novoItem, preco_simulado: mascaraMoeda(e.target.value) })} />
              </div>
              <Button variante="primario" tamanho="sm" onClick={() => adicionarItem.mutate()} disabled={adicionarItem.isPending}>
                <Plus className="h-4 w-4" /> Adicionar
              </Button>
            </div>
          </div>
        </GlassCard>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo cenário</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Mês atual, Alta temporada" /></div>
            <div className="space-y-1.5"><Label>Observação (opcional)</Label><Input value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => criar.mutate()} disabled={criar.isPending || !form.nome.trim()}>{criar.isPending ? 'Salvando…' : 'Criar cenário'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
