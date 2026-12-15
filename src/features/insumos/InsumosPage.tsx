import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Package, Trash2, Edit2, Upload, TrendingDown, TrendingUp, Minus, History } from 'lucide-react'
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
import { moeda, numero, dataBR, tempoRelativo, parseMoedaBR, erroAmigavel } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Insumo = Database['precifica']['Tables']['insumos']['Row']
type Categoria = Database['precifica']['Tables']['categorias']['Row']
type Fornecedor = Database['precifica']['Tables']['fornecedores']['Row']

const UNIDADES_USO = ['g', 'ml', 'un'] as const

export function InsumosPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editando, setEditando] = useState<Insumo | null>(null)
  const [historicoInsumo, setHistoricoInsumo] = useState<Insumo | null>(null)
  const [busca, setBusca] = useState('')
  const [form, setForm] = useState({
    nome: '', unidade_compra: 'cx', unidade_uso: 'g' as string, qtd_por_embalagem: '1000',
    preco_compra: '', fator_correcao: '1', categoria_id: '', fornecedor_id: '', ativo: true,
  })

  const { data: insumos, isLoading } = useQuery({
    queryKey: ['insumos', restaurante?.id, busca],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Insumo[]> => {
      let q = supabase.from('insumos').select('*').eq('restaurante_id', restaurante!.id).order('nome')
      if (busca.trim()) q = q.ilike('nome', `%${busca.trim()}%`)
      const { data, error } = await q
      if (error) throw error
      return data ?? []
    },
  })

  const { data: categorias } = useQuery({
    queryKey: ['categorias-insumo', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('categorias').select('id, nome').eq('restaurante_id', restaurante!.id).eq('tipo', 'insumo').order('ordem')
      return (data ?? []) as Pick<Categoria, 'id' | 'nome'>[]
    },
  })

  const { data: fornecedores } = useQuery({
    queryKey: ['fornecedores', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Fornecedor[]> => {
      const { data } = await supabase.from('fornecedores').select('*').eq('restaurante_id', restaurante!.id).order('nome')
      return data ?? []
    },
  })

  const { data: variacao } = useQuery({
    queryKey: ['insumos-variacao', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase.from('vw_insumos_variacao').select('insumo_id, variacao_pct').eq('restaurante_id', restaurante!.id)
      return new Map((data ?? []).map((v) => [v.insumo_id, v.variacao_pct]))
    },
  })

  const { data: historico } = useQuery({
    queryKey: ['insumo-historico', historicoInsumo?.id],
    enabled: Boolean(historicoInsumo?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('insumo_precos_historico')
        .select('*')
        .eq('insumo_id', historicoInsumo!.id)
        .order('data', { ascending: false })
        .limit(20)
      if (error) throw error
      return data ?? []
    },
  })

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['insumos'] })
    queryClient.invalidateQueries({ queryKey: ['insumos-variacao'] })
    queryClient.invalidateQueries({ queryKey: ['insumos-desatualizados'] })
  }

  const salvar = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id) throw new Error('Restaurante não encontrado')
      const payload = {
        nome: form.nome.trim(),
        unidade_compra: form.unidade_compra.trim() || 'un',
        unidade_uso: form.unidade_uso,
        qtd_por_embalagem: parseMoedaBR(form.qtd_por_embalagem) || 1,
        preco_compra: parseMoedaBR(form.preco_compra),
        fator_correcao: parseMoedaBR(form.fator_correcao) || 1,
        categoria_id: form.categoria_id || null,
        fornecedor_id: form.fornecedor_id || null,
        ativo: form.ativo,
      }
      const { error } = editando
        ? await supabase.from('insumos').update(payload).eq('id', editando.id)
        : await supabase.from('insumos').insert({ ...payload, restaurante_id: restaurante.id })
      if (error) throw error
    },
    onSuccess: () => {
      invalidar()
      toast.success(editando ? 'Insumo atualizado' : 'Insumo criado')
      setDialogOpen(false); setEditando(null); resetForm()
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('insumos').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); toast.success('Insumo excluído') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function resetForm() {
    setForm({ nome: '', unidade_compra: 'cx', unidade_uso: 'g', qtd_por_embalagem: '1000', preco_compra: '', fator_correcao: '1', categoria_id: '', fornecedor_id: '', ativo: true })
  }

  function abrir(item?: Insumo) {
    setEditando(item ?? null)
    if (item) {
      setForm({
        nome: item.nome,
        unidade_compra: item.unidade_compra,
        unidade_uso: item.unidade_uso,
        qtd_por_embalagem: item.qtd_por_embalagem?.toString() ?? '1',
        preco_compra: item.preco_compra?.toString() ?? '',
        fator_correcao: item.fator_correcao?.toString() ?? '1',
        categoria_id: item.categoria_id ?? '',
        fornecedor_id: item.fornecedor_id ?? '',
        ativo: item.ativo,
      })
    } else resetForm()
    setDialogOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Insumos"
        descricao="Matérias-primas e seus custos por unidade de uso"
        icon={Package}
        acaoLabel="Novo insumo"
        onAcao={() => abrir()}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>Insumos cadastrados</CardTitle>
          <div className="flex items-center gap-2">
            <Input
              placeholder="Buscar insumo…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-9 w-56"
            />
            <Button variante="contorno" tamanho="sm" onClick={() => navigate('/importacoes?tipo=nota_fiscal')}>
              <Upload className="h-4 w-4" /> Importar nota
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />
          ) : insumos && insumos.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Embalagem</TableHead>
                  <TableHead>Custo/unidade</TableHead>
                  <TableHead>Variação</TableHead>
                  <TableHead>Atualizado</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {insumos.map((i) => {
                  const v = variacao?.get(i.id)
                  return (
                    <TableRow key={i.id}>
                      <TableCell>
                        <div className="font-medium text-verde-950">{i.nome}</div>
                        <div className="text-xs text-slate-500">{i.unidade_compra} · uso em {i.unidade_uso}</div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {numero(i.qtd_por_embalagem)} {i.unidade_uso} por {i.unidade_compra}
                      </TableCell>
                      <TableCell className="font-medium">{moeda(i.custo_unitario)}<span className="text-xs text-slate-500">/{i.unidade_uso}</span></TableCell>
                      <TableCell>
                        {v != null ? (
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${v > 0 ? 'text-red-600' : v < 0 ? 'text-verde-700' : 'text-slate-500'}`}>
                            {v > 0 ? <TrendingUp className="h-3 w-3" /> : v < 0 ? <TrendingDown className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                            {v > 0 ? '+' : ''}{v.toFixed(1).replace('.', ',')}%
                          </span>
                        ) : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-slate-500">{tempoRelativo(i.preco_atualizado_em)}</TableCell>
                      <TableCell><Badge tom={i.ativo ? 'verde' : 'padrao'}>{i.ativo ? 'Ativo' : 'Inativo'}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variante="fantasma" tamanho="sm" title="Histórico de preços" onClick={() => setHistoricoInsumo(i)}><History className="h-4 w-4" /></Button>
                          <Button variante="fantasma" tamanho="sm" onClick={() => abrir(i)}><Edit2 className="h-4 w-4" /></Button>
                          <Button variante="fantasma" tamanho="sm" onClick={() => excluir.mutate(i.id)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={Package}
              titulo="Nenhum insumo cadastrado"
              descricao="Cadastre seus insumos manualmente ou importe uma nota fiscal para começar a precificar."
              acaoLabel="Cadastrar primeiro insumo"
              onAcao={() => abrir()}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar insumo' : 'Novo insumo'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Filé mignon" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="unidade_compra">Unidade de compra</Label>
              <Input id="unidade_compra" value={form.unidade_compra} onChange={(e) => setForm({ ...form, unidade_compra: e.target.value })} placeholder="cx, saco, kg…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preco_compra">Preço de compra (R$)</Label>
              <Input id="preco_compra" inputMode="decimal" value={form.preco_compra} onChange={(e) => setForm({ ...form, preco_compra: e.target.value })} placeholder="0,00" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="unidade_uso">Unidade de uso</Label>
              <Select id="unidade_uso" value={form.unidade_uso} onChange={(e) => setForm({ ...form, unidade_uso: e.target.value })}>
                {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qtd_por_embalagem">Qtd. por embalagem ({form.unidade_uso})</Label>
              <Input id="qtd_por_embalagem" inputMode="decimal" value={form.qtd_por_embalagem} onChange={(e) => setForm({ ...form, qtd_por_embalagem: e.target.value })} placeholder="1000" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fator_correcao">Fator de correção (FC)</Label>
              <Input id="fator_correcao" inputMode="decimal" value={form.fator_correcao} onChange={(e) => setForm({ ...form, fator_correcao: e.target.value })} placeholder="1,00" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="categoria_id">Categoria</Label>
              <Select id="categoria_id" value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}>
                <option value="">—</option>
                {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor_id">Fornecedor</Label>
              <Select id="fornecedor_id" value={form.fornecedor_id} onChange={(e) => setForm({ ...form, fornecedor_id: e.target.value })}>
                <option value="">—</option>
                {fornecedores?.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={() => salvar.mutate()} disabled={salvar.isPending || !form.nome.trim()}>
              {salvar.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(historicoInsumo)} onOpenChange={(o) => !o && setHistoricoInsumo(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Histórico de preços — {historicoInsumo?.nome}</DialogTitle>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto">
            {historico && historico.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Preço compra</TableHead>
                    <TableHead>Qtd/embalagem</TableHead>
                    <TableHead>FC</TableHead>
                    <TableHead>Custo/unidade</TableHead>
                    <TableHead>Origem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {historico.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell className="text-sm">{dataBR(h.data)}</TableCell>
                      <TableCell>{moeda(h.preco_compra)}</TableCell>
                      <TableCell>{numero(h.qtd_por_embalagem)}</TableCell>
                      <TableCell>{h.fator_correcao?.toString().replace('.', ',')}</TableCell>
                      <TableCell className="font-medium">{moeda(h.custo_unitario)}<span className="text-xs text-slate-500">/{historicoInsumo?.unidade_uso}</span></TableCell>
                      <TableCell><Badge tom={h.origem === 'nota' ? 'azul' : h.origem === 'inicial' ? 'padrao' : 'verde'}>{h.origem === 'nota' ? 'Nota' : h.origem === 'inicial' ? 'Inicial' : 'Manual'}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">Nenhum registro de preço ainda.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
