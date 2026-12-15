import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Settings, Plus, Trash2, Edit2, Building2, Tag, Truck } from 'lucide-react'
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
import { percentual } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Canal = Database['precifica']['Tables']['canais_venda']['Row']
type Categoria = Database['precifica']['Tables']['categorias']['Row']
type Fornecedor = Database['precifica']['Tables']['fornecedores']['Row']

type Tab = 'restaurante' | 'canais' | 'categorias' | 'fornecedores'

export function ConfiguracoesPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [tab, setTab] = useState<Tab>('restaurante')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogTipo, setDialogTipo] = useState<'canal' | 'categoria' | 'fornecedor'>('canal')
  const [editando, setEditando] = useState<any>(null)
  const [form, setForm] = useState({ nome: '', meta_lucro_pct: '', dias_alerta: '', comissao_pct: '', taxa_pagamento_pct: '', tipo: 'produto' as 'produto' | 'insumo', cnpj: '', contato: '' })

  const { data: canais } = useQuery({
    queryKey: ['canais', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Canal[]> => {
      const { data, error } = await supabase.from('canais_venda').select('*').eq('restaurante_id', restaurante!.id).order('nome')
      if (error) throw error
      return data ?? []
    },
  })

  const { data: categorias } = useQuery({
    queryKey: ['categorias', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Categoria[]> => {
      const { data, error } = await supabase.from('categorias').select('*').eq('restaurante_id', restaurante!.id).order('tipo, ordem, nome')
      if (error) throw error
      return data ?? []
    },
  })

  const { data: fornecedores } = useQuery({
    queryKey: ['fornecedores', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Fornecedor[]> => {
      const { data, error } = await supabase.from('fornecedores').select('*').eq('restaurante_id', restaurante!.id).order('nome')
      if (error) throw error
      return data ?? []
    },
  })

  const salvarRestaurante = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const payload: any = { nome: form.nome }
      if (form.meta_lucro_pct) payload.meta_lucro_pct = Number(form.meta_lucro_pct.replace(',', '.'))
      if (form.dias_alerta) payload.dias_alerta_insumo_desatualizado = Number(form.dias_alerta)
      const { error } = await supabase.from('restaurantes').update(payload).eq('id', restaurante.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['restaurante'] })
      toast.success('Dados do restaurante atualizados')
    },
    onError: () => toast.error('Erro ao atualizar restaurante'),
  })

  const criar = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      let payload: any = { restaurante_id: restaurante.id, nome: form.nome }
      if (dialogTipo === 'canal') {
        payload.comissao_pct = Number(form.comissao_pct.replace(',', '.')) || 0
        payload.taxa_pagamento_pct = Number(form.taxa_pagamento_pct.replace(',', '.')) || 0
      } else if (dialogTipo === 'categoria') {
        payload.tipo = form.tipo
        payload.ordem = 0
      } else if (dialogTipo === 'fornecedor') {
        payload.cnpj = form.cnpj || null
        payload.contato = form.contato || null
      }
      const tabela = dialogTipo === 'canal' ? 'canais_venda' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'
      const { error } = await supabase.from(tabela).insert(payload)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [dialogTipo === 'canal' ? 'canais' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'] })
      toast.success('Registro criado')
      setDialogOpen(false)
      resetForm()
    },
    onError: () => toast.error('Erro ao criar'),
  })

  const atualizar = useMutation({
    mutationFn: async () => {
      if (!editando) return
      let payload: any = { nome: form.nome }
      if (dialogTipo === 'canal') {
        payload.comissao_pct = Number(form.comissao_pct.replace(',', '.')) || 0
        payload.taxa_pagamento_pct = Number(form.taxa_pagamento_pct.replace(',', '.')) || 0
      } else if (dialogTipo === 'categoria') {
        payload.tipo = form.tipo
      } else if (dialogTipo === 'fornecedor') {
        payload.cnpj = form.cnpj || null
        payload.contato = form.contato || null
      }
      const tabela = dialogTipo === 'canal' ? 'canais_venda' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'
      const { error } = await supabase.from(tabela).update(payload).eq('id', editando.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [dialogTipo === 'canal' ? 'canais' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'] })
      toast.success('Registro atualizado')
      setDialogOpen(false)
      setEditando(null)
      resetForm()
    },
    onError: () => toast.error('Erro ao atualizar'),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const tabela = dialogTipo === 'canal' ? 'canais_venda' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'
      const { error } = await supabase.from(tabela).delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [dialogTipo === 'canal' ? 'canais' : dialogTipo === 'categoria' ? 'categorias' : 'fornecedores'] })
      toast.success('Registro excluído')
    },
    onError: () => toast.error('Erro ao excluir'),
  })

  function resetForm() {
    setForm({ nome: '', meta_lucro_pct: '', dias_alerta: '', comissao_pct: '', taxa_pagamento_pct: '', tipo: 'produto', cnpj: '', contato: '' })
  }

  function abrirDialog(tipo: 'canal' | 'categoria' | 'fornecedor', item?: any) {
    setDialogTipo(tipo)
    setEditando(item || null)
    if (item) {
      setForm({
        nome: item.nome,
        meta_lucro_pct: '',
        dias_alerta: '',
        comissao_pct: item.comissao_pct?.toString() || '',
        taxa_pagamento_pct: item.taxa_pagamento_pct?.toString() || '',
        tipo: (item.tipo === 'produto' ? 'produto' : 'insumo'),
        cnpj: item.cnpj || '',
        contato: item.contato || '',
      })
    } else {
      resetForm()
    }
    setDialogOpen(true)
  }

  const tabs = [
    { id: 'restaurante' as Tab, label: 'Restaurante', icon: Building2 },
    { id: 'canais' as Tab, label: 'Canais de venda', icon: Truck },
    { id: 'categorias' as Tab, label: 'Categorias', icon: Tag },
    { id: 'fornecedores' as Tab, label: 'Fornecedores', icon: Settings },
  ]

  return (
    <div className="space-y-6">
      <PageHeader titulo="Configurações" descricao="Dados do restaurante, canais, categorias e fornecedores" icon={Settings} />

      <div className="flex gap-2 border-b border-slate-200">
        {tabs.map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                tab === t.id ? 'border-verde-800 text-verde-800' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'restaurante' && (
        <GlassCard>
          <div>
            <h3 className="text-sm font-semibold text-verde-950">Dados do restaurante</h3>
          </div>
          <div className="space-y-4 max-w-lg">
            <div className="space-y-1.5">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" defaultValue={restaurante?.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="meta_lucro_pct">Meta de lucro (%)</Label>
              <Input id="meta_lucro_pct" defaultValue={restaurante?.meta_lucro_pct} onChange={(e) => setForm({ ...form, meta_lucro_pct: e.target.value })} placeholder="15" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dias_alerta">Dias para alerta de insumo desatualizado</Label>
              <Input id="dias_alerta" type="number" defaultValue={restaurante?.dias_alerta_insumo_desatualizado} onChange={(e) => setForm({ ...form, dias_alerta: e.target.value })} placeholder="30" />
            </div>
            <Button variante="primario" onClick={() => salvarRestaurante.mutate()} disabled={salvarRestaurante.isPending}>
              {salvarRestaurante.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </GlassCard>
      )}

      {tab === 'canais' && (
        <GlassCard>
          <div className="flex flex-row items-center justify-between">
            <h3 className="text-sm font-semibold text-verde-950">Canais de venda</h3>
            <Button variante="primario" tamanho="sm" onClick={() => abrirDialog('canal')}>
              <Plus className="h-4 w-4" /> Novo canal
            </Button>
          </div>
          <div className="space-y-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Comissão</TableHead>
                  <TableHead>Taxa pagamento</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {canais?.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.nome}</TableCell>
                    <TableCell>{percentual(c.comissao_pct)}</TableCell>
                    <TableCell>{percentual(c.taxa_pagamento_pct)}</TableCell>
                    <TableCell><Badge tom={c.ativo ? 'verde' : 'padrao'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge></TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variante="fantasma" tamanho="sm" onClick={() => abrirDialog('canal', c)}><Edit2 className="h-4 w-4" /></Button>
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(c.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </GlassCard>
      )}

      {tab === 'categorias' && (
        <GlassCard>
          <div className="flex flex-row items-center justify-between">
            <h3 className="text-sm font-semibold text-verde-950">Categorias</h3>
            <Button variante="primario" tamanho="sm" onClick={() => abrirDialog('categoria')}>
              <Plus className="h-4 w-4" /> Nova categoria
            </Button>
          </div>
          <div className="space-y-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categorias?.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.nome}</TableCell>
                    <TableCell><Badge tom={c.tipo === 'produto' ? 'verde' : 'ambar'}>{c.tipo === 'produto' ? 'Produto' : 'Insumo'}</Badge></TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variante="fantasma" tamanho="sm" onClick={() => abrirDialog('categoria', c)}><Edit2 className="h-4 w-4" /></Button>
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(c.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </GlassCard>
      )}

      {tab === 'fornecedores' && (
        <GlassCard>
          <div className="flex flex-row items-center justify-between">
            <h3 className="text-sm font-semibold text-verde-950">Fornecedores</h3>
            <Button variante="primario" tamanho="sm" onClick={() => abrirDialog('fornecedor')}>
              <Plus className="h-4 w-4" /> Novo fornecedor
            </Button>
          </div>
          <div className="space-y-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>CNPJ</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fornecedores?.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">{f.nome}</TableCell>
                    <TableCell>{f.cnpj || '—'}</TableCell>
                    <TableCell>{f.contato || '—'}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variante="fantasma" tamanho="sm" onClick={() => abrirDialog('fornecedor', f)}><Edit2 className="h-4 w-4" /></Button>
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(f.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </GlassCard>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar' : 'Novo'} {dialogTipo === 'canal' ? 'canal' : dialogTipo === 'categoria' ? 'categoria' : 'fornecedor'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            {dialogTipo === 'canal' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="comissao_pct">Comissão (%)</Label>
                  <Input id="comissao_pct" value={form.comissao_pct} onChange={(e) => setForm({ ...form, comissao_pct: e.target.value })} placeholder="0,00" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="taxa_pagamento_pct">Taxa de pagamento (%)</Label>
                  <Input id="taxa_pagamento_pct" value={form.taxa_pagamento_pct} onChange={(e) => setForm({ ...form, taxa_pagamento_pct: e.target.value })} placeholder="0,00" />
                </div>
              </>
            )}
            {dialogTipo === 'categoria' && (
              <div className="space-y-1.5">
                <Label htmlFor="tipo">Tipo</Label>
                <Select id="tipo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: (e.target.value === 'produto' ? 'produto' : 'insumo') })}>
                  <option value="produto">Produto</option>
                  <option value="insumo">Insumo</option>
                </Select>
              </div>
            )}
            {dialogTipo === 'fornecedor' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="cnpj">CNPJ (opcional)</Label>
                  <Input id="cnpj" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} placeholder="00.000.000/0000-00" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contato">Contato (opcional)</Label>
                  <Input id="contato" value={form.contato} onChange={(e) => setForm({ ...form, contato: e.target.value })} placeholder="E-mail ou telefone" />
                </div>
              </>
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
