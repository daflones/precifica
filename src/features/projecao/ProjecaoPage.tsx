import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { TrendingUp, Plus, Trash2, Star, Calculator } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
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
import type { Database } from '@/lib/database.types'

type CenarioItem = Database['precifica']['Tables']['cenario_itens']['Row']
type Produto = Database['precifica']['Tables']['produtos']['Row']
type Canal = Database['precifica']['Tables']['canais_venda']['Row']
type Resumo = {
  cenario_id: string | null; nome: string | null; principal: boolean | null
  receita: number | null; despesas_fixas: number | null; despesas_variaveis: number | null
  margem_contribuicao: number | null; cmv: number | null
  lucro_estimado: number | null; margem_liquida_pct: number | null; ponto_equilibrio: number | null
}

export function ProjecaoPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selecionado, setSelecionado] = useState<string | null>(null)
  const [form, setForm] = useState({ nome: '', observacao: '' })
  const [novoItem, setNovoItem] = useState({ produto_id: '', quantidade: '10', canal_id: '', preco_simulado: '' })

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
      const { error } = await supabase.from('cenario_itens').insert({
        restaurante_id: restaurante!.id,
        cenario_id: selecionado,
        produto_id: novoItem.produto_id,
        quantidade: qtd,
        canal_id: novoItem.canal_id || null,
        preco_simulado: novoItem.preco_simulado ? parseMoedaBR(novoItem.preco_simulado) : null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalidar()
      setNovoItem({ produto_id: '', quantidade: '10', canal_id: '', preco_simulado: '' })
      toast.success('Item adicionado')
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

  const resumoSel = resumos?.find((r) => r.cenario_id === selecionado)
  const nomeProduto = (pid: string) => produtos?.find((p) => p.id === pid)?.nome ?? '—'

  return (
    <div className="space-y-6">
      <PageHeader titulo="Projeção de receita" descricao="Simule cenários de vendas com produtos, quantidades e preços" icon={TrendingUp} acaoLabel="Novo cenário" onAcao={() => setDialogOpen(true)} />

      {resumos && resumos.length > 1 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Comparativo de cenários</CardTitle></CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />
      ) : resumos && resumos.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {resumos.map((r) => (
            <Card key={r.cenario_id} className={`cursor-pointer transition-shadow ${selecionado === r.cenario_id ? 'ring-2 ring-verde-700' : ''}`} onClick={() => setSelecionado(r.cenario_id)}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{r.nome}</CardTitle>
                  {r.principal && <Badge tom="verde"><Star className="h-3 w-3" /> Principal</Badge>}
                </div>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Receita</span><span className="font-semibold">{moeda(r.receita)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Lucro estimado</span><span className={`font-semibold ${r.lucro_estimado && r.lucro_estimado >= 0 ? 'text-verde-700' : 'text-red-600'}`}>{moeda(r.lucro_estimado)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Margem líquida</span><span className="font-medium">{percentual(r.margem_liquida_pct)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Ponto de equilíbrio</span><span className="font-medium">{moeda(r.ponto_equilibrio)}</span></div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={Calculator} titulo="Nenhum cenário" descricao="Crie cenários para simular receita, despesas e lucro com seus produtos." acaoLabel="Criar primeiro cenário" onAcao={() => setDialogOpen(true)} />
      )}

      {selecionado && (
        <Card>
          <CardHeader><CardTitle className="text-base">Itens do cenário — {resumoSel?.nome}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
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
                      <TableCell>{numero(it.quantidade)}</TableCell>
                      <TableCell>{it.preco_simulado ? moeda(it.preco_simulado) : '—'}</TableCell>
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
                <Select value={novoItem.produto_id} onChange={(e) => setNovoItem({ ...novoItem, produto_id: e.target.value })}>
                  <option value="">Produto…</option>
                  {produtos?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </Select>
                <Input inputMode="decimal" placeholder="Qtd./mês" value={novoItem.quantidade} onChange={(e) => setNovoItem({ ...novoItem, quantidade: e.target.value })} />
                <Select value={novoItem.canal_id} onChange={(e) => setNovoItem({ ...novoItem, canal_id: e.target.value })}>
                  <option value="">Canal padrão</option>
                  {canais?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
                <Input inputMode="decimal" placeholder="Preço (opcional)" value={novoItem.preco_simulado} onChange={(e) => setNovoItem({ ...novoItem, preco_simulado: e.target.value })} />
              </div>
              <Button variante="primario" tamanho="sm" onClick={() => adicionarItem.mutate()} disabled={adicionarItem.isPending}>
                <Plus className="h-4 w-4" /> Adicionar
              </Button>
            </div>
          </CardContent>
        </Card>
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
