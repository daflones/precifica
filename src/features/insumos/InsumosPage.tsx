import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Package, Trash2, Edit2, Upload, History, Search, Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard, DeltaArrow, AnimatedButton } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { InsumoFormDialog } from '@/features/insumos/InsumoFormDialog'
import { moeda, numero, dataBR, tempoRelativo, erroAmigavel } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Insumo = Database['precifica']['Tables']['insumos']['Row']

export function InsumosPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(params.get('novo') === '1')
  const [editando, setEditando] = useState<Insumo | null>(null)
  const [historicoInsumo, setHistoricoInsumo] = useState<Insumo | null>(null)
  const [busca, setBusca] = useState('')

  useEffect(() => {
    if (params.get('novo') === '1') {
      params.delete('novo')
      setParams(params, { replace: true })
    }
  }, [params, setParams])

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

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('insumos').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); toast.success('Insumo excluído') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function abrir(item?: Insumo) {
    setEditando(item ?? null)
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

      <GlassCard padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/40 bg-white/30 px-5 py-3">
          <h3 className="text-sm font-semibold text-verde-950">Insumos cadastrados</h3>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Buscar insumo…"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="h-9 w-56 bg-white/70 pl-9"
              />
            </div>
            <AnimatedButton variante="secundario" tamanho="sm" glow onClick={() => navigate('/importacoes?tipo=nota_fiscal')}>
              <Upload className="h-4 w-4" /> Importar nota
            </AnimatedButton>
            <AnimatedButton tamanho="sm" onClick={() => abrir()}>
              <Plus className="h-4 w-4" /> Novo
            </AnimatedButton>
          </div>
        </div>
        <div className="p-2">
          {isLoading ? (
            <div className="glass h-40 animate-pulse rounded-3xl" />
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
                      <TableCell><DeltaArrow delta={v} /></TableCell>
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
        </div>
      </GlassCard>

      <InsumoFormDialog
        open={dialogOpen}
        onOpenChange={(o) => { setDialogOpen(o); if (!o) setEditando(null) }}
        insumo={editando}
      />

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
