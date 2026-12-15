import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowLeft, Loader2, RefreshCw, Save, Trash2, CheckCircle2, Plus,
  AlertTriangle, FileText, Inbox,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { GlassCard } from '@/components/glass'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { moeda, numero, dataBR, parseNumeroBR, parseMoedaBR, erroAmigavel } from '@/lib/formatadores'
import type { Database, Json } from '@/lib/database.types'

type Importacao = Database['precifica']['Tables']['importacoes']['Row']
type Item = Database['precifica']['Tables']['importacao_itens']['Row']
type InsumoOpt = Pick<Database['precifica']['Tables']['insumos']['Row'], 'id' | 'nome' | 'unidade_uso'>
type PrePreparoOpt = Pick<Database['precifica']['Tables']['pre_preparos']['Row'], 'id' | 'nome'>
type ItemUpdate = Database['precifica']['Tables']['importacao_itens']['Update']

const TIPOS: Record<string, string> = {
  nota_fiscal: 'Nota fiscal',
  ficha_produto: 'Ficha de produto',
  ficha_preparo: 'Ficha de pré-preparo',
}

const STATUS: Record<string, { label: string; tom: 'verde' | 'ambar' | 'vermelho' | 'azul' | 'padrao' }> = {
  processando: { label: 'Processando', tom: 'azul' },
  em_revisao: { label: 'Em revisão', tom: 'ambar' },
  confirmada: { label: 'Confirmada', tom: 'verde' },
  descartada: { label: 'Descartada', tom: 'padrao' },
  erro: { label: 'Erro', tom: 'vermelho' },
}

const STATUS_LINHA: Record<string, { label: string; tom: 'verde' | 'ambar' | 'vermelho' | 'azul' | 'padrao' }> = {
  vinculado: { label: 'Vinculado', tom: 'verde' },
  atencao: { label: 'Atenção', tom: 'ambar' },
  novo: { label: 'Novo', tom: 'azul' },
}

const ACOES = [
  { valor: 'vincular', label: 'Vincular a existente' },
  { valor: 'criar', label: 'Criar novo insumo' },
  { valor: 'ignorar', label: 'Ignorar linha' },
] as const

const UNIDADES_USO = ['g', 'ml', 'un'] as const

interface Edicao {
  quantidade?: string
  valor_unitario?: string
  qtd_por_embalagem?: string
  unidade?: string
  insumo_id?: string | null
  pre_preparo_id?: string | null
  acao?: string
  dados_novo_insumo?: Json | null
}

interface CabecalhoFicha {
  nome?: string
  categoria?: string | null
  rendimento?: number | null
  unidade_rendimento?: string | null
}

function numStr(n: number | null | undefined): string {
  if (n == null) return ''
  return String(n).replace('.', ',')
}

