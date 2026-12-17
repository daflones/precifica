import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { SelectCategoria } from '@/components/SelectCategoria'
import { parseMoedaBR, erroAmigavel } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Insumo = Database['precifica']['Tables']['insumos']['Row']
type Fornecedor = Database['precifica']['Tables']['fornecedores']['Row']

const UNIDADES_USO = ['g', 'ml', 'un'] as const

const UNIDADES_COMPRA = ['un', 'cx', 'pct', 'saco', 'kg', 'g', 'L', 'ml', 'dz', 'lata', 'garrafa', 'fardo', 'bandeja', 'pote'] as const
const UNIDADE_OUTRA = '__outra__'

const CONVERSOES_QTD: Record<string, Record<string, string>> = {
  kg: { g: '1000' },
  L: { ml: '1000' },
}

const formVazio = {
  nome: '', unidade_compra: 'cx', unidade_uso: 'g' as string, qtd_por_embalagem: '',
  preco_compra: '', fator_correcao: '1', categoria_id: '', fornecedor_id: '', ativo: true,
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  insumo?: Insumo | null
  onSalvo?: (id: string) => void
}

export function InsumoFormDialog({ open, onOpenChange, insumo, onSalvo }: Props) {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [form, setForm] = useState(formVazio)
  const [unidadeCustom, setUnidadeCustom] = useState(false)

  useEffect(() => {
    if (!open) return
    setUnidadeCustom(Boolean(insumo && !(UNIDADES_COMPRA as readonly string[]).includes(insumo.unidade_compra)))
    if (insumo) {
      setForm({
        nome: insumo.nome,
        unidade_compra: insumo.unidade_compra,
        unidade_uso: insumo.unidade_uso,
        qtd_por_embalagem: insumo.qtd_por_embalagem?.toString() ?? '1',
        preco_compra: insumo.preco_compra?.toString() ?? '',
        fator_correcao: insumo.fator_correcao?.toString() ?? '1',
        categoria_id: insumo.categoria_id ?? '',
        fornecedor_id: insumo.fornecedor_id ?? '',
        ativo: insumo.ativo,
      })
    } else {
      setForm(formVazio)
    }
  }, [open, insumo])

  const { data: fornecedores } = useQuery({
    queryKey: ['fornecedores', restaurante?.id],
    enabled: Boolean(restaurante?.id && open),
    queryFn: async () => {
      const { data } = await supabase.from('fornecedores').select('id, nome').eq('restaurante_id', restaurante!.id).order('nome')
      return (data ?? []) as Pick<Fornecedor, 'id' | 'nome'>[]
    },
  })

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
      const { data, error } = insumo
        ? await supabase.from('insumos').update(payload).eq('id', insumo.id).select('id').single()
        : await supabase.from('insumos').insert({ ...payload, restaurante_id: restaurante.id }).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ['insumos'] })
      queryClient.invalidateQueries({ queryKey: ['insumos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['insumos-variacao'] })
      queryClient.invalidateQueries({ queryKey: ['insumos-desatualizados'] })
      toast.success(insumo ? 'Insumo atualizado' : 'Insumo criado')
      onOpenChange(false)
      onSalvo?.(id)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const qtdObrigatoria = form.unidade_compra.trim() !== form.unidade_uso

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{insumo ? 'Editar insumo' : 'Novo insumo'}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="ins-nome">Nome</Label>
            <Input id="ins-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Filé mignon" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-unidade_compra">Unidade de compra</Label>
            {unidadeCustom ? (
              <div className="flex gap-2">
                <Input
                  id="ins-unidade_compra"
                  autoFocus
                  value={form.unidade_compra}
                  onChange={(e) => setForm({ ...form, unidade_compra: e.target.value })}
                  placeholder="Ex.: bdj, lata…"
                />
                <Button variante="fantasma" onClick={() => { setUnidadeCustom(false); setForm({ ...form, unidade_compra: 'cx' }) }}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Select
                id="ins-unidade_compra"
                value={form.unidade_compra}
                onChange={(e) => {
                  if (e.target.value === UNIDADE_OUTRA) {
                    setUnidadeCustom(true)
                    setForm({ ...form, unidade_compra: '' })
                  } else {
                    const compra = e.target.value
                    const sugestao = CONVERSOES_QTD[compra]?.[form.unidade_uso]
                    setForm({ ...form, unidade_compra: compra, ...(sugestao ? { qtd_por_embalagem: sugestao } : {}) })
                  }
                }}
              >
                {UNIDADES_COMPRA.map((u) => <option key={u} value={u}>{u}</option>)}
                {form.unidade_compra && !(UNIDADES_COMPRA as readonly string[]).includes(form.unidade_compra) && (
                  <option value={form.unidade_compra}>{form.unidade_compra}</option>
                )}
                <option value={UNIDADE_OUTRA}>Personalizar…</option>
              </Select>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-preco_compra">Preço de compra (R$)</Label>
            <Input id="ins-preco_compra" inputMode="decimal" value={form.preco_compra} onChange={(e) => setForm({ ...form, preco_compra: e.target.value })} placeholder="0,00" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-unidade_uso">Unidade de uso</Label>
            <Select
              id="ins-unidade_uso"
              value={form.unidade_uso}
              onChange={(e) => {
                const uso = e.target.value
                const sugestao = CONVERSOES_QTD[form.unidade_compra]?.[uso]
                setForm({ ...form, unidade_uso: uso, ...(sugestao ? { qtd_por_embalagem: sugestao } : {}) })
              }}
            >
              {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-qtd_por_embalagem">
              Qtd. por embalagem ({form.unidade_uso}){qtdObrigatoria ? '' : ' (opcional)'}
            </Label>
            <Input id="ins-qtd_por_embalagem" inputMode="decimal" value={form.qtd_por_embalagem} onChange={(e) => setForm({ ...form, qtd_por_embalagem: e.target.value })} placeholder="1000" />
            {qtdObrigatoria && !form.qtd_por_embalagem.trim() && (
              <p className="text-xs text-slate-500">Obrigatória quando a unidade de compra difere da de uso.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-fator_correcao">Fator de correção (FC)</Label>
            <Input id="ins-fator_correcao" inputMode="decimal" value={form.fator_correcao} onChange={(e) => setForm({ ...form, fator_correcao: e.target.value })} placeholder="1,00" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-categoria_id">Categoria</Label>
            <SelectCategoria id="ins-categoria_id" tipo="insumo" value={form.categoria_id} onChange={(v) => setForm({ ...form, categoria_id: v })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-fornecedor_id">Fornecedor</Label>
            <Select id="ins-fornecedor_id" value={form.fornecedor_id} onChange={(e) => setForm({ ...form, fornecedor_id: e.target.value })}>
              <option value="">—</option>
              {fornecedores?.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variante="fantasma" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variante="primario" onClick={() => salvar.mutate()} disabled={salvar.isPending || !form.nome.trim() || (qtdObrigatoria && !form.qtd_por_embalagem.trim())}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
