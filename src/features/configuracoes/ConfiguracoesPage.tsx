import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Settings, Plus, Trash2, Edit2, Building2, Tag, Truck, AlertTriangle, X, ChevronUp, ChevronDown } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { percentual } from '@/lib/formatadores'
import { META_LUCRO_PADRAO, MARGEM_MIN_PADRAO } from '@/lib/calculos'
import type { Database } from '@/lib/database.types'

type Canal = Database['precifica']['Tables']['canais_venda']['Row']
type Categoria = Database['precifica']['Tables']['categorias']['Row']
type Fornecedor = Database['precifica']['Tables']['fornecedores']['Row']

type Tab = 'restaurante' | 'canais' | 'categorias' | 'fornecedores'
const TABS_VALIDAS: Tab[] = ['restaurante', 'canais', 'categorias', 'fornecedores']
type TipoCategoria = 'produto' | 'insumo' | 'despesa'

export function ConfiguracoesPage() {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => (TABS_VALIDAS.includes(searchParams.get('tab') as Tab) ? (searchParams.get('tab') as Tab) : 'restaurante'))
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogTipo, setDialogTipo] = useState<'canal' | 'categoria' | 'fornecedor'>('canal')
  const [editando, setEditando] = useState<any>(null)
  const [excluindoCat, setExcluindoCat] = useState<Categoria | null>(null)
  const [form, setForm] = useState({ nome: '', meta_lucro_pct: '', dias_alerta: '', comissao_pct: '', taxa_pagamento_pct: '', tipo: 'produto' as TipoCategoria, cnpj: '', contato: '', itens_por_pedido: '', cmv_meta_pct: '' })

  useEffect(() => {
    const t = searchParams.get('tab') as Tab | null
    if (t && TABS_VALIDAS.includes(t)) setTab(t)
  }, [searchParams])
  const [avisoMetaDispensado, setAvisoMetaDispensado] = useState(() => localStorage.getItem('precifica_aviso_meta_20_12') === '1')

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
      if (form.dias_alerta) payload.dias_alerta_insumo_desatualizado = Number(form.dias_alerta)
      if (form.itens_por_pedido) payload.itens_por_pedido = Number(form.itens_por_pedido.replace(',', '.'))
      payload.cmv_meta_pct = form.cmv_meta_pct ? Number(form.cmv_meta_pct.replace(',', '.')) : null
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
        payload.ordem = (categorias ?? []).filter((c) => c.tipo === form.tipo).reduce((m, c) => Math.max(m, c.ordem), 0) + 1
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
    mutationFn: async ({ tipo, id }: { tipo: 'canal' | 'categoria' | 'fornecedor'; id: string }) => {
      const tabela = tipo === 'canal' ? 'canais_venda' : tipo === 'categoria' ? 'categorias' : 'fornecedores'
      const { error } = await supabase.from(tabela).delete().eq('id', id)
      if (error) throw error
      return tipo
    },
    onSuccess: (tipo) => {
      queryClient.invalidateQueries({ queryKey: [tipo === 'canal' ? 'canais' : tipo === 'categoria' ? 'categorias' : 'fornecedores'] })
      queryClient.invalidateQueries({ queryKey: ['categorias'] })
      setExcluindoCat(null)
      toast.success('Registro excluído')
    },
    onError: () => toast.error('Erro ao excluir'),
  })

  const moverCategoria = useMutation({
    mutationFn: async ({ cat, dir }: { cat: Categoria; dir: -1 | 1 }) => {
      const grupo = (categorias ?? [])
        .filter((c) => c.tipo === cat.tipo)
        .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
      const i = grupo.findIndex((c) => c.id === cat.id)
      const vizinho = grupo[i + dir]
      if (!vizinho) return
      ;[grupo[i], grupo[i + dir]] = [vizinho, cat]
      const { error } = await supabase.from('categorias').upsert(
        grupo.map((c, idx) => ({ id: c.id, restaurante_id: restaurante!.id, tipo: c.tipo, nome: c.nome, ordem: idx + 1 })),
      )
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['categorias'] }),
    onError: () => toast.error('Erro ao reordenar'),
  })

  function resetForm() {
    setForm({ nome: '', meta_lucro_pct: '', dias_alerta: '', comissao_pct: '', taxa_pagamento_pct: '', tipo: 'produto', cnpj: '', contato: '', itens_por_pedido: '', cmv_meta_pct: '' })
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
        tipo: (['produto', 'insumo', 'despesa'].includes(item.tipo) ? item.tipo : 'produto') as TipoCategoria,
        cnpj: item.cnpj || '',
        contato: item.contato || '',
        itens_por_pedido: '',
        cmv_meta_pct: '',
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
        <div className="space-y-4">
          {!avisoMetaDispensado && (
            <div className="flex items-start gap-3 rounded-2xl bg-ambar-50 px-4 py-3 text-sm text-ambar-900 ring-1 ring-ambar-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p className="font-medium">Nova regra de metas do Precifica</p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  A meta de lucro agora é <strong>20%</strong> e a margem mínima <strong>12%</strong> para todos os restaurantes.
                  Produtos que pareciam saudáveis podem ter mudado de status — não é erro. Nenhum preço praticado foi alterado.
                </p>
              </div>
              <button
                type="button"
                className="text-ambar-700 hover:text-ambar-900"
                onClick={() => { localStorage.setItem('precifica_aviso_meta_20_12', '1'); setAvisoMetaDispensado(true) }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <GlassCard>
            <div>
              <h3 className="text-sm font-semibold text-verde-950">Dados do restaurante</h3>
            </div>
            <div className="space-y-4 max-w-lg">
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome</Label>
                <Input id="nome" defaultValue={restaurante?.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Meta de lucro (%)</Label>
                  <Input value={`${restaurante?.meta_lucro_pct ?? META_LUCRO_PADRAO}%`} disabled title="Meta padrão do Precifica" />
                </div>
                <div className="space-y-1.5">
                  <Label>Margem mínima (%)</Label>
                  <Input value={`${restaurante?.margem_min_pct ?? MARGEM_MIN_PADRAO}%`} disabled title="Mínimo padrão do Precifica" />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Metas padrão do Precifica aplicadas a todos os restaurantes: preço sugerido busca {META_LUCRO_PADRAO}% de lucro
                e o preço mínimo garante {MARGEM_MIN_PADRAO}%. Os valores anteriores ficam registrados para auditoria.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cmv_meta_pct">Meta de CMV (%, opcional)</Label>
                  <Input id="cmv_meta_pct" inputMode="decimal" defaultValue={restaurante?.cmv_meta_pct ?? ''} onChange={(e) => setForm({ ...form, cmv_meta_pct: e.target.value })} placeholder="ex.: 30" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="itens_pedido">Itens por pedido</Label>
                  <Input id="itens_pedido" inputMode="decimal" defaultValue={restaurante?.itens_por_pedido ?? 1} onChange={(e) => setForm({ ...form, itens_por_pedido: e.target.value })} placeholder="1" />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                A meta de CMV, quando definida, também limita o preço sugerido para baixo (sugerido = maior entre meta de lucro e meta de CMV).
                Itens por pedido rateia despesas "por pedido" entre as unidades vendidas.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="dias_alerta">Dias para alerta de insumo desatualizado</Label>
                <Input id="dias_alerta" type="number" defaultValue={restaurante?.dias_alerta_insumo_desatualizado} onChange={(e) => setForm({ ...form, dias_alerta: e.target.value })} placeholder="30" />
              </div>
              <Button variante="primario" onClick={() => salvarRestaurante.mutate()} disabled={salvarRestaurante.isPending}>
                {salvarRestaurante.isPending ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </GlassCard>
        </div>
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
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate({ tipo: 'canal', id: c.id })}><Trash2 className="h-4 w-4 text-red-600" /></Button>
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
            <div>
              <h3 className="text-sm font-semibold text-verde-950">Categorias</h3>
              <p className="text-xs text-slate-500">De produtos (pratos, bebidas e drinks), insumos e despesas — a ordem define o agrupamento nas listas.</p>
            </div>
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
                {categorias?.map((c) => {
                  const grupo = (categorias ?? []).filter((x) => x.tipo === c.tipo).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
                  const pos = grupo.findIndex((x) => x.id === c.id)
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.nome}</TableCell>
                      <TableCell><Badge tom={c.tipo === 'produto' ? 'verde' : c.tipo === 'insumo' ? 'ambar' : 'padrao'}>{c.tipo === 'produto' ? 'Produto' : c.tipo === 'insumo' ? 'Insumo' : 'Despesa'}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variante="fantasma" tamanho="sm" disabled={pos <= 0 || moverCategoria.isPending} onClick={() => moverCategoria.mutate({ cat: c, dir: -1 })} title="Mover para cima"><ChevronUp className="h-4 w-4" /></Button>
                          <Button variante="fantasma" tamanho="sm" disabled={pos < 0 || pos >= grupo.length - 1 || moverCategoria.isPending} onClick={() => moverCategoria.mutate({ cat: c, dir: 1 })} title="Mover para baixo"><ChevronDown className="h-4 w-4" /></Button>
                          <Button variante="fantasma" tamanho="sm" onClick={() => abrirDialog('categoria', c)}><Edit2 className="h-4 w-4" /></Button>
                          <Button variante="fantasma" tamanho="sm" onClick={() => setExcluindoCat(c)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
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
                        <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate({ tipo: 'fornecedor', id: f.id })}><Trash2 className="h-4 w-4 text-red-600" /></Button>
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
                <Select id="tipo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoCategoria })}>
                  <option value="produto">Produto</option>
                  <option value="insumo">Insumo</option>
                  <option value="despesa">Despesa</option>
                </Select>
                <p className="text-xs text-slate-500">Categorias de produto valem para Pratos, Bebidas e Drinks.</p>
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

      <ConfirmDialog
        aberto={Boolean(excluindoCat)}
        titulo="Excluir categoria"
        mensagem={`Excluir a categoria "${excluindoCat?.nome}"? Os itens que usam essa categoria ficam sem categoria — nada é apagado.`}
        confirmar="Excluir"
        tom="perigo"
        carregando={excluir.isPending}
        onConfirmar={() => excluindoCat && excluir.mutate({ tipo: 'categoria', id: excluindoCat.id })}
        onCancelar={() => setExcluindoCat(null)}
      />
    </div>
  )
}
