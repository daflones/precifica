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
import { parseMoedaBR, erroAmigavel, capitalizar, moeda, convUnLocal, FAMILIA_UN } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Insumo = Database['precifica']['Tables']['insumos']['Row']
type Fornecedor = Database['precifica']['Tables']['fornecedores']['Row']

const UNIDADES_USO = ['kg', 'g', 'l', 'ml', 'un'] as const

const UNIDADES_COMPRA = ['un', 'cx', 'pct', 'saco', 'kg', 'g', 'L', 'ml', 'dz', 'lata', 'garrafa', 'fardo', 'bandeja', 'pote'] as const
const UNIDADE_OUTRA = '__outra__'

const CONVERSOES_QTD: Record<string, Record<string, { qtd: string; un: string }>> = {
  kg: { g: { qtd: '1', un: 'kg' } },
  L: { ml: { qtd: '1', un: 'l' } },
}

const formVazio = {
  nome: '', unidade_compra: 'cx', unidade_uso: 'g' as string, qtd_por_embalagem: '', emb_un: 'g' as string,
  preco_emb: '', preco_un: 'kg' as string, preco_un_val: '', precoFonte: 'emb' as 'emb' | 'un',
  fator_correcao: '1', categoria_id: '', fornecedor_id: '', ativo: true, sem_custo: false,
}

type FormInsumo = typeof formVazio

const fmtNum = (n: number) => String(Math.round(n * 1e6) / 1e6)

const compraNorm = (f: FormInsumo) => f.unidade_compra.trim().toLowerCase()
const compraEmFamilia = (f: FormInsumo) => (FAMILIA_UN[f.unidade_uso] ?? []).includes(compraNorm(f))

// Quantidade de unidade_uso contida em 1 unidade_compra
function qtdBaseForm(f: FormInsumo): number {
  return convUnLocal(parseMoedaBR(f.qtd_por_embalagem) || 0, f.emb_un, f.unidade_uso) ?? 0
}

