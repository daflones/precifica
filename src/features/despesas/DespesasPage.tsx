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
import { moeda, percentual, parseMoedaBR } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Despesa = Database['precifica']['Tables']['despesas']['Row']
type RestauranteIndices = { restaurante_id: string | null; faturamento_medio_mensal: number | null; total_despesas_fixas: number | null; df_pct: number | null; dv_pct: number | null; markup_base: number | null }

export function DespesasPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editando, setEditando] = useState<Despesa | null>(null)
  const [form, setForm] = useState({ nome: '', tipo: 'fixa' as 'fixa' | 'variavel', categoria: '', valor: '', percentual: '', ativo: true })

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
      const payload: any = { restaurante_id: restaurante.id, nome: form.nome, tipo: form.tipo, categoria: form.categoria || null, ativo: form.ativo }
      if (form.tipo === 'fixa') payload.valor = parseMoedaBR(form.valor) || 0
      else payload.percentual = Number(form.percentual.replace(',', '.')) || 0
      const { error } = await supabase.from('despesas').insert(payload)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      toast.success('Despesa criada')
      setDialogOpen(false)
      resetForm()
    },
    onError: () => toast.error('Erro ao criar despesa'),
  })

  const atualizar = useMutation({
    mutationFn: async () => {
      if (!editando) return
      const payload: any = { nome: form.nome, tipo: form.tipo, categoria: form.categoria || null, ativo: form.ativo }
      if (form.tipo === 'fixa') payload.valor = parseMoedaBR(form.valor) || 0
      else payload.percentual = Number(form.percentual.replace(',', '.')) || 0
      const { error } = await supabase.from('despesas').update(payload).eq('id', editando.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
      toast.success('Despesa atualizada')
      setDialogOpen(false)
      setEditando(null)
      resetForm()
    },
    onError: () => toast.error('Erro ao atualizar despesa'),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('despesas').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['despesas'] })
      queryClient.invalidateQueries({ queryKey: ['restaurante-indices'] })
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
    setForm({ nome: '', tipo: 'fixa', categoria: '', valor: '', percentual: '', ativo: true })
  }

  function abrirCriar() {
    resetForm()
    setEditando(null)
    setDialogOpen(true)
  }

  function abrirEditar(d: Despesa) {
    setEditando(d)
    setForm({
      nome: d.nome,
      tipo: (d.tipo === 'fixa' ? 'fixa' : 'variavel'),
      categoria: d.categoria || '',
      valor: d.valor?.toString() || '',
      percentual: d.percentual?.toString() || '',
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
                value={indices?.faturamento_medio_mensal ? indices.faturamento_medio_mensal.toLocaleString('pt-BR') : ''}
                onChange={(e) => salvarFaturamento.mutate(Number(e.target.value.replace(/\D/g, '')) / 100)}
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
              <Percent className="h-4 w-4" /> Despesas variáveis
            </h3>
          </div>
          <div className="flex items-center gap-4">
            <ProgressRing pct={indices?.dv_pct} rotulo="do faturamento" limite={20} tamanho={88} />
            <div>
              <p className="text-2xl font-semibold text-verde-950 tnum">{percentual(indices?.dv_pct)}</p>
              <p className="text-xs text-slate-500">cartão, impostos, comissões</p>
            </div>
          </div>
        </GlassCard>
        <GlassCard>
          <div className="pb-2">
            <h3 className="text-sm font-semibold text-verde-950 text-sm font-medium text-slate-600 flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Markup base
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
                  <TableHead>Tipo</TableHead>
                  <TableHead>Categoria</TableHead>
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
                      <Badge tom={d.tipo === 'fixa' ? 'verde' : 'ambar'}>{d.tipo === 'fixa' ? 'Fixa' : 'Variável'}</Badge>
                    </TableCell>
                    <TableCell>{d.categoria || '—'}</TableCell>
                    <TableCell>
                      {d.tipo === 'fixa' ? moeda(d.valor) : `${percentual(d.percentual)} do faturamento`}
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
              <Label htmlFor="tipo">Tipo</Label>
              <Select id="tipo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: (e.target.value === 'fixa' ? 'fixa' : 'variavel') })}>
                <option value="fixa">Fixa (R$/mês)</option>
                <option value="variavel">Variável (% do faturamento)</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="categoria">Categoria (opcional)</Label>
              <Input id="categoria" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} placeholder="Ex.: Energia" />
            </div>
            {form.tipo === 'fixa' ? (
              <div className="space-y-1.5">
                <Label htmlFor="valor">Valor (R$)</Label>
                <Input id="valor" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="0,00" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="percentual">Percentual (%)</Label>
                <Input id="percentual" value={form.percentual} onChange={(e) => setForm({ ...form, percentual: e.target.value })} placeholder="0,00" />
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
