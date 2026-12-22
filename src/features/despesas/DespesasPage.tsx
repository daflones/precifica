import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Receipt, Plus, Trash2, Edit2, TrendingUp, Building2, Percent } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard } from '@/components/glass'
import { ProgressRing } from '@/components/glass/ProgressRing'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { SelectCategoria, useCategorias } from '@/components/SelectCategoria'
import { moeda, percentual, parseMoedaBR, mascaraMoeda, capitalizar, erroAmigavel } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Despesa = Database['precifica']['Tables']['despesas']['Row']
type RestauranteIndices = { restaurante_id: string | null; faturamento_medio_mensal: number | null; total_despesas_fixas: number | null; df_pct: number | null; dv_pct: number | null; markup_base: number | null }

type Forma = 'mensal' | 'percentual' | 'por_unidade' | 'por_pedido'
const FORMA_LABEL: Record<Forma, string> = {
  mensal: 'Fixa mensal',
  percentual: '% sobre a venda',
  por_unidade: 'R$ por unidade',
  por_pedido: 'R$ por pedido',
}
const FORMA_HINT: Record<Forma, string> = {
  mensal: 'Ex.: aluguel, salários, contador — não muda com o preço.',
  percentual: 'Ex.: imposto, comissão — calculada sobre o preço de cada venda.',
  por_unidade: 'Ex.: consumível por item — soma um valor fixo a cada unidade vendida.',
  por_pedido: 'Ex.: taxa de entrega — rateada entre os itens do pedido.',
}

const FORM_VAZIO = { nome: '', forma: 'mensal' as Forma, categoria_id: '', canal_id: '', produto_id: '', valor: '', percentual: '', valor_unidade: '', valor_pedido: '', ativo: true }

