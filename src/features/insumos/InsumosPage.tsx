import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Package, Trash2, Edit2, Upload, History, Search, Plus, Calculator, Check, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard, DeltaArrow, AnimatedButton } from '@/components/glass'
import { Input, Select } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { InsumoFormDialog } from '@/features/insumos/InsumoFormDialog'
import { moeda, moedaCusto, numero, dataBR, tempoRelativo, erroAmigavel, parseMoedaBR, convUnLocal, FAMILIA_UN } from '@/lib/formatadores'
import type { Database } from '@/lib/database.types'

type Insumo = Database['precifica']['Tables']['insumos']['Row']
type LinhaEd = { id: string; nome: string; qtd: string; un: string; uso: string; compra: string; preco: string; custo: string; fonte: 'preco' | 'custo' }
const UNIDADES_EMB = ['un', 'kg', 'g', 'l', 'ml']
const UNIDADES_COMPRA_ED = ['un', 'cx', 'pct', 'saco', 'bdj', 'kg', 'g', 'l', 'ml', 'dz', 'lata', 'garrafa', 'fardo', 'bandeja', 'pote']

export function InsumosPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(params.get('novo') === '1')
  const [editando, setEditando] = useState<Insumo | null>(null)
  const [historicoInsumo, setHistoricoInsumo] = useState<Insumo | null>(null)
  const [detalheInsumo, setDetalheInsumo] = useState<Insumo | null>(null)
  const [busca, setBusca] = useState('')
  const [editCell, setEditCell] = useState<{ id: string; campo: 'emb' | 'preco' | 'custo' | 'nome'; qtd: string; un: string; uso: string; compra: string; valor: string } | null>(null)
  const [modoLista, setModoLista] = useState(false)
  const [editMap, setEditMap] = useState<Record<string, LinhaEd>>({})
  const [editLinha, setEditLinha] = useState<LinhaEd | null>(null)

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
      // Ativos primeiro, inativos sempre no fim da lista
      return (data ?? []).sort((a, b) => Number(b.ativo) - Number(a.ativo))
    },
  })


  const { data: usos } = useQuery({
    queryKey: ['insumos-uso', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('vw_insumo_uso')
        .select('insumo_id, n_produtos, n_preparos, n_outros, total_usos, produtos, preparos, outros')
        .eq('restaurante_id', restaurante!.id)
      return new Map((data ?? []).map((u) => [u.insumo_id, u]))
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

  // Onde o insumo é usado: produtos (ficha + outros custos) e pré-preparos
  const { data: usoDetalhe } = useQuery({
    queryKey: ['insumo-uso-detalhe', detalheInsumo?.id],
    enabled: Boolean(detalheInsumo?.id),
    queryFn: async () => {
      const insumoId = detalheInsumo!.id
      const [{ data: ficha }, { data: ppi }, { data: oc }] = await Promise.all([
        supabase.from('ficha_itens').select('produto_id').eq('insumo_id', insumoId),
        supabase.from('pre_preparo_itens').select('pre_preparo_id').eq('insumo_id', insumoId),
        supabase.from('produto_outros_custos').select('produto_id').eq('insumo_id', insumoId).eq('ativo', true),
      ])
      const prodIds = [...new Set([...(ficha ?? []).map((r) => r.produto_id), ...(oc ?? []).map((r) => r.produto_id)].filter(Boolean))] as string[]
      const ppIds = [...new Set((ppi ?? []).map((r) => r.pre_preparo_id).filter(Boolean))] as string[]
      const ocSet = new Set((oc ?? []).map((r) => r.produto_id).filter(Boolean))
      const [{ data: prods }, { data: pps }] = await Promise.all([
        prodIds.length ? supabase.from('produtos').select('id, nome, ativo').in('id', prodIds).order('nome') : Promise.resolve({ data: [] }),
        ppIds.length ? supabase.from('pre_preparos').select('id, nome, ativo').in('id', ppIds).order('nome') : Promise.resolve({ data: [] }),
      ])
      return {
        produtos: (prods ?? []).map((p) => ({ ...p, via_outros: ocSet.has(p.id) })),
        preparos: pps ?? [],
      }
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
    queryClient.invalidateQueries({ queryKey: ['insumos-uso'] })
    queryClient.invalidateQueries({ queryKey: ['insumo-uso-detalhe'] })
  }

  const excluir = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('insumos').delete().eq('id', id)
      if (!error) return 'excluido'
      // Insumo referenciado por fichas/itens não pode ser apagado — desativa
      if (error.code === '23503') {
        const { error: errDes } = await supabase.from('insumos').update({ ativo: false }).eq('id', id)
        if (errDes) throw errDes
        return 'desativado'
      }
      throw error
    },
    onSuccess: (res) => {
      invalidar()
      toast.success(res === 'desativado'
        ? 'Insumo em uso em fichas — foi desativado em vez de excluído'
        : 'Insumo excluído')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function abrir(item?: Insumo) {
    setEditando(item ?? null)
    setDialogOpen(true)
  }

  // Edição inline de embalagem, preço e custo na lista
  const salvarCampo = useMutation({
    mutationFn: async (c: { id: string; qtd?: number; preco?: number; uso?: string; compra?: string; nome?: string }) => {
      const { error } = await supabase.from('insumos').update({
        ...(c.qtd != null ? { qtd_por_embalagem: c.qtd } : {}),
        ...(c.preco != null ? { preco_compra: c.preco, preco_atualizado_em: new Date().toISOString() } : {}),
        ...(c.uso ? { unidade_uso: c.uso } : {}),
        ...(c.compra ? { unidade_compra: c.compra } : {}),
        ...(c.nome ? { nome: c.nome } : {}),
      }).eq('id', c.id)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); setEditCell(null) },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarEdit = (i: Insumo) => {
    if (!editCell) return
    if (editCell.campo === 'emb') {
      const uso = editCell.uso || i.unidade_uso
      const q = convUnLocal(parseMoedaBR(editCell.qtd) || 1, editCell.un, uso) ?? 1
      salvarCampo.mutate({ id: i.id, qtd: q, uso, compra: editCell.compra || i.unidade_compra })
    } else if (editCell.campo === 'nome') {
      const nome = editCell.valor.trim()
      if (nome) salvarCampo.mutate({ id: i.id, nome })
      else setEditCell(null)
    } else if (editCell.campo === 'preco') {
      salvarCampo.mutate({ id: i.id, preco: parseMoedaBR(editCell.valor) ?? 0 })
    } else {
      const custo = parseMoedaBR(editCell.valor) ?? 0
      salvarCampo.mutate({ id: i.id, preco: custo * (i.qtd_por_embalagem ?? 1) })
    }
  }

  const embExib = (i: Insumo) => {
    const base = i.qtd_por_embalagem ?? 1
    const unMaior = i.unidade_uso === 'g' ? 'kg' : i.unidade_uso === 'ml' ? 'l' : null
    const usarMaior = unMaior && base >= 1000
    return { qtd: usarMaior ? base / 1000 : base, un: usarMaior ? unMaior! : i.unidade_uso }
  }

  const keyEdit = (e: KeyboardEvent, i: Insumo) => {
    if (e.key === 'Enter') salvarEdit(i)
    if (e.key === 'Escape') setEditCell(null)
  }

  // Salva ao clicar FORA da célula — o dropdown nativo do select não gera
  // mousedown, então abrir a lista de unidades não dispara save prematuro.
  const cellEdRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (editCell?.campo !== 'emb') return
    const onDown = (e: MouseEvent) => {
      const alvo = cellEdRef.current
      if (alvo && !alvo.contains(e.target as Node)) {
        const i = insumos?.find((x) => x.id === editCell.id)
        if (i) salvarEdit(i)
      }
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editCell, insumos])

  // Edição em linha / em lista: embalagem + preço emb. + unidade + custo por un
  const linhaEdDe = (i: Insumo): LinhaEd => {
    const d = embExib(i)
    return {
      id: i.id, nome: i.nome, qtd: String(d.qtd), un: d.un, uso: i.unidade_uso, compra: i.unidade_compra,
      preco: i.preco_compra != null ? String(i.preco_compra) : '',
      custo: i.custo_unitario != null ? String(i.custo_unitario) : '',
      fonte: 'preco',
    }
  }

  const abrirEditLinha = (i: Insumo) => {
    setEditCell(null)
    setEditLinha(linhaEdDe(i))
  }

  // Botão da lista: abre os campos de todas as linhas para edição
  const iniciarEdicaoLista = () => {
    if (!insumos) return
    setEditCell(null)
    setEditLinha(null)
    setEditMap(Object.fromEntries(insumos.map((i) => [i.id, linhaEdDe(i)])))
    setModoLista(true)
  }

  // Atualiza a linha em edição — no mapa da lista ou na linha avulsa
  const updLinha = (l: LinhaEd) => {
    if (modoLista) setEditMap((m) => ({ ...m, [l.id]: l }))
    else setEditLinha(l)
  }

  const qtdBaseLinha = (l: LinhaEd) => convUnLocal(parseMoedaBR(l.qtd) || 0, l.un, l.uso) ?? 0

  // Mantém preço da embalagem e custo por unidade sincronizados; "fonte" = último editado
  const syncLinha = (l: LinhaEd): LinhaEd => {
    const qb = qtdBaseLinha(l)
    const p = parseMoedaBR(l.preco) || 0
    const c = parseMoedaBR(l.custo) || 0
    if (qb <= 0) return l
    return l.fonte === 'custo'
      ? { ...l, preco: c > 0 ? String(Math.round(c * qb * 1e6) / 1e6) : '' }
      : { ...l, custo: p > 0 ? String(Math.round((p / qb) * 1e6) / 1e6) : '' }
  }

  const salvarLinha = useMutation({
    mutationFn: async (l: LinhaEd) => {
      const qb = qtdBaseLinha(l) || 1
      const s = syncLinha(l)
      const preco = parseMoedaBR(l.fonte === 'custo' ? s.preco : l.preco) ?? 0
      const { error } = await supabase.from('insumos').update({
        nome: l.nome.trim() || undefined,
        qtd_por_embalagem: qb,
        unidade_uso: l.uso,
        unidade_compra: l.compra,
        preco_compra: preco,
        preco_atualizado_em: new Date().toISOString(),
      }).eq('id', l.id)
      if (error) throw error
    },
    onSuccess: () => {
      invalidar()
      if (!modoLista) setEditLinha(null)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const salvarTodos = useMutation({
    mutationFn: async () => {
      const agora = new Date().toISOString()
      const alterados = Object.values(editMap).filter((l) => {
        const i = insumos?.find((x) => x.id === l.id)
        if (!i) return false
        const qb = qtdBaseLinha(l) || 1
        const s = syncLinha(l)
        const preco = parseMoedaBR(l.fonte === 'custo' ? s.preco : l.preco) ?? 0
        return qb !== (i.qtd_por_embalagem ?? 1) || l.uso !== i.unidade_uso || preco !== (i.preco_compra ?? 0) || l.compra !== i.unidade_compra || (l.nome.trim() !== '' && l.nome.trim() !== i.nome)
      })
      const resultados = await Promise.all(alterados.map((l) => {
        const qb = qtdBaseLinha(l) || 1
        const s = syncLinha(l)
        const preco = parseMoedaBR(l.fonte === 'custo' ? s.preco : l.preco) ?? 0
        return supabase.from('insumos').update({
          nome: l.nome.trim() || undefined,
          qtd_por_embalagem: qb,
          unidade_uso: l.uso,
          unidade_compra: l.compra,
          preco_compra: preco,
          preco_atualizado_em: agora,
        }).eq('id', l.id)
      }))
      const erro = resultados.find((r) => r.error)?.error
      if (erro) throw erro
      return alterados.length
    },
    onSuccess: (n) => {
      invalidar()
      setModoLista(false)
      setEditMap({})
      toast.success(n > 0 ? `${n} insumo(s) atualizado(s)` : 'Nenhum valor alterado')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const keyLinha = (e: KeyboardEvent, el: LinhaEd) => {
    if (e.key === 'Enter') salvarLinha.mutate(el)
    if (e.key === 'Escape') setEditLinha(null)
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

      {usos && insumos && insumos.length > 0 && (() => {
        const ativos = insumos.filter((i) => i.ativo)
        const comUso = ativos
          .map((i) => ({ i, u: usos.get(i.id) }))
          .sort((a, b) => (b.u?.total_usos ?? 0) - (a.u?.total_usos ?? 0))
        const mais = comUso.filter((x) => (x.u?.total_usos ?? 0) > 0).slice(0, 5)
        const menos = [...comUso].sort((a, b) => (a.u?.total_usos ?? 0) - (b.u?.total_usos ?? 0)).slice(0, 5)
        const nomeUso = (u: { n_produtos: number | null; n_preparos: number | null; n_outros?: number | null } | undefined) =>
          `${u?.n_produtos ?? 0} prod · ${u?.n_preparos ?? 0} prep${(u?.n_outros ?? 0) ? ` · ${u!.n_outros} outros` : ''}`
        return (
          <div className="grid gap-4 md:grid-cols-2">
            <GlassCard>
              <h3 className="mb-2 text-sm font-semibold text-verde-950">Mais usados — prioridade de compra</h3>
              <div className="flex flex-wrap gap-2">
                {mais.length ? mais.map(({ i, u }) => (
                  <span key={i.id} className="rounded-full bg-verde-800/10 px-3 py-1 text-xs font-medium text-verde-800 ring-1 ring-verde-800/20" title={[u?.produtos && `Produtos: ${u.produtos}`, u?.preparos && `Pré-preparos: ${u.preparos}`, u?.outros && `Outros custos: ${u.outros}`].filter(Boolean).join('\n')}>
                    {i.nome} · {nomeUso(u)}
                  </span>
                )) : <span className="text-xs text-slate-500">Nenhum insumo em uso ainda.</span>}
              </div>
            </GlassCard>
            <GlassCard>
              <h3 className="mb-2 text-sm font-semibold text-verde-950">Menos usados — rever compra ou cadastro</h3>
              <div className="flex flex-wrap gap-2">
                {menos.map(({ i, u }) => (
                  <span key={i.id} className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${(u?.total_usos ?? 0) === 0 ? 'bg-amber-50 text-amber-800 ring-amber-300' : 'bg-white/60 text-slate-600 ring-white/60'}`} title={[u?.produtos && `Produtos: ${u.produtos}`, u?.preparos && `Pré-preparos: ${u.preparos}`].filter(Boolean).join('\n') || 'Sem vínculos'}>
                    {(u?.total_usos ?? 0) === 0 ? `${i.nome} · sem uso` : `${i.nome} · ${nomeUso(u)}`}
                  </span>
                ))}
              </div>
            </GlassCard>
          </div>
        )
      })()}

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
            {modoLista ? (
              <>
                <AnimatedButton tamanho="sm" onClick={() => salvarTodos.mutate()} disabled={salvarTodos.isPending}>
                  <Check className="h-4 w-4" /> {salvarTodos.isPending ? 'Salvando…' : 'Salvar tudo'}
                </AnimatedButton>
                <AnimatedButton variante="fantasma" tamanho="sm" onClick={() => { setModoLista(false); setEditMap({}) }}>
                  <X className="h-4 w-4" /> Cancelar
                </AnimatedButton>
              </>
            ) : (
              <AnimatedButton variante="secundario" tamanho="sm" onClick={iniciarEdicaoLista}>
                <Calculator className="h-4 w-4" /> Editar valores
              </AnimatedButton>
            )}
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
                  <TableHead className="px-2">Nome</TableHead>
                  <TableHead className="px-2">Embalagem</TableHead>
                  <TableHead className="px-2">Preço emb.</TableHead>
                  <TableHead className="px-2">Unidade</TableHead>
                  <TableHead className="px-2">Custo/un</TableHead>
                  <TableHead className="px-2">Usado em</TableHead>
                  <TableHead className="px-2">Variação</TableHead>
                  <TableHead className="px-2">Atualizado</TableHead>
                  <TableHead className="px-2">Status</TableHead>
                  <TableHead className="px-2 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {insumos.map((i) => {
                  const v = variacao?.get(i.id)
                  const el = modoLista ? (editMap[i.id] ?? linhaEdDe(i)) : (editLinha?.id === i.id ? editLinha : null)
                  return (
                    <TableRow key={i.id} className="cursor-pointer" onClick={() => setDetalheInsumo(i)}>
                      <TableCell className="px-2" onClick={(e) => e.stopPropagation()}>
                        {el ? (
                          <Input
                            className="h-8 w-44 font-medium"
                            value={el.nome}
                            onChange={(e) => updLinha({ ...el, nome: e.target.value })}
                            onKeyDown={(e) => keyLinha(e, el)}
                          />
                        ) : editCell?.id === i.id && editCell.campo === 'nome' ? (
                          <Input
                            className="h-8 w-44 font-medium"
                            autoFocus
                            value={editCell.valor}
                            onChange={(e) => setEditCell({ ...editCell, valor: e.target.value })}
                            onBlur={() => salvarEdit(i)}
                            onKeyDown={(e) => keyEdit(e, i)}
                          />
                        ) : (
                          <button
                            className="text-left underline-offset-2 hover:underline decoration-dashed"
                            title="Clique para renomear"
                            onClick={() => setEditCell({ id: i.id, campo: 'nome', qtd: '', un: '', uso: '', compra: '', valor: i.nome })}
                          >
                            <div className="font-medium text-verde-950">{i.nome}</div>
                            <div className="text-xs text-slate-500">{i.unidade_compra} · uso em {i.unidade_uso}</div>
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="px-2 text-sm" onClick={(e) => e.stopPropagation()}>
                        {el ? (
                          <div className="flex items-center gap-1">
                            <Input
                              className="h-8 w-20"
                              inputMode="decimal"
                              value={el.qtd}
                              onChange={(e) => updLinha(syncLinha({ ...el, qtd: e.target.value }))}
                              onKeyDown={(e) => keyLinha(e, el)}
                            />
                            <Select
                              className="h-8 w-[4.75rem] px-1.5 py-1"
                              value={el.un}
                              onChange={(e) => {
                                const nova = e.target.value
                                // Mantém o número; fora da família, a unidade de uso acompanha
                                if (!(FAMILIA_UN[el.uso] ?? []).includes(nova)) {
                                  updLinha(syncLinha({ ...el, un: nova, uso: nova }))
                                  return
                                }
                                updLinha(syncLinha({ ...el, un: nova }))
                              }}
                            >
                              {UNIDADES_EMB.map((u) => <option key={u} value={u}>{u}</option>)}
                            </Select>
                            <Select
                              className="h-8 w-[4.75rem] px-1.5 py-1"
                              title="Unidade de compra (por quê o preço é cobrado)"
                              value={el.compra}
                              onChange={(e) => updLinha(syncLinha({ ...el, compra: e.target.value }))}
                            >
                              {UNIDADES_COMPRA_ED.map((u) => <option key={u} value={u}>/{u}</option>)}
                              {el.compra && !UNIDADES_COMPRA_ED.includes(el.compra) && (
                                <option value={el.compra}>/{el.compra}</option>
                              )}
                            </Select>
                          </div>
                        ) : editCell?.id === i.id && editCell.campo === 'emb' ? (
                          <div
                            ref={cellEdRef}
                            className="flex items-center gap-1"
                            onKeyDown={(e) => keyEdit(e, i)}
                          >
                            <Input
                              className="h-8 w-20"
                              inputMode="decimal"
                              autoFocus
                              value={editCell.qtd}
                              onChange={(e) => setEditCell({ ...editCell, qtd: e.target.value })}
                            />
                            <Select
                              className="h-8 w-[4.75rem] px-1.5 py-1"
                              value={editCell.un}
                              onChange={(e) => {
                                const nova = e.target.value
                                // Mantém o número; fora da família, a unidade de uso acompanha
                                if (!(FAMILIA_UN[i.unidade_uso] ?? []).includes(nova)) {
                                  setEditCell({ ...editCell, un: nova, uso: nova })
                                  return
                                }
                                setEditCell({ ...editCell, un: nova, uso: i.unidade_uso })
                              }}
                            >
                              {UNIDADES_EMB.map((u) => <option key={u} value={u}>{u}</option>)}
                            </Select>
                            <Select
                              className="h-8 w-[4.75rem] px-1.5 py-1"
                              title="Unidade de compra (por quê o preço é cobrado)"
                              value={editCell.compra}
                              onChange={(e) => setEditCell({ ...editCell, compra: e.target.value })}
                            >
                              {UNIDADES_COMPRA_ED.map((u) => <option key={u} value={u}>/{u}</option>)}
                              {editCell.compra && !UNIDADES_COMPRA_ED.includes(editCell.compra) && (
                                <option value={editCell.compra}>/{editCell.compra}</option>
                              )}
                            </Select>
                          </div>
                        ) : (
                          <button
                            className="text-left underline-offset-2 hover:underline decoration-dashed whitespace-nowrap"
                            title="Editar embalagem"
                            onClick={() => { const d = embExib(i); setEditCell({ id: i.id, campo: 'emb', qtd: String(d.qtd), un: d.un, uso: i.unidade_uso, compra: i.unidade_compra, valor: '' }) }}
                          >
                            {numero(i.qtd_por_embalagem)} {i.unidade_uso} por {i.unidade_compra}
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {el ? (
                          <Input
                            className="h-8 w-24"
                            inputMode="decimal"
                            value={el.preco}
                            onChange={(e) => updLinha(syncLinha({ ...el, preco: e.target.value, fonte: 'preco' }))}
                            onKeyDown={(e) => keyLinha(e, el)}
                          />
                        ) : editCell?.id === i.id && editCell.campo === 'preco' ? (
                          <Input
                            className="h-8 w-24"
                            inputMode="decimal"
                            autoFocus
                            value={editCell.valor}
                            onChange={(e) => setEditCell({ ...editCell, valor: e.target.value })}
                            onBlur={() => salvarEdit(i)}
                            onKeyDown={(e) => keyEdit(e, i)}
                          />
                        ) : (
                          <button
                            className="underline-offset-2 hover:underline decoration-dashed"
                            title={`Editar preço por ${i.unidade_compra}`}
                            onClick={() => setEditCell({ id: i.id, campo: 'preco', qtd: '', un: '', uso: '', compra: '', valor: i.preco_compra != null ? String(i.preco_compra) : '' })}
                          >
                            {moeda(i.preco_compra ?? 0)}<span className="text-xs text-slate-500">/{i.unidade_compra}</span>
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="px-2" onClick={(e) => e.stopPropagation()}>
                        <Select
                          className="h-8 w-[4.75rem] px-1.5 py-1 text-center"
                          value={el ? el.uso : i.unidade_uso}
                          onChange={(e) => {
                            const uso = e.target.value
                            if (el) {
                              updLinha(syncLinha({ ...el, uso, un: (FAMILIA_UN[uso] ?? [uso]).includes(el.un) ? el.un : uso }))
                            } else {
                              const conv = convUnLocal(i.qtd_por_embalagem ?? 1, i.unidade_uso, uso)
                              salvarCampo.mutate({ id: i.id, uso, qtd: conv ?? i.qtd_por_embalagem ?? 1 })
                            }
                          }}
                        >
                          {['kg', 'g', 'l', 'ml', 'un'].map((u) => <option key={u} value={u}>{u}</option>)}
                        </Select>
                      </TableCell>
                      <TableCell className="px-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {el ? (
                          <Input
                            className="h-8 w-24"
                            inputMode="decimal"
                            value={el.custo}
                            onChange={(e) => updLinha(syncLinha({ ...el, custo: e.target.value, fonte: 'custo' }))}
                            onKeyDown={(e) => keyLinha(e, el)}
                          />
                        ) : editCell?.id === i.id && editCell.campo === 'custo' ? (
                          <Input
                            className="h-8 w-24"
                            inputMode="decimal"
                            autoFocus
                            value={editCell.valor}
                            onChange={(e) => setEditCell({ ...editCell, valor: e.target.value })}
                            onBlur={() => salvarEdit(i)}
                            onKeyDown={(e) => keyEdit(e, i)}
                          />
                        ) : (
                          <button
                            className="font-medium underline-offset-2 hover:underline decoration-dashed"
                            title={`Editar custo por ${i.unidade_uso}`}
                            onClick={() => setEditCell({ id: i.id, campo: 'custo', qtd: '', un: '', uso: '', compra: '', valor: i.custo_unitario != null ? String(i.custo_unitario) : '' })}
                          >
                            {moedaCusto(i.custo_unitario)}<span className="text-xs text-slate-500">/{i.unidade_uso}</span>
                            {i.sem_custo && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">grátis</span>}
                          </button>
                        )}
                      </TableCell>
                      <TableCell className="px-2 max-w-48">
                        {(() => {
                          const u = usos?.get(i.id)
                          if (!u || (u.total_usos ?? 0) === 0) return <span className="text-xs text-amber-700">sem uso</span>
                          const tip = [u.produtos && `Produtos: ${u.produtos}`, u.preparos && `Pré-preparos: ${u.preparos}`, u.outros && `Outros custos: ${u.outros}`].filter(Boolean).join('\n')
                          return (
                            <span className="text-xs text-slate-600" title={tip}>
                              {u.n_produtos} prod · {u.n_preparos} prep{(u.n_outros ?? 0) ? ` · ${u.n_outros} outros` : ''}
                            </span>
                          )
                        })()}
                      </TableCell>
                      <TableCell className="px-2"><DeltaArrow delta={v} /></TableCell>
                      <TableCell className="px-2 text-sm text-slate-500 whitespace-nowrap">{tempoRelativo(i.preco_atualizado_em)}</TableCell>
                      <TableCell className="px-2"><Badge tom={i.ativo ? 'verde' : 'padrao'}>{i.ativo ? 'Ativo' : 'Inativo'}</Badge></TableCell>
                      <TableCell className="px-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end">
                          {el ? (
                            <>
                              <button type="button" className="rounded-md p-1 hover:bg-white/70" title="Salvar valores" onClick={() => salvarLinha.mutate(el)}><Check className="h-4 w-4 text-verde-700" /></button>
                              <button type="button" className="rounded-md p-1 hover:bg-white/70" title="Cancelar" onClick={() => setEditLinha(null)}><X className="h-4 w-4" /></button>
                            </>
                          ) : (
                            <>
                              <button type="button" className="rounded-md p-1 hover:bg-white/70" title="Editar valores da linha" onClick={() => abrirEditLinha(i)}><Calculator className="h-4 w-4" /></button>
                              <button type="button" className="rounded-md p-1 hover:bg-white/70" title="Histórico de preços" onClick={() => setHistoricoInsumo(i)}><History className="h-4 w-4" /></button>
                              <button type="button" className="rounded-md p-1 hover:bg-white/70" title="Editar cadastro" onClick={() => abrir(i)}><Edit2 className="h-4 w-4" /></button>
                              <button type="button" className="rounded-md p-1 hover:bg-red-50" title="Excluir" onClick={() => excluir.mutate(i.id)}><Trash2 className="h-4 w-4 text-red-600" /></button>
                            </>
                          )}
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

      <Dialog open={Boolean(detalheInsumo)} onOpenChange={(o) => !o && setDetalheInsumo(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{detalheInsumo?.nome}</DialogTitle>
          </DialogHeader>
          {detalheInsumo && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                <div><span className="text-slate-500">Compra:</span> {detalheInsumo.unidade_compra}</div>
                <div><span className="text-slate-500">Uso:</span> {detalheInsumo.unidade_uso}</div>
                <div><span className="text-slate-500">Embalagem:</span> {numero(detalheInsumo.qtd_por_embalagem)} {detalheInsumo.unidade_uso}/{detalheInsumo.unidade_compra}</div>
                <div><span className="text-slate-500">Fator:</span> {detalheInsumo.fator_correcao?.toString().replace('.', ',') ?? '—'}</div>
                <div className="col-span-2"><span className="text-slate-500">Custo:</span> <span className="font-semibold text-verde-800">{moedaCusto(detalheInsumo.custo_unitario)}/{detalheInsumo.unidade_uso}</span> · atualizado {tempoRelativo(detalheInsumo.preco_atualizado_em)}</div>
              </div>
              <div className="space-y-3">
                <div>
                  <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Usado em produtos ({usoDetalhe?.produtos.length ?? 0})
                  </h4>
                  {usoDetalhe && usoDetalhe.produtos.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {usoDetalhe.produtos.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition hover:bg-verde-800/10 ${p.ativo ? 'bg-white/60 text-verde-900 ring-white/60' : 'bg-slate-100 text-slate-400 ring-slate-200 line-through'}`}
                          title={p.via_outros ? 'Via outros custos' : 'Na ficha técnica'}
                          onClick={() => { setDetalheInsumo(null); navigate(`/produtos/${p.id}`) }}
                        >
                          {p.nome}{p.via_outros && ' · outros custos'}
                        </button>
                      ))}
                    </div>
                  ) : <p className="text-xs text-slate-400">Nenhum produto usa este insumo.</p>}
                </div>
                <div>
                  <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Usado em pré-preparos ({usoDetalhe?.preparos.length ?? 0})
                  </h4>
                  {usoDetalhe && usoDetalhe.preparos.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {usoDetalhe.preparos.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition hover:bg-verde-800/10 ${p.ativo ? 'bg-white/60 text-verde-900 ring-white/60' : 'bg-slate-100 text-slate-400 ring-slate-200 line-through'}`}
                          onClick={() => { setDetalheInsumo(null); navigate(`/pre-preparos/${p.id}`) }}
                        >
                          {p.nome}
                        </button>
                      ))}
                    </div>
                  ) : <p className="text-xs text-slate-400">Nenhum pré-preparo usa este insumo.</p>}
                </div>
              </div>
            </div>
          )}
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
                      <TableCell className="font-medium">{moedaCusto(h.custo_unitario)}<span className="text-xs text-slate-500">/{historicoInsumo?.unidade_uso}</span></TableCell>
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