// Preenche automaticamente o campo de preço que não foi o último editado
function sincronizarPreco(f: FormInsumo): FormInsumo {
  const qb = qtdBaseForm(f)
  const c1 = convUnLocal(1, f.preco_un, f.unidade_uso) ?? 1
  const pE = parseMoedaBR(f.preco_emb) || 0
  const pU = parseMoedaBR(f.preco_un_val) || 0
  if (f.precoFonte === 'un') {
    return { ...f, preco_emb: pU > 0 && qb > 0 ? fmtNum((pU / c1) * qb) : '' }
  }
  return { ...f, preco_un_val: pE > 0 && qb > 0 ? fmtNum((pE / qb) * c1) : '' }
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
      // exibe a embalagem na unidade mais legível: 5000 g → "5 kg"
      const base = insumo.qtd_por_embalagem ?? 1
      const uso = insumo.unidade_uso
      const unMaior = uso === 'g' ? 'kg' : uso === 'ml' ? 'l' : null
      const usarMaior = unMaior && base >= 1000 && base % 1000 === 0
      setForm(sincronizarPreco({
        nome: insumo.nome,
        unidade_compra: insumo.unidade_compra,
        unidade_uso: uso,
        qtd_por_embalagem: (usarMaior ? base / 1000 : base).toString(),
        emb_un: usarMaior ? unMaior! : uso,
        preco_emb: insumo.preco_compra?.toString() ?? '',
        preco_un: usarMaior ? unMaior! : uso,
        preco_un_val: '', precoFonte: 'emb',
        fator_correcao: insumo.fator_correcao?.toString() ?? '1',
        categoria_id: insumo.categoria_id ?? '',
        fornecedor_id: insumo.fornecedor_id ?? '',
        ativo: insumo.ativo,
        sem_custo: insumo.sem_custo ?? false,
      }))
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
        nome: capitalizar(form.nome),
        unidade_compra: form.unidade_compra.trim() || 'un',
        unidade_uso: form.unidade_uso,
        qtd_por_embalagem: qtdBaseForm(form) || 1,
        preco_compra: parseMoedaBR(form.preco_emb),
        fator_correcao: parseMoedaBR(form.fator_correcao) || 1,
        categoria_id: form.categoria_id || null,
        fornecedor_id: form.fornecedor_id || null,
        ativo: form.ativo,
        sem_custo: form.sem_custo,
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

  const emFam = compraEmFamilia(form)
  const qtdBase = qtdBaseForm(form)
  const c1 = convUnLocal(1, form.preco_un, form.unidade_uso) ?? 1
  const pE = parseMoedaBR(form.preco_emb) || 0
  const pU = parseMoedaBR(form.preco_un_val) || 0
  const custo = form.precoFonte === 'un' ? (c1 > 0 ? pU / c1 : 0) : (qtdBase > 0 ? pE / qtdBase : 0)

  const mudarPrecoUn = (nova: string) => {
    setForm(sincronizarPreco({ ...form, preco_un: nova }))
  }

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
                    const compraFisica = (FAMILIA_UN[form.unidade_uso] ?? []).includes(compra.toLowerCase())
                    const sugestao = CONVERSOES_QTD[compra]?.[form.unidade_uso]
                    setForm(sincronizarPreco({
                      ...form,
                      unidade_compra: compra,
                      ...(compraFisica
                        ? { qtd_por_embalagem: '1', emb_un: compra.toLowerCase() }
                        : sugestao ? { qtd_por_embalagem: sugestao.qtd, emb_un: sugestao.un } : {}),
                    }))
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
            <Label htmlFor="ins-unidade_uso">Unidade de uso</Label>
            <Select
              id="ins-unidade_uso"
              value={form.unidade_uso}
              onChange={(e) => {
                const uso = e.target.value
                const sugestao = CONVERSOES_QTD[form.unidade_compra]?.[uso]
                const precoUn = (FAMILIA_UN[uso] ?? [uso]).includes(form.preco_un) ? form.preco_un : uso
                setForm(sincronizarPreco({ ...form, unidade_uso: uso, emb_un: uso, preco_un: precoUn, ...(sugestao ? { qtd_por_embalagem: sugestao.qtd, emb_un: sugestao.un } : {}) }))
              }}
            >
              {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-qtd_por_embalagem">Conteúdo da embalagem</Label>
            <div className="flex gap-2">
              <Input
                id="ins-qtd_por_embalagem"
                inputMode="decimal"
                value={form.qtd_por_embalagem}
                onChange={(e) => setForm(sincronizarPreco({ ...form, qtd_por_embalagem: e.target.value }))}
                placeholder="5"
              />
              <Select
                className="w-24 shrink-0"
                value={form.emb_un}
                onChange={(e) => {
                  const nova = e.target.value
                  // Mantém o número digitado; fora da família, a unidade de uso acompanha
                  if (!(FAMILIA_UN[form.unidade_uso] ?? []).includes(nova)) {
                    setForm(sincronizarPreco({ ...form, emb_un: nova, unidade_uso: nova }))
                    return
                  }
                  setForm(sincronizarPreco({ ...form, emb_un: nova }))
                }}
              >
                {['un', 'kg', 'g', 'l', 'ml'].map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <p className="text-xs text-slate-500">
              {emFam && qtdBase === (convUnLocal(1, compraNorm(form), form.unidade_uso) ?? 1)
                ? `Comprado por ${compraNorm(form)} — 1 ${compraNorm(form)} = ${fmtNum(qtdBase)} ${form.unidade_uso}.`
                : `Quanto tem em 1 ${form.unidade_compra || 'un'} — ex.: pacote de 5 kg → 5 kg.`}
              {custo > 0 ? ` → custo ${moeda(custo)}/${form.unidade_uso}` : ''}
            </p>
            {emFam && qtdBase > 0 && qtdBase !== (convUnLocal(1, compraNorm(form), form.unidade_uso) ?? 1) && (
              <p className="text-xs text-amber-700">
                A embalagem tem conteúdo — prefira unidade de compra do tipo (pct, saco, cx…) em vez de "{form.unidade_compra}".
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-preco_emb">Preço da embalagem (R$)</Label>
            <Input
              id="ins-preco_emb"
              inputMode="decimal"
              value={form.preco_emb}
              onChange={(e) => setForm(sincronizarPreco({ ...form, preco_emb: e.target.value, precoFonte: 'emb' }))}
              placeholder="0,00"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ins-preco_un">ou preço por unidade</Label>
            <div className="flex gap-2">
              <Input
                id="ins-preco_un"
                inputMode="decimal"
                value={form.preco_un_val}
                onChange={(e) => setForm(sincronizarPreco({ ...form, preco_un_val: e.target.value, precoFonte: 'un' }))}
                placeholder="0,00"
              />
              <Select
                className="w-20 shrink-0"
                value={form.preco_un}
                onChange={(e) => {
                  const nova = e.target.value
                  if (!(FAMILIA_UN[form.unidade_uso] ?? []).includes(nova)) {
                    // preço por unidade fora da família: unidade de uso acompanha
                    setForm(sincronizarPreco({ ...form, preco_un: nova, unidade_uso: nova }))
                    return
                  }
                  mudarPrecoUn(nova)
                }}
              >
                {['un', 'kg', 'g', 'l', 'ml'].map((u) => <option key={u} value={u}>/ {u}</option>)}
              </Select>
            </div>
            {custo > 0 && <p className="text-xs text-slate-500">= {moeda(custo)}/{form.unidade_uso} de custo</p>}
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
          {insumo && (
            <div className="col-span-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.ativo}
                  onChange={(e) => setForm({ ...form, ativo: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-verde-700"
                />
                Ativo (desmarcar remove o insumo das listas de seleção)
              </label>
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.sem_custo}
                  onChange={(e) => setForm({ ...form, sem_custo: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-verde-700"
                />
                Sem custo (ex.: água, gelo — não marca o produto como "Dados incompletos")
              </label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variante="fantasma" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variante="primario" onClick={() => salvar.mutate()} disabled={salvar.isPending || !form.nome.trim() || !form.qtd_por_embalagem.trim()}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