export function DespesasPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editando, setEditando] = useState<Despesa | null>(null)
  const [form, setForm] = useState(FORM_VAZIO)
  const { data: categoriasDespesa } = useCategorias('despesa')
  const catNome = (id: string | null) => categoriasDespesa?.find((c) => c.id === id)?.nome ?? null

  const { data: canais } = useQuery({
    queryKey: ['canais', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('canais_venda').select('id, nome').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return (data ?? []) as { id: string; nome: string }[]
    },
  })
  const canalNome = (id: string | null) => canais?.find((c) => c.id === id)?.nome ?? null

  const { data: produtos } = useQuery({
    queryKey: ['produtos-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('produtos').select('id, nome').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return (data ?? []) as { id: string; nome: string }[]
    },
  })
  const produtoNome = (id: string | null) => produtos?.find((p) => p.id === id)?.nome ?? null

  function payloadFromForm() {
    const tipo = form.forma === 'mensal' ? 'fixa' : 'variavel'
    const payload: any = {
      nome: capitalizar(form.nome), tipo, forma: form.forma,
      categoria_id: form.categoria_id || null,
      canal_id: form.canal_id || null,
      produto_id: form.produto_id || null,
      ativo: form.ativo,
      valor: null, percentual: null, valor_unidade: null, valor_pedido: null,
    }
    if (form.forma === 'mensal') payload.valor = parseMoedaBR(form.valor) || 0
    else if (form.forma === 'percentual') payload.percentual = Number(form.percentual.replace(',', '.')) || 0
    else if (form.forma === 'por_unidade') payload.valor_unidade = parseMoedaBR(form.valor_unidade) || 0
    else payload.valor_pedido = parseMoedaBR(form.valor_pedido) || 0
    return payload
  }
  const [fatTexto, setFatTexto] = useState<string | null>(null)
  const fatFormatado = (n: number | null | undefined) =>
    n != null ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''

  const { data: indices } = useQuery({
    queryKey: ['restaurante-indices', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<RestauranteIndices> => {
      const { data, error } = await supabase.from('vw_restaurante_indices').select('*').eq('restaurante_id', restaurante!.id).single()
      if (error) throw error
      return data
    },
  })

  const { data: despesas, isLoading } = useQuery({
    queryKey: ['despesas', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Despesa[]> => {
      const { data, error } = await supabase.from('despesas').select('*').eq('restaurante_id', restaurante!.id).order('criado_em', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })

  const criar = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const { error } = await supabase.from('despesas').insert({ ...payloadFromForm(), restaurante_id: restaurante.id })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      toast.success('Despesa criada')
      setDialogOpen(false)
      resetForm()
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const atualizar = useMutation({
    mutationFn: async () => {
      if (!editando) return
      const { error } = await supabase.from('despesas').update(payloadFromForm()).eq('id', editando.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      toast.success('Despesa atualizada')
      setDialogOpen(false)
      setEditando(null)
      resetForm()
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('despesas').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      queryClient.invalidateQueries({ queryKey: ['produtos-precificacao'] })
      queryClient.invalidateQueries({ queryKey: ['produto-motor'] })
      toast.success('Despesa excluída')
    },
    onError: () => toast.error('Erro ao excluir despesa'),
  })

  const salvarFaturamento = useMutation({
    mutationFn: async (valor: number) => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const { error } = await supabase.from('restaurantes').update({ faturamento_medio_mensal: valor }).eq('id', restaurante.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['restaurante'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      toast.success('Faturamento atualizado')
    },
    onError: () => toast.error('Erro ao atualizar faturamento'),
  })

  function resetForm() {
    setForm(FORM_VAZIO)
  }

  function abrirCriar() {
    resetForm()
    setEditando(null)
    setDialogOpen(true)
  }

  function abrirEditar(d: Despesa) {
    setEditando(d)
    const forma = (['mensal', 'percentual', 'por_unidade', 'por_pedido'].includes(d.forma) ? d.forma : d.tipo === 'fixa' ? 'mensal' : 'percentual') as Forma
    const fmt2 = (n: number | null) => (n != null ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')
    setForm({
      nome: d.nome,
      forma,
      categoria_id: d.categoria_id || '',
      canal_id: d.canal_id || '',
      produto_id: d.produto_id || '',
      valor: fmt2(d.valor),
      percentual: d.percentual?.toString() || '',
      valor_unidade: fmt2(d.valor_unidade),
      valor_pedido: fmt2(d.valor_pedido),
      ativo: d.ativo,
    })
    setDialogOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader titulo="Despesas" descricao="Gerencie suas despesas fixas e variáveis" icon={Receipt} />

      <div className="grid gap-4 md:grid-cols-4">
        <GlassCard>
          <div className="pb-2">
            <h3 className="text-sm font-semibold text-verde-950 text-sm font-medium text-slate-600">Faturamento mensal</h3>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                value={fatTexto ?? fatFormatado(indices?.faturamento_medio_mensal)}
                inputMode="numeric"
                onChange={(e) => setFatTexto(mascaraMoeda(e.target.value))}
                onBlur={() => {
                  if (fatTexto == null) return
                  salvarFaturamento.mutate(parseMoedaBR(fatTexto))
                  setFatTexto(null)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                className="h-8 text-base font-semibold text-verde-950"
                placeholder="0,00"
              />
              <span className="text-sm text-slate-500">R$</span>
            </div>
          </div>
        </GlassCard>
        <GlassCard>
          <div className="pb-2">
            <h3 className="text-sm font-semibold text-verde-950 text-sm font-medium text-slate-600 flex items-center gap-2">
              <Building2 className="h-4 w-4" /> Despesas fixas
            </h3>
          </div>
          <div className="space-y-2">
            <p className="text-2xl font-semibold text-verde-950">{moeda(indices?.total_despesas_fixas)}</p>
            <p className="text-xs text-slate-500">{percentual(indices?.df_pct)} do faturamento</p>
          </div>
        </GlassCard>
        <GlassCard>
          <div className="pb-2">
            <h3 className="text-sm font-semibold text-verde-950 text-sm font-medium text-slate-600 flex items-center gap-2">
              <Percent className="h-4 w-4" /> Variáveis % sobre a venda
            </h3>
          </div>
          <div className="flex items-center gap-4">
            <ProgressRing pct={indices?.dv_pct} rotulo="do faturamento" limite={20} tamanho={88} />
            <div>
              <p className="text-2xl font-semibold text-verde-950 tnum">{percentual(indices?.dv_pct)}</p>
              <p className="text-xs text-slate-500">só despesas % globais (sem canal)</p>
            </div>
          </div>
        </GlassCard>
        <GlassCard>
          <div className="pb-2">
            <h3 className="text-sm font-semibold text-verde-950 text-sm font-medium text-slate-600 flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Markup de referência
            </h3>
          </div>
          <div className="space-y-2">
            <p className="text-2xl font-semibold text-verde-950">{indices?.markup_base ? indices.markup_base.toFixed(2) : '—'}</p>
            <p className="text-xs text-slate-500">custo × markup = preço</p>
          </div>
        </GlassCard>
      </div>

      <GlassCard>
        <div className="flex flex-row items-center justify-between">
          <h3 className="text-sm font-semibold text-verde-950">Despesas cadastradas</h3>
          <Button variante="primario" tamanho="sm" onClick={abrirCriar}>
            <Plus className="h-4 w-4" /> Nova despesa
          </Button>
        </div>
        <div className="space-y-2">
          {isLoading ? (
            <div className="h-32 glass animate-pulse rounded-3xl" />
          ) : despesas && despesas.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Incidência</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Escopo</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {despesas.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">{d.nome}</TableCell>
                    <TableCell>
                      <Badge tom={d.forma === 'mensal' ? 'verde' : 'ambar'}>{FORMA_LABEL[(d.forma as Forma) ?? 'percentual'] ?? d.forma}</Badge>
                    </TableCell>
                    <TableCell>{catNome(d.categoria_id) || '—'}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {d.canal_id ? <Badge tom="ambar">{canalNome(d.canal_id)}</Badge> : <span className="text-slate-400">Todos os canais</span>}
                        {d.produto_id && <Badge tom="verde">{produtoNome(d.produto_id)}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      {d.forma === 'mensal' ? `${moeda(d.valor)}/mês`
                        : d.forma === 'por_unidade' ? `${moeda(d.valor_unidade)}/unid.`
                        : d.forma === 'por_pedido' ? `${moeda(d.valor_pedido)}/pedido`
                        : `${percentual(d.percentual)} da venda`}
                    </TableCell>
                    <TableCell>
                      <Badge tom={d.ativo ? 'verde' : 'padrao'}>{d.ativo ? 'Ativa' : 'Inativa'}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variante="fantasma" tamanho="sm" onClick={() => abrirEditar(d)}>
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(d.id)}>
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="py-12 text-center text-slate-500">
              <p className="text-sm">Nenhuma despesa cadastrada</p>
            </div>
          )}
        </div>
      </GlassCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar despesa' : 'Nova despesa'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Aluguel" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="forma">Forma de cobrança</Label>
              <Select id="forma" value={form.forma} onChange={(e) => setForm({ ...form, forma: e.target.value as Forma })}>
                <option value="mensal">Fixa mensal (R$/mês)</option>
                <option value="percentual">Percentual sobre a venda (%)</option>
                <option value="por_unidade">Por unidade vendida (R$/unid.)</option>
                <option value="por_pedido">Por pedido (R$/pedido)</option>
              </Select>
              <p className="text-xs text-slate-500">{FORMA_HINT[form.forma]}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="categoria">Categoria (opcional)</Label>
                <SelectCategoria id="categoria" tipo="despesa" value={form.categoria_id} onChange={(id) => setForm({ ...form, categoria_id: id })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="canal">Canal de venda</Label>
                <Select id="canal" value={form.canal_id} onChange={(e) => setForm({ ...form, canal_id: e.target.value })}>
                  <option value="">Todos os canais</option>
                  {canais?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </div>
            </div>
            {form.forma !== 'mensal' && form.canal_id && (
              <p className="text-xs text-slate-500">Incide só neste canal — entra no preço sugerido, mínimo e indicadores daquele canal.</p>
            )}
            {form.forma !== 'mensal' && (
              <div className="space-y-1.5">
                <Label htmlFor="produto">Produto específico (opcional)</Label>
                <Select id="produto" value={form.produto_id} onChange={(e) => setForm({ ...form, produto_id: e.target.value })}>
                  <option value="">Todos os produtos</option>
                  {produtos?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </Select>
              </div>
            )}
            {form.forma === 'mensal' && (
              <div className="space-y-1.5">
                <Label htmlFor="valor">Valor mensal (R$)</Label>
                <Input id="valor" inputMode="numeric" value={form.valor} onChange={(e) => setForm({ ...form, valor: mascaraMoeda(e.target.value) })} placeholder="0,00" />
              </div>
            )}
            {form.forma === 'percentual' && (
              <div className="space-y-1.5">
                <Label htmlFor="percentual">Percentual sobre a venda (%)</Label>
                <Input id="percentual" inputMode="decimal" value={form.percentual} onChange={(e) => setForm({ ...form, percentual: e.target.value })} placeholder="0,00" />
              </div>
            )}
            {form.forma === 'por_unidade' && (
              <div className="space-y-1.5">
                <Label htmlFor="valor_unidade">Valor por unidade vendida (R$)</Label>
                <Input id="valor_unidade" inputMode="numeric" value={form.valor_unidade} onChange={(e) => setForm({ ...form, valor_unidade: mascaraMoeda(e.target.value) })} placeholder="0,00" />
              </div>
            )}
            {form.forma === 'por_pedido' && (
              <div className="space-y-1.5">
                <Label htmlFor="valor_pedido">Valor por pedido (R$)</Label>
                <Input id="valor_pedido" inputMode="numeric" value={form.valor_pedido} onChange={(e) => setForm({ ...form, valor_pedido: mascaraMoeda(e.target.value) })} placeholder="0,00" />
                <p className="text-xs text-slate-500">Dividido pelos itens por pedido configurado em Configurações.</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => (editando ? atualizar.mutate() : criar.mutate())} disabled={criar.isPending || atualizar.isPending}>
              {criar.isPending || atualizar.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