export function RevisaoImportacao() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()

  const [edicoes, setEdicoes] = useState<Record<string, Edicao>>({})
  const [buscaInsumo, setBuscaInsumo] = useState('')
  const [novoItem, setNovoItem] = useState<Item | null>(null)
  const [confirmDescartar, setConfirmDescartar] = useState(false)
  const [formInsumo, setFormInsumo] = useState({
    nome: '', unidade_compra: 'un', unidade_uso: 'un', qtd_por_embalagem: '1',
    fator_correcao: '1', preco_compra: '',
  })

  const { data: imp, isLoading, error } = useQuery({
    queryKey: ['importacao', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<Importacao> => {
      const { data, error } = await supabase.from('importacoes').select('*').eq('id', id!).single()
      if (error) throw error
      return data
    },
    refetchInterval: (q) => (q.state.data?.status === 'processando' ? 3000 : false),
  })

  // Realtime: a função de extração roda em background; escuta o UPDATE
  // para a tela virar de "processando" para "em_revisao" sem polling.
  useEffect(() => {
    if (!id) return
    const channel = supabase
      .channel(`importacao:${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'precifica', table: 'importacoes', filter: `id=eq.${id}` },
        (payload) => {
          queryClient.setQueryData(['importacao', id], payload.new)
          queryClient.invalidateQueries({ queryKey: ['importacao-itens', id] })
          queryClient.invalidateQueries({ queryKey: ['importacoes'] })
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, queryClient])

  const status = imp?.status ?? ''
  const editavel = status === 'em_revisao'
  const ehFicha = imp?.tipo === 'ficha_produto' || imp?.tipo === 'ficha_preparo'

  const { data: itens, isLoading: carregandoItens } = useQuery({
    queryKey: ['importacao-itens', id],
    enabled: Boolean(id) && Boolean(imp) && status !== 'processando',
    queryFn: async (): Promise<Item[]> => {
      const { data, error } = await supabase
        .from('importacao_itens')
        .select('*')
        .eq('importacao_id', id!)
        .order('ordem', { ascending: true })
      if (error) throw error
      return data ?? []
    },
  })

  const { data: insumos } = useQuery({
    queryKey: ['insumos-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id) && Boolean(imp),
    queryFn: async (): Promise<InsumoOpt[]> => {
      const { data, error } = await supabase
        .from('insumos')
        .select('id, nome, unidade_uso')
        .eq('restaurante_id', restaurante!.id)
        .eq('ativo', true)
        .order('nome')
      if (error) throw error
      return data ?? []
    },
  })

  const { data: prePreparos } = useQuery({
    queryKey: ['pre-preparos-opcoes', restaurante?.id],
    enabled: Boolean(restaurante?.id) && Boolean(imp) && ehFicha,
    queryFn: async (): Promise<PrePreparoOpt[]> => {
      const { data, error } = await supabase
        .from('pre_preparos')
        .select('id, nome')
        .eq('restaurante_id', restaurante!.id)
        .eq('ativo', true)
        .order('nome')
      if (error) throw error
      return data ?? []
    },
  })

  const insumosFiltrados = useMemo(() => {
    const t = buscaInsumo.trim().toLowerCase()
    if (!t) return insumos ?? []
    return (insumos ?? []).filter((i) => i.nome.toLowerCase().includes(t))
  }, [insumos, buscaInsumo])

  function ed(item: Item): Edicao {
    return edicoes[item.id] ?? {}
  }

  function setEd(itemId: string, patch: Edicao) {
    setEdicoes((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }))
  }

  const resumo = useMemo(() => {
    const r = { vinculado: 0, atencao: 0, novo: 0, ignorado: 0 }
    for (const it of itens ?? []) {
      const a = edicoes[it.id]?.acao ?? it.acao ?? 'vincular'
      if (a === 'ignorar') { r.ignorado++; continue }
      if (it.status_linha === 'vinculado') r.vinculado++
      else if (it.status_linha === 'atencao') r.atencao++
      else r.novo++
    }
    return r
  }, [itens, edicoes])

  const temItensValidos = useMemo(
    () => (itens ?? []).some((it) => (edicoes[it.id]?.acao ?? it.acao ?? 'vincular') !== 'ignorar'),
    [itens, edicoes],
  )

  function payloadEdicao(e: Edicao): ItemUpdate {
    const p: ItemUpdate = {}
    if (e.quantidade !== undefined) {
      p.quantidade = e.quantidade.trim() === '' ? null : parseNumeroBR(e.quantidade)
    }
    if (e.valor_unitario !== undefined) {
      p.valor_unitario = e.valor_unitario.trim() === '' ? null : parseMoedaBR(e.valor_unitario)
    }
    if (e.qtd_por_embalagem !== undefined) {
      p.qtd_por_embalagem = e.qtd_por_embalagem.trim() === '' ? null : parseNumeroBR(e.qtd_por_embalagem)
    }
    if (e.unidade !== undefined) p.unidade = e.unidade.trim() || null
    if (e.insumo_id !== undefined) p.insumo_id = e.insumo_id || null
    if (e.pre_preparo_id !== undefined) p.pre_preparo_id = e.pre_preparo_id || null
    if (e.acao !== undefined) p.acao = e.acao
    if (e.dados_novo_insumo !== undefined) p.dados_novo_insumo = e.dados_novo_insumo
    return p
  }

  async function salvarEdicoes(): Promise<void> {
    const entradas = Object.entries(edicoes)
    if (entradas.length === 0) return
    const resultados = await Promise.all(
      entradas.map(([itemId, e]) => {
        const payload = payloadEdicao(e)
        if (Object.keys(payload).length === 0) return Promise.resolve({ error: null })
        return supabase.from('importacao_itens').update(payload).eq('id', itemId)
      }),
    )
    const falha = resultados.find((r) => r.error)
    if (falha?.error) throw falha.error
  }

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['importacao', id] })
    queryClient.invalidateQueries({ queryKey: ['importacao-itens', id] })
    queryClient.invalidateQueries({ queryKey: ['importacoes'] })
    queryClient.invalidateQueries({ queryKey: ['insumos'] })
    queryClient.invalidateQueries({ queryKey: ['insumos-opcoes'] })
  }

  const salvarRascunho = useMutation({
    mutationFn: salvarEdicoes,
    onSuccess: () => {
      setEdicoes({})
      invalidar()
      toast.success('Rascunho salvo')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const descartar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('importacoes').update({ status: 'descartada' }).eq('id', id!)
      if (error) throw error
    },
    onSuccess: () => { invalidar(); toast.success('Importação descartada') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const tentarNovamente = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: id } })
      if (error) throw error
    },
    onSuccess: () => { invalidar(); toast.success('Processamento reiniciado') },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const confirmar = useMutation({
    mutationFn: async () => {
      await salvarEdicoes()
      const { data, error } = imp!.tipo === 'nota_fiscal'
        ? await supabase.rpc('confirmar_importacao_nota', { p_importacao_id: id! })
        : await supabase.rpc('confirmar_importacao_ficha', { p_importacao_id: id! })
      if (error) throw error
      return data as Record<string, unknown> | null
    },
    onSuccess: (data) => {
      setEdicoes({})
      invalidar()
      const partes: string[] = []
      if (typeof data?.insumos_criados === 'number') partes.push(`${data.insumos_criados} insumo(s) criado(s)`)
      if (typeof data?.insumos_atualizados === 'number') partes.push(`${data.insumos_atualizados} atualizado(s)`)
      if (typeof data?.itens === 'number') partes.push(`${data.itens} item(ns) na ficha`)
      toast.success(`Importação confirmada${partes.length ? ` — ${partes.join(', ')}` : ''}`)
      navigate('/importacoes')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const criarInsumo = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id || !novoItem) throw new Error('Dados incompletos')
      const { data, error } = await supabase
        .from('insumos')
        .insert({
          restaurante_id: restaurante.id,
          nome: formInsumo.nome.trim(),
          unidade_compra: formInsumo.unidade_compra.trim() || 'un',
          unidade_uso: formInsumo.unidade_uso,
          qtd_por_embalagem: parseNumeroBR(formInsumo.qtd_por_embalagem) || 1,
          fator_correcao: parseNumeroBR(formInsumo.fator_correcao) || 1,
          preco_compra: formInsumo.preco_compra.trim() ? parseMoedaBR(formInsumo.preco_compra) : 0,
          ativo: true,
        })
        .select('id')
        .single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (novoId) => {
      if (novoItem) {
        setEd(novoItem.id, {
          insumo_id: novoId,
          pre_preparo_id: null,
          acao: 'vincular',
          dados_novo_insumo: null,
        })
      }
      queryClient.invalidateQueries({ queryKey: ['insumos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['insumos'] })
      toast.success('Insumo criado e vinculado à linha')
      setNovoItem(null)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  function abrirCriarInsumo(item: Item) {
    const d = (item.dados_novo_insumo ?? {}) as Record<string, unknown>
    setFormInsumo({
      nome: String(d.nome ?? item.descricao_original ?? ''),
      unidade_compra: String(d.unidade_compra ?? item.unidade ?? 'un'),
      unidade_uso: UNIDADES_USO.includes(String(d.unidade_uso) as (typeof UNIDADES_USO)[number])
        ? String(d.unidade_uso)
        : 'un',
      qtd_por_embalagem: numStr(typeof d.qtd_por_embalagem === 'number' ? d.qtd_por_embalagem : item.qtd_por_embalagem) || '1',
      fator_correcao: numStr(typeof d.fator_correcao === 'number' ? d.fator_correcao : null) || '1',
      preco_compra: numStr(item.valor_unitario),
    })
    setNovoItem(item)
  }

  const cabecalho = (imp?.cabecalho ?? null) as CabecalhoFicha | null
  const st = STATUS[status] ?? STATUS.erro
  const titulo = imp
    ? (imp.tipo === 'nota_fiscal' ? (imp.fornecedor_nome ?? 'Nota fiscal') : (cabecalho?.nome ?? TIPOS[imp.tipo] ?? 'Importação'))
    : 'Importação'

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error || !imp) {
    return (
      <div className="space-y-6">
        <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/importacoes')}>
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Button>
        <EmptyState icon={AlertTriangle} titulo="Importação não encontrada" descricao={erroAmigavel(error)} acaoLabel="Voltar às importações" onAcao={() => navigate('/importacoes')} />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Button variante="fantasma" tamanho="sm" onClick={() => navigate('/importacoes')} className="mt-1">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-verde-950">
            <FileText className="h-6 w-6 text-ambar-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold text-verde-950">{titulo}</h1>
              <Badge tom={st.tom}>
                {status === 'processando' && <Loader2 className="h-3 w-3 animate-spin" />}
                {st.label}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {TIPOS[imp.tipo] ?? imp.tipo} · {dataBR(imp.criado_em)}
              {imp.formato ? ` · formato ${imp.formato.toUpperCase()}` : ''}
            </p>
          </div>
        </div>
        {editavel && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variante="contorno" tamanho="sm" onClick={() => salvarRascunho.mutate()} disabled={salvarRascunho.isPending}>
              {salvarRascunho.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salvar rascunho
            </Button>
            <Button
              variante="fantasma" tamanho="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => setConfirmDescartar(true)}
              disabled={descartar.isPending}
            >
              {descartar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Descartar
            </Button>
            <Button variante="primario" tamanho="sm" onClick={() => confirmar.mutate()} disabled={confirmar.isPending || !temItensValidos}>
              {confirmar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirmar
            </Button>
          </div>
        )}
      </div>

      <GlassCard>
        <h3 className="mb-3 text-sm font-semibold text-verde-950">Dados do documento</h3>
        <div>
          {imp.tipo === 'nota_fiscal' ? (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Fornecedor</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">{imp.fornecedor_nome ?? '—'}</dd>
                {imp.fornecedor_cnpj && <dd className="text-xs text-slate-500">{imp.fornecedor_cnpj}</dd>}
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Número / Emissão</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">
                  {imp.numero_nota ? `NF ${imp.numero_nota}` : '—'}
                  {imp.data_emissao ? ` · ${dataBR(imp.data_emissao)}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Chave de acesso</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950 break-all">{imp.chave_acesso ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Valor total</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">{moeda(imp.valor_total)}</dd>
              </div>
            </dl>
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Nome</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">{cabecalho?.nome ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Categoria</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">{cabecalho?.categoria ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Rendimento</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">
                  {cabecalho?.rendimento != null ? `${numero(cabecalho.rendimento)} ${cabecalho.unidade_rendimento ?? ''}`.trim() : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Unidade de rendimento</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">{cabecalho?.unidade_rendimento ?? '—'}</dd>
              </div>
            </dl>
          )}
        </div>
      </GlassCard>

      {status === 'processando' && (
        <GlassCard>
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-verde-700" />
            <div>
              <h3 className="text-base font-semibold text-verde-950">Extraindo dados do documento</h3>
              <p className="mt-1 text-sm text-slate-500">
                Isso pode levar alguns instantes. A página atualiza automaticamente.
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {status === 'erro' && (
        <GlassCard className="border-red-200/70 bg-red-50/60">
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <AlertTriangle className="h-10 w-10 text-red-600" />
            <div>
              <h3 className="text-base font-semibold text-red-800">Falha ao processar a importação</h3>
              <p className="mt-1 max-w-lg text-sm text-red-700">{imp.erro_msg ?? 'Erro desconhecido.'}</p>
            </div>
            <Button variante="contorno" tamanho="sm" onClick={() => tentarNovamente.mutate()} disabled={tentarNovamente.isPending}>
              {tentarNovamente.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Tentar novamente
            </Button>
          </div>
        </GlassCard>
      )}

      {status !== 'processando' && status !== 'erro' && (
        <GlassCard>
          <div className="mb-3 flex flex-row flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-verde-950">Itens extraídos ({itens?.length ?? 0})</h3>
            {editavel && (
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Filtrar insumos…"
                  value={buscaInsumo}
                  onChange={(e) => setBuscaInsumo(e.target.value)}
                  className="h-9 w-52"
                />
              </div>
            )}
          </div>
          <div>
            {carregandoItens ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : itens && itens.length > 0 ? (
              <>
                {editavel && imp.tipo === 'nota_fiscal' && (
                  <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {([
                      ['Vinculados', resumo.vinculado, 'text-verde-700'],
                      ['Atenção', resumo.atencao, 'text-amber-600'],
                      ['Novos', resumo.novo, 'text-sky-700'],
                      ['Ignorados', resumo.ignorado, 'text-slate-500'],
                    ] as const).map(([label, valor, cor]) => (
                      <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
                        <div className={`text-xl font-semibold ${cor}`}>{valor}</div>
                        <div className="text-xs text-slate-500">{label}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Descrição original</TableHead>
                        <TableHead>Código fornecedor</TableHead>
                        <TableHead className="w-28">Qtd</TableHead>
                        <TableHead className="w-20">Unidade</TableHead>
                        <TableHead className="w-32">Valor unit.</TableHead>
                        {imp.tipo === 'nota_fiscal' && <TableHead className="w-28">Qtd/embalagem</TableHead>}
                        <TableHead>Status</TableHead>
                        <TableHead className="min-w-44">Vínculo</TableHead>
                        {ehFicha && <TableHead className="min-w-40">Pré-preparo</TableHead>}
                        <TableHead className="min-w-40">Ação</TableHead>
                        {editavel && <TableHead className="w-28 text-right">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itens.map((item) => {
                        const e = ed(item)
                        const linha = STATUS_LINHA[item.status_linha] ?? { label: item.status_linha, tom: 'padrao' as const }
                        const acaoAtual = e.acao ?? item.acao ?? 'vincular'
                        const podeCriar = item.status_linha === 'novo' || acaoAtual === 'criar' || item.acao === 'criar'
                        return (
                          <TableRow key={item.id} className={acaoAtual === 'ignorar' ? 'opacity-50' : undefined}>
                            <TableCell className="text-xs text-slate-400">{item.ordem + 1}</TableCell>
                            <TableCell className="max-w-64">
                              <div className="font-medium text-verde-950">{item.descricao_original}</div>
                              {typeof (item.dados_novo_insumo as any)?.nome === 'string' && item.status_linha === 'novo' && (
                                <div className="text-xs text-slate-400">sugestão: {(item.dados_novo_insumo as any).nome}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-slate-500">{item.codigo_fornecedor ?? '—'}</TableCell>
                            <TableCell>
                              {editavel ? (
                                <Input
                                  className="h-8 w-24 text-sm"
                                  inputMode="decimal"
                                  value={e.quantidade ?? numStr(item.quantidade)}
                                  onChange={(ev) => setEd(item.id, { quantidade: ev.target.value })}
                                />
                              ) : numero(item.quantidade)}
                            </TableCell>
                            <TableCell className="text-sm">{item.unidade ?? '—'}</TableCell>
                            <TableCell>
                              {editavel ? (
                                <Input
                                  className="h-8 w-28 text-sm"
                                  inputMode="decimal"
                                  placeholder="0,00"
                                  value={e.valor_unitario ?? numStr(item.valor_unitario)}
                                  onChange={(ev) => setEd(item.id, { valor_unitario: ev.target.value })}
                                />
                              ) : moeda(item.valor_unitario)}
                            </TableCell>
                            {imp.tipo === 'nota_fiscal' && (
                              <TableCell>
                                {editavel ? (
                                  <Input
                                    className="h-8 w-24 text-sm"
                                    inputMode="decimal"
                                    value={e.qtd_por_embalagem ?? numStr(item.qtd_por_embalagem)}
                                    onChange={(ev) => setEd(item.id, { qtd_por_embalagem: ev.target.value })}
                                  />
                                ) : numero(item.qtd_por_embalagem)}
                              </TableCell>
                            )}
                            <TableCell>
                              <Badge tom={linha.tom}>{linha.label}</Badge>
                            </TableCell>
                            <TableCell>
                              {editavel ? (
                                <Select
                                  className="h-8 text-sm"
                                  value={e.insumo_id !== undefined ? (e.insumo_id ?? '') : (item.insumo_id ?? '')}
                                  disabled={acaoAtual === 'ignorar'}
                                  onChange={(ev) =>
                                    setEd(item.id, {
                                      insumo_id: ev.target.value,
                                      ...(ev.target.value ? { pre_preparo_id: null } : {}),
                                    })
                                  }
                                >
                                  <option value="">— Selecione —</option>
                                  {insumosFiltrados.map((i) => (
                                    <option key={i.id} value={i.id}>{i.nome} ({i.unidade_uso})</option>
                                  ))}
                                </Select>
                              ) : (
                                <span className="text-sm">
                                  {insumos?.find((i) => i.id === item.insumo_id)?.nome ?? (item.insumo_id ? 'Insumo vinculado' : '—')}
                                </span>
                              )}
                            </TableCell>
                            {ehFicha && (
                              <TableCell>
                                {editavel ? (
                                  <Select
                                    className="h-8 text-sm"
                                    value={e.pre_preparo_id !== undefined ? (e.pre_preparo_id ?? '') : (item.pre_preparo_id ?? '')}
                                    disabled={acaoAtual === 'ignorar'}
                                    onChange={(ev) =>
                                      setEd(item.id, {
                                        pre_preparo_id: ev.target.value,
                                        ...(ev.target.value ? { insumo_id: null } : {}),
                                      })
                                    }
                                  >
                                    <option value="">— Nenhum —</option>
                                    {prePreparos?.map((p) => (
                                      <option key={p.id} value={p.id}>{p.nome}</option>
                                    ))}
                                  </Select>
                                ) : (
                                  <span className="text-sm">
                                    {prePreparos?.find((p) => p.id === item.pre_preparo_id)?.nome ?? (item.pre_preparo_id ? 'Pré-preparo vinculado' : '—')}
                                  </span>
                                )}
                              </TableCell>
                            )}
                            <TableCell>
                              {editavel ? (
                                <Select
                                  className="h-8 text-sm"
                                  value={acaoAtual}
                                  onChange={(ev) => setEd(item.id, { acao: ev.target.value })}
                                >
                                  {ACOES.map((a) => <option key={a.valor} value={a.valor}>{a.label}</option>)}
                                </Select>
                              ) : (
                                <span className="text-sm text-slate-500">
                                  {ACOES.find((a) => a.valor === acaoAtual)?.label ?? acaoAtual}
                                </span>
                              )}
                            </TableCell>
                            {editavel && (
                              <TableCell className="text-right">
                                {podeCriar && acaoAtual !== 'ignorar' && (
                                  <Button variante="fantasma" tamanho="sm" onClick={() => abrirCriarInsumo(item)} title="Criar insumo rápido">
                                    <Plus className="h-4 w-4" /> Novo
                                  </Button>
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            ) : (
              <EmptyState
                icon={Inbox}
                titulo="Nenhum item extraído"
                descricao="A extração não encontrou itens neste documento. Você pode tentar novamente ou descartar a importação."
              />
            )}
          </div>
        </GlassCard>
      )}

      <Dialog open={Boolean(novoItem)} onOpenChange={(open) => { if (!open) setNovoItem(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar insumo rápido</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="ins-nome">Nome</Label>
              <Input id="ins-nome" value={formInsumo.nome} onChange={(e) => setFormInsumo({ ...formInsumo, nome: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ins-unidade-compra">Unidade de compra</Label>
              <Input id="ins-unidade-compra" value={formInsumo.unidade_compra} onChange={(e) => setFormInsumo({ ...formInsumo, unidade_compra: e.target.value })} placeholder="cx, saco, kg…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ins-preco">Preço de compra (R$)</Label>
              <Input id="ins-preco" inputMode="decimal" value={formInsumo.preco_compra} onChange={(e) => setFormInsumo({ ...formInsumo, preco_compra: e.target.value })} placeholder="0,00" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ins-unidade-uso">Unidade de uso</Label>
              <Select id="ins-unidade-uso" value={formInsumo.unidade_uso} onChange={(e) => setFormInsumo({ ...formInsumo, unidade_uso: e.target.value })}>
                {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ins-qtd">Qtd. por embalagem ({formInsumo.unidade_uso})</Label>
              <Input id="ins-qtd" inputMode="decimal" value={formInsumo.qtd_por_embalagem} onChange={(e) => setFormInsumo({ ...formInsumo, qtd_por_embalagem: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ins-fc">Fator de correção</Label>
              <Input id="ins-fc" inputMode="decimal" value={formInsumo.fator_correcao} onChange={(e) => setFormInsumo({ ...formInsumo, fator_correcao: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setNovoItem(null)}>Cancelar</Button>
            <Button variante="primario" onClick={() => criarInsumo.mutate()} disabled={criarInsumo.isPending || !formInsumo.nome.trim()}>
              {criarInsumo.isPending ? 'Criando…' : 'Criar e vincular'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDescartar} onOpenChange={setConfirmDescartar}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Descartar importação?</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">Os itens revisados serão perdidos e a importação não poderá ser recuperada.</p>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setConfirmDescartar(false)}>Cancelar</Button>
            <Button variante="perigo" onClick={() => { setConfirmDescartar(false); descartar.mutate() }} disabled={descartar.isPending}>
              {descartar.isPending ? 'Descartando…' : 'Descartar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
