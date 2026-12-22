import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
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
import { Input, Select, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { InsumoFormDialog } from '@/features/insumos/InsumoFormDialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { moeda, numero, dataBR, parseNumeroBR, parseMoedaBR, erroAmigavel, capitalizar } from '@/lib/formatadores'
import { SelectCategoria, useCategorias } from '@/components/SelectCategoria'
import type { Database, Json } from '@/lib/database.types'

type Importacao = Database['precifica']['Tables']['importacoes']['Row']
type Item = Database['precifica']['Tables']['importacao_itens']['Row']
type InsumoOpt = Pick<Database['precifica']['Tables']['insumos']['Row'], 'id' | 'nome' | 'unidade_uso'>
type PrePreparoOpt = Pick<Database['precifica']['Tables']['pre_preparos']['Row'], 'id' | 'nome' | 'unidade_rendimento'>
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
  { valor: 'vincular', label: 'Vincular' },
  { valor: 'criar', label: 'Criar novo' },
  { valor: 'ignorar', label: 'Ignorar' },
] as const

const UNIDADES_USO = ['g', 'ml', 'un'] as const

// Normaliza unidade_uso para o check do banco ('g','ml','un'): kg→g, l→ml;
// 'null'/vazio/outras caem na unidade da linha e depois em 'un'
const MAPA_UN_USO: Record<string, string> = { g: 'g', kg: 'g', ml: 'ml', l: 'ml', un: 'un' }
function normUnUso(v: unknown, unidadeItem?: string | null): string {
  return MAPA_UN_USO[String(v ?? '').toLowerCase()]
    ?? MAPA_UN_USO[String(unidadeItem ?? '').toLowerCase()]
    ?? 'un'
}

interface Edicao {
  descricao?: string
  quantidade?: string
  valor_unitario?: string
  qtd_por_embalagem?: string
  unidade?: string
  insumo_id?: string | null
  pre_preparo_id?: string | null
  acao?: string
  dados_novo_insumo?: Json | null
  tipo_item?: string
  outros_canais?: string[]
}

// §3.5 — classificação determinística de "outros custos" (embalagem/descartável)
const RE_OUTRO_CUSTO = /embalag|sacola|talher|descart|caixa|pote d|copo d|guardanapo/i
const RE_CANAL_DELIVERY = /delivery|ifood|entrega/i

function categoriaOutroCusto(desc: string): string {
  if (/talher|descart/i.test(desc)) return 'descartavel'
  if (/brinde/i.test(desc)) return 'brinde'
  if (/embalag|sacola|caixa|pote/i.test(desc)) return 'embalagem'
  return 'outro'
}

interface CabecalhoFicha {
  nome?: string
  categoria?: string | null
  categoria_id?: string | null
  rendimento?: number | null
  unidade_rendimento?: string | null
}

function numStr(n: number | null | undefined): string {
  if (n == null) return ''
  return String(n).replace('.', ',')
}

export function RevisaoImportacao() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const produtoDestino = searchParams.get('produto')
  // Fila de revisão em lote: ?fila=id1,id2,id3 — confirmar/descartar avança p/ a próxima
  const fila = (searchParams.get('fila') ?? '').split(',').filter(Boolean)
  const posFila = fila.indexOf(id ?? '')
  const proximaFilaUrl = posFila >= 0 && fila[posFila + 1]
    ? `/importacoes/${fila[posFila + 1]}?fila=${fila.join(',')}`
    : null
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()

  const [edicoes, setEdicoes] = useState<Record<string, Edicao>>({})
  const [buscaInsumo, setBuscaInsumo] = useState('')
  const [novoItem, setNovoItem] = useState<Item | null>(null)
  const [novoTipo, setNovoTipo] = useState<'insumo' | 'pre_preparo'>('insumo')
  const [confirmDescartar, setConfirmDescartar] = useState(false)
  const [formInsumo, setFormInsumo] = useState({
    nome: '', unidade_compra: 'un', unidade_uso: 'un', qtd_por_embalagem: '1',
    fator_correcao: '1', preco_compra: '',
  })
  const [formPP, setFormPP] = useState({
    nome: '', rendimento: '1', unidade_rendimento: 'g', modoTexto: false, fichaTexto: '',
  })
  const [ppItens, setPpItens] = useState<Array<{ tipo: 'insumo' | 'pre_preparo'; ref_id: string; quantidade: string }>>([])
  const [novoInsumoIdx, setNovoInsumoIdx] = useState<number | null>(null)
  const [revisaoPP, setRevisaoPP] = useState<{
    filhaId: string
    linhas: Array<{ descricao: string; sugestao: string; quantidade: string; unidade: string; insumoSel: string }>
  } | null>(null)
  const [ppNomeEditado, setPpNomeEditado] = useState(false)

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
        .select('id, nome, unidade_rendimento')
        .eq('restaurante_id', restaurante!.id)
        .eq('ativo', true)
        .order('nome')
      if (error) throw error
      return data ?? []
    },
  })

  const { data: canaisOpts } = useQuery({
    queryKey: ['canais-revisao', restaurante?.id],
    enabled: Boolean(restaurante?.id) && Boolean(imp) && imp?.tipo === 'ficha_produto',
    queryFn: async (): Promise<{ id: string; nome: string }[]> => {
      const { data } = await supabase.from('canais_venda').select('id, nome').eq('restaurante_id', restaurante!.id).eq('ativo', true).order('nome')
      return data ?? []
    },
  })

  // Re-vínculo automático: itens sem insumo/pré-preparo buscam similaridade de novo
  // (insumos criados depois da extração passam a ser encontrados — mesma regra, score ≥ 0,6)
  const [rematchSeed, setRematchSeed] = useState(0)
  const reVinculandoRef = useRef(false)

  async function reVincularAutomatico() {
    if (!(imp?.tipo === 'ficha_produto' || imp?.tipo === 'ficha_preparo') || !restaurante?.id) return
    if (reVinculandoRef.current || !editavel || !(itens?.length)) return
    // Re-avalia todas as linhas sem edição manual de vínculo nesta sessão —
    // insumo e pré-preparo competem por score e vence o mais próximo.
    const alvos = (itens ?? []).filter((it) => {
      const e = edicoes[it.id] ?? {}
      if ((e.acao ?? it.acao ?? 'vincular') === 'ignorar') return false
      return e.insumo_id === undefined && e.pre_preparo_id === undefined
    })
    if (alvos.length === 0) return
    const normS = (s: string | null | undefined) =>
      (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
    reVinculandoRef.current = true
    try {
      let achou = 0
      for (const it of alvos) {
        const alvo = normS(it.descricao_original)
        // descrição vazia: nenhum vínculo é match real (veio do includes('') do fallback) — limpa
        if (!alvo) {
          if (it.pre_preparo_id || it.insumo_id) setEd(it.id, { pre_preparo_id: null, insumo_id: null })
          continue
        }
        const [{ data: sims }, { data: pps }] = await Promise.all([
          supabase.rpc('buscar_insumos_similares', { p_restaurante: restaurante.id, p_texto: it.descricao_original, p_limite: 3 }),
          supabase.rpc('buscar_preparos_similares', { p_restaurante: restaurante.id, p_texto: it.descricao_original, p_limite: 3 }),
        ])
        const ins = sims?.[0] as { insumo_id: string; score: number } | undefined
        const pp = pps?.[0] as { pre_preparo_id: string; score: number } | undefined
        const insOk = !!ins && ins.score >= 0.6
        const ppOk = !!pp && pp.score >= 0.6
        // pré-preparo ganha o empate; para desbancar um insumo já vinculado exige margem estrita
        if (ppOk && insOk ? pp!.score >= ins!.score : ppOk) {
          if (it.pre_preparo_id !== pp!.pre_preparo_id && (!it.insumo_id || pp!.score > ins!.score)) {
            setEd(it.id, { pre_preparo_id: pp!.pre_preparo_id, insumo_id: null, acao: 'vincular' })
            achou++
          }
        } else if (insOk && it.insumo_id !== ins!.insumo_id) {
          setEd(it.id, { insumo_id: ins!.insumo_id, pre_preparo_id: null, acao: 'vincular' })
          achou++
        }
      }
      if (achou > 0) toast.success(`${achou} vínculo(s) sugerido(s) — revise antes de confirmar`)
    } finally {
      reVinculandoRef.current = false
    }
  }

  useEffect(() => {
    reVincularAutomatico()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, rematchSeed])

  // §3.5 — sugestão determinística: linhas de embalagem/descartável viram "outro custo"
  // ("delivery" no texto sugere os canais de entrega — editável pelo usuário)
  const sugestaoAplicada = useRef(false)
  useEffect(() => {
    if (sugestaoAplicada.current || imp?.tipo !== 'ficha_produto' || !editavel || !(itens?.length) || canaisOpts === undefined) return
    sugestaoAplicada.current = true
    const marcados = (itens ?? []).filter(
      (it) => (it.tipo_item ?? 'ingrediente') === 'ingrediente' && RE_OUTRO_CUSTO.test(it.descricao_original ?? ''),
    )
    if (marcados.length === 0) return
    setEdicoes((prev) => {
      const prox = { ...prev }
      for (const it of marcados) {
        const sug = RE_CANAL_DELIVERY.test(it.descricao_original ?? '')
          ? (canaisOpts ?? []).filter((c) => RE_CANAL_DELIVERY.test(c.nome)).map((c) => c.id)
          : []
        prox[it.id] = { ...prox[it.id], tipo_item: 'outro_custo', ...(sug.length ? { outros_canais: sug } : {}) }
      }
      return prox
    })
  }, [itens, imp, editavel, canaisOpts])

  // confirmação bloqueada enquanto houver outro custo sem custo definido (§3.5)
  const outrosIncompletos = useMemo(
    () => (itens ?? []).filter((it) => {
      const e = edicoes[it.id] ?? {}
      const tipo = e.tipo_item ?? it.tipo_item ?? 'ingrediente'
      if (tipo !== 'outro_custo' || (e.acao ?? it.acao ?? 'vincular') === 'ignorar') return false
      const insumo = e.insumo_id !== undefined ? e.insumo_id : it.insumo_id
      const valor = e.valor_unitario !== undefined ? parseMoedaBR(e.valor_unitario) : it.valor_unitario
      return !insumo && !(valor != null && valor > 0)
    }),
    [itens, edicoes],
  )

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
    if (e.descricao !== undefined) p.descricao_original = e.descricao.trim() || 'Sem descrição'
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
    if (e.tipo_item !== undefined) p.tipo_item = e.tipo_item
    if (e.outros_canais !== undefined) p.outros_canais = e.outros_canais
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
    mutationFn: async () => { await salvarEdicoes(); await salvarCabecalho() },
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
    onSuccess: () => {
      invalidar()
      toast.success('Importação descartada')
      if (proximaFilaUrl) navigate(proximaFilaUrl)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Troca o destino da ficha (produto ↔ pré-preparo) — a RPC confirma conforme o tipo salvo
  const mudarTipo = useMutation({
    mutationFn: async (novo: 'ficha_produto' | 'ficha_preparo') => {
      const { error } = await supabase.from('importacoes').update({ tipo: novo }).eq('id', id!)
      if (error) throw error
      return novo
    },
    onSuccess: (novo) => {
      invalidar()
      toast.success(novo === 'ficha_preparo' ? 'Destino alterado: ficha de pré-preparo' : 'Destino alterado: ficha de produto')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const excluirItem = useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from('importacao_itens').delete().eq('id', itemId)
      if (error) throw error
    },
    onSuccess: (_, itemId) => {
      setEdicoes((prev) => {
        const prox = { ...prev }
        delete prox[itemId]
        return prox
      })
      invalidar()
      toast.success('Linha excluída')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const adicionarItem = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id || !id) throw new Error('Dados incompletos')
      const ordem = (itens ?? []).reduce((m, it) => Math.max(m, it.ordem ?? 0), 0) + 1
      const { error } = await supabase.from('importacao_itens').insert({
        restaurante_id: restaurante.id,
        importacao_id: id,
        ordem,
        descricao_original: '',
        status_linha: 'novo',
        acao: 'vincular',
      })
      if (error) throw error
    },
    onSuccess: () => invalidar(),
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

  const { data: produtoDestinoInfo } = useQuery({
    queryKey: ['produto-destino', produtoDestino],
    enabled: Boolean(produtoDestino),
    queryFn: async () => {
      const { data, error } = await supabase.from('produtos').select('id, nome, categoria_id').eq('id', produtoDestino!).single()
      if (error) throw error
      return data as { id: string; nome: string; categoria_id: string | null }
    },
  })

  const { data: categoriasProduto } = useCategorias('produto')
  const [cabCategoriaId, setCabCategoriaId] = useState<string | undefined>(undefined)

  const cabecalho = (imp?.cabecalho ?? null) as CabecalhoFicha | null
  // undefined = usuário não mexeu; usa o inicial (produto de destino ou cabeçalho da IA)
  const cabCategoriaInicial = useMemo(() => {
    if (produtoDestino) return produtoDestinoInfo?.categoria_id ?? ''
    if (cabecalho?.categoria_id) return cabecalho.categoria_id
    const nome = cabecalho?.categoria?.trim().toLowerCase()
    if (nome) return categoriasProduto?.find((c) => c.nome.trim().toLowerCase() === nome)?.id ?? ''
    return ''
  }, [produtoDestino, produtoDestinoInfo, cabecalho, categoriasProduto])
  const cabCategoria = cabCategoriaId ?? cabCategoriaInicial

  // Rendimento/unidade do pré-preparo — editáveis na revisão; undefined = usuário não mexeu
  const [cabRend, setCabRend] = useState<string | undefined>(undefined)
  const [cabUnRendimento, setCabUnRendimento] = useState<string | undefined>(undefined)
  const cabRendimentoNum = cabRend !== undefined ? (parseNumeroBR(cabRend) || null) : (cabecalho?.rendimento ?? null)
  // unidade_rendimento tem check ('g','ml','un') — a IA pode extrair valores inválidos ('q' etc.)
  const cabUnidadeRend = MAPA_UN_USO[String(cabUnRendimento ?? cabecalho?.unidade_rendimento ?? '').toLowerCase()] ?? 'g'

  async function salvarCabecalho(): Promise<void> {
    if (imp?.tipo !== 'ficha_preparo' || (cabRend === undefined && cabUnRendimento === undefined)) return
    const cab: Record<string, Json> = { ...(cabecalho ?? {}) }
    cab.rendimento = cabRendimentoNum != null && cabRendimentoNum > 0 ? cabRendimentoNum : null
    cab.unidade_rendimento = cabUnidadeRend
    const { error } = await supabase.from('importacoes').update({ cabecalho: cab }).eq('id', id!)
    if (error) throw error
  }

  // Para itens com ação "criar": se já existe insumo com o mesmo nome (criado por
  // outra ficha do lote, por ex.), vincula em vez de criar duplicado. Também
  // deduplica itens repetidos dentro da mesma importação. Retorna os vínculos.
  async function deduplicarCriacoes(): Promise<{ mapa: Map<string, string>; criados: number }> {
    const { data: insAtuais } = await supabase
      .from('insumos').select('id, nome').eq('restaurante_id', restaurante!.id)
    const norm = (s: string) => s.trim().toLowerCase()
    const porNome = new Map((insAtuais ?? []).map((i) => [norm(i.nome), i.id]))
    const mapa = new Map<string, string>()
    let criados = 0
    for (const it of itens ?? []) {
      const e = edicoes[it.id] ?? {}
      const acao = e.acao ?? it.acao ?? 'vincular'
      if (acao !== 'criar' || (e.pre_preparo_id ?? it.pre_preparo_id)) continue
      const dados = (e.dados_novo_insumo ?? it.dados_novo_insumo) as Record<string, unknown> | null
      const nome = capitalizar(String(e.descricao ?? dados?.nome ?? it.descricao_original ?? ''))
      if (!nome) continue
      let insId = porNome.get(norm(nome)) ?? null
      if (!insId) {
        const unUso = normUnUso(dados?.unidade_uso, it.unidade)
        const { data: novo, error } = await supabase.from('insumos').insert({
          restaurante_id: restaurante!.id,
          nome,
          categoria_id: (dados?.categoria_id as string) || null,
          unidade_compra: unUso,
          unidade_uso: unUso,
          qtd_por_embalagem: 1,
          preco_compra: 0,
          fator_correcao: dados?.fator_correcao ? Number(dados.fator_correcao) : 1,
          ativo: true,
        }).select('id').single()
        if (error) throw error
        insId = novo.id
        porNome.set(norm(nome), novo.id)
        criados++
      }
      const { error: errUp } = await supabase.from('importacao_itens')
        .update({ acao: 'vincular', insumo_id: insId, dados_novo_insumo: null, descricao_original: nome })
        .eq('id', it.id)
      if (errUp) throw errUp
      mapa.set(it.id, insId)
    }
    return { mapa, criados }
  }

  const confirmar = useMutation({
    mutationFn: async () => {
      await salvarEdicoes()
      const vincularAoProduto = Boolean(produtoDestino) && imp!.tipo === 'ficha_produto'
      // Deduplica insumos a criar antes de gravar (fichas apenas — em nota fiscal
      // a RPC cuida da criação porque ela também lança preço e histórico)
      const dedup = imp!.tipo !== 'nota_fiscal' ? await deduplicarCriacoes() : { mapa: new Map<string, string>(), criados: 0 }
      if (!vincularAoProduto) {
        if (imp!.tipo !== 'nota_fiscal') {
          const cab: Record<string, Json> = { ...(cabecalho ?? {}) }
          if (imp!.tipo === 'ficha_produto' && cabCategoriaId !== undefined) {
            cab.categoria_id = cabCategoria || null
            cab.categoria = null
          }
          if (typeof cab.nome === 'string' && cab.nome.trim()) cab.nome = capitalizar(cab.nome)
          if (imp!.tipo === 'ficha_preparo') {
            cab.rendimento = cabRendimentoNum
            cab.unidade_rendimento = cabUnidadeRend
          } else {
            // Produto: rendimento é sempre 1 unidade
            cab.rendimento = 1
            cab.unidade_rendimento = 'un'
          }
          // A IA às vezes extrai rendimento 0 — a RPC exige > 0, então zera p/ cair no default 1
          if (typeof cab.rendimento !== 'number' || !(cab.rendimento > 0)) cab.rendimento = null
          await supabase.from('importacoes').update({ cabecalho: cab }).eq('id', id!)
        } else {
          // Em nota fiscal a RPC cria os insumos com dados_novo_insumo.nome/descricao —
          // normaliza a capitalização nos itens antes de confirmar
          for (const it of itens ?? []) {
            const e = edicoes[it.id] ?? {}
            if ((e.acao ?? it.acao ?? 'vincular') !== 'criar') continue
            const dados = (e.dados_novo_insumo ?? it.dados_novo_insumo) as Record<string, unknown> | null
            const nomeCap = capitalizar(String(e.descricao ?? dados?.nome ?? it.descricao_original ?? ''))
            if (!nomeCap) continue
            await supabase.from('importacao_itens').update({
              descricao_original: nomeCap,
              dados_novo_insumo: { ...(dados ?? {}), nome: nomeCap },
            }).eq('id', it.id)
          }
        }
        const { data, error } = imp!.tipo === 'nota_fiscal'
          ? await supabase.rpc('confirmar_importacao_nota', { p_importacao_id: id! })
          : await supabase.rpc('confirmar_importacao_ficha', { p_importacao_id: id! })
        if (error) throw error
        // Ficha importada via aba Drinks/Bebidas: marca o produto criado com o tipo pedido
        const novoId = (data as Record<string, unknown> | null)?.id as string | undefined
        if (imp!.tipo === 'ficha_produto' && imp!.tipo_produto && novoId) {
          const { error: errTipo } = await supabase.from('produtos').update({ tipo: imp!.tipo_produto }).eq('id', novoId)
          if (errTipo) throw errTipo
        }
        const criadosRpc = typeof (data as Record<string, unknown> | null)?.insumos_criados === 'number'
          ? (data as Record<string, unknown>).insumos_criados as number
          : 0
        return { ...(data as Record<string, unknown> | null), insumos_criados: criadosRpc + dedup.criados, _destino: null as string | null } as Record<string, unknown> & { _destino: string | null }
      }

      // Vincula a ficha importada a um produto já existente: cria insumos novos,
      // converte quantidades e grava os itens direto em ficha_itens.
      const { data: ultimas, error: errOrd } = await supabase
        .from('ficha_itens').select('ordem').eq('produto_id', produtoDestino!)
        .order('ordem', { ascending: false }).limit(1)
      if (errOrd) throw errOrd
      let ordem = ultimas?.[0]?.ordem ?? 0
      let criados = 0
      let inseridos = 0
      const mapaUn = new Map<string, string>((insumos ?? []).map((i) => [i.id, i.unidade_uso]))

      for (const it of itens ?? []) {
        const e = edicoes[it.id] ?? {}
        const acao = dedup.mapa.has(it.id) ? 'vincular' : (e.acao ?? it.acao ?? 'vincular')
        if (acao === 'ignorar') continue
        let insumoId: string | null = (e.insumo_id !== undefined ? e.insumo_id : it.insumo_id) ?? dedup.mapa.get(it.id) ?? null
        const ppId: string | null = e.pre_preparo_id !== undefined ? e.pre_preparo_id : it.pre_preparo_id

        if (acao === 'criar' && !ppId) {
          const dados = (e.dados_novo_insumo ?? it.dados_novo_insumo) as Record<string, unknown> | null
          const unUso = normUnUso(dados?.unidade_uso, it.unidade)
          const { data: novoIns, error: errIns } = await supabase
            .from('insumos')
            .insert({
              restaurante_id: restaurante!.id,
              nome: capitalizar(String(dados?.nome ?? it.descricao_original ?? 'Insumo')),
              categoria_id: (dados?.categoria_id as string) || null,
              unidade_compra: unUso,
              unidade_uso: unUso,
              qtd_por_embalagem: 1,
              preco_compra: 0,
              fator_correcao: dados?.fator_correcao ? Number(dados.fator_correcao) : 1,
              ativo: true,
            })
            .select('id, unidade_uso')
            .single()
          if (errIns) throw errIns
          insumoId = novoIns.id
          mapaUn.set(novoIns.id, novoIns.unidade_uso)
          criados++
        }

        const tipoItem = e.tipo_item ?? it.tipo_item ?? 'ingrediente'
        if (tipoItem === 'outro_custo') {
          const valorOc = e.valor_unitario !== undefined ? parseMoedaBR(e.valor_unitario) : (it.valor_unitario ?? 0)
          if (!insumoId && !(valorOc > 0)) throw new Error(`Outro custo sem custo definido: ${it.descricao_original}`)
          const { data: oc, error: eOc } = await supabase.from('produto_outros_custos').insert({
            restaurante_id: restaurante!.id,
            produto_id: produtoDestino!,
            nome: capitalizar(String(e.descricao ?? it.descricao_original ?? 'Outro custo')),
            categoria: categoriaOutroCusto(String(e.descricao ?? it.descricao_original ?? '')),
            insumo_id: insumoId,
            quantidade: insumoId ? (e.quantidade !== undefined ? parseNumeroBR(e.quantidade) : (it.quantidade ?? 1)) : null,
            valor_unitario: insumoId ? null : valorOc,
          }).select('id').single()
          if (eOc) throw eOc
          const canaisOc = e.outros_canais ?? it.outros_canais ?? []
          if (canaisOc.length > 0) {
            const { error: eC } = await supabase.from('produto_outros_custos_canais')
              .insert(canaisOc.map((canal_id) => ({ outro_custo_id: oc.id, canal_id })))
            if (eC) throw eC
          }
          inseridos++
          continue
        }

        if (!insumoId && !ppId) continue

        const un = insumoId ? mapaUn.get(insumoId) : prePreparos?.find((p) => p.id === ppId)?.unidade_rendimento
        const qtd = e.quantidade !== undefined ? parseNumeroBR(e.quantidade) : (it.quantidade ?? 0)
        const de = e.unidade ?? it.unidade
        let qtdFinal = qtd
        if (un && de) {
          const { data: conv } = await supabase.rpc('converter_quantidade', { p_qtd: qtd, p_de: de, p_para: un })
          if (typeof conv === 'number') qtdFinal = conv
        }
        ordem++
        const { error: errItem } = await supabase.from('ficha_itens').insert({
          restaurante_id: restaurante!.id,
          produto_id: produtoDestino!,
          insumo_id: insumoId ?? null,
          pre_preparo_id: ppId ?? null,
          quantidade: qtdFinal,
          ordem,
        })
        if (errItem) throw errItem
        inseridos++
      }

      if (cabCategoriaId !== undefined) {
        const { error: errCat } = await supabase
          .from('produtos')
          .update({ categoria_id: cabCategoria || null })
          .eq('id', produtoDestino!)
        if (errCat) throw errCat
      }

      const { error: errImp } = await supabase
        .from('importacoes')
        .update({ status: 'confirmada', confirmado_em: new Date().toISOString(), resultado_id: produtoDestino })
        .eq('id', id!)
      if (errImp) throw errImp
      return { itens: inseridos, insumos_criados: criados + dedup.criados, _destino: produtoDestino } as Record<string, unknown> & { _destino: string | null }
    },
    onSuccess: (data) => {
      setEdicoes({})
      invalidar()
      const partes: string[] = []
      if (typeof data?.insumos_criados === 'number') partes.push(`${data.insumos_criados} insumo(s) criado(s)`)
      if (typeof data?.insumos_atualizados === 'number') partes.push(`${data.insumos_atualizados} atualizado(s)`)
      if (typeof data?.itens === 'number') partes.push(`${data.itens} item(ns) na ficha`)
      toast.success(`Importação confirmada${partes.length ? ` — ${partes.join(', ')}` : ''}`)
      navigate(data?._destino ? `/produtos/${data._destino}` : (proximaFilaUrl ?? '/importacoes'))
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
          nome: capitalizar(formInsumo.nome),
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
      // re-busca vínculos: outros itens sem match podem agora encontrar o novo insumo
      setTimeout(() => setRematchSeed((s) => s + 1), 300)
      toast.success('Insumo criado e vinculado à linha')
      setNovoItem(null)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  const criarPrePreparo = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id || !novoItem) throw new Error('Dados incompletos')
      const rid = restaurante.id

      const { data, error } = await supabase
        .from('pre_preparos')
        .insert({
          restaurante_id: rid,
          nome: capitalizar(formPP.nome),
          rendimento_qtd: parseNumeroBR(formPP.rendimento) || 1,
          unidade_rendimento: formPP.unidade_rendimento,
          ativo: true,
        })
        .select('id')
        .single()
      if (error) throw error

      const linhas = ppItens.filter((l) => l.ref_id && parseNumeroBR(l.quantidade) > 0)
      for (let idx = 0; idx < linhas.length; idx++) {
        const l = linhas[idx]
        const { error: errItem } = await supabase.from('pre_preparo_itens').insert({
          restaurante_id: rid,
          pre_preparo_id: data.id,
          insumo_id: l.tipo === 'insumo' ? l.ref_id : null,
          sub_pre_preparo_id: l.tipo === 'pre_preparo' ? l.ref_id : null,
          quantidade: parseNumeroBR(l.quantidade),
          ordem: idx + 1,
        })
        if (errItem) throw errItem
      }
      return data.id as string
    },
    onSuccess: (novoId) => {
      if (novoItem) {
        setEd(novoItem.id, {
          pre_preparo_id: novoId,
          insumo_id: null,
          acao: 'vincular',
          dados_novo_insumo: null,
        })
      }
      queryClient.invalidateQueries({ queryKey: ['pre-preparos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['pre_preparos'] })
      queryClient.invalidateQueries({ queryKey: ['insumos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['importacoes'] })
      // re-busca vínculos: outras linhas podem agora casar com o novo pré-preparo
      setTimeout(() => setRematchSeed((s) => s + 1), 300)
      toast.success('Pré-preparo criado e vinculado à linha')
      setNovoItem(null)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Fase 1: cria a importação filha, espera a extração da IA e abre a
  // revisão dos ingredientes dentro do próprio dialog (sem sair da tela).
  const extrairFichaPP = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id || !novoItem) throw new Error('Dados incompletos')
      const rid = restaurante.id
      const { data: impFilha, error: errImp } = await supabase
        .from('importacoes')
        .insert({ restaurante_id: rid, tipo: 'ficha_preparo', formato: 'texto', texto_original: formPP.fichaTexto })
        .select('id')
        .single()
      if (errImp) throw errImp
      const { error: errFn } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: impFilha.id } })
      if (errFn) {
        await supabase.from('importacoes').update({ status: 'erro', erro_msg: errFn.message }).eq('id', impFilha.id)
        throw errFn
      }

      let filha: Importacao | null = null
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        const { data } = await supabase.from('importacoes').select('*').eq('id', impFilha.id).single()
        if (data?.status === 'em_revisao') { filha = data; break }
        if (data?.status === 'erro') throw new Error(data.erro_msg ?? 'Falha ao extrair a ficha do pré-preparo')
      }
      if (!filha) throw new Error('Tempo esgotado aguardando a extração da ficha')

      const { data: itensF, error: errItens } = await supabase
        .from('importacao_itens').select('*').eq('importacao_id', filha.id).order('ordem')
      if (errItens) throw errItens
      return { filha, itensF: itensF ?? [] }
    },
    onSuccess: ({ filha, itensF }) => {
      const cab = (filha.cabecalho ?? null) as CabecalhoFicha | null
      setFormPP((f) => ({
        ...f,
        nome: ppNomeEditado ? f.nome : (cab?.nome?.trim() ? capitalizar(cab.nome) : f.nome),
        rendimento: f.rendimento !== '1' || !cab?.rendimento ? f.rendimento : (numStr(cab.rendimento) || f.rendimento),
        unidade_rendimento: UNIDADES_USO.includes(String(cab?.unidade_rendimento ?? '') as (typeof UNIDADES_USO)[number])
          ? String(cab!.unidade_rendimento)
          : f.unidade_rendimento,
      }))
      const norm = (s: string) => s.trim().toLowerCase()
      setRevisaoPP({
        filhaId: filha.id,
        linhas: itensF
          .filter((it) => (it.acao ?? 'vincular') !== 'ignorar')
          .map((it) => {
            const dados = (it.dados_novo_insumo ?? {}) as Record<string, unknown>
            const sugestao = String(dados.nome ?? it.descricao_original ?? '')
            const match = it.insumo_id
              || (insumos ?? []).find((i) => norm(i.nome) === norm(sugestao))?.id
              || '__criar__'
            return {
              descricao: it.descricao_original ?? sugestao,
              sugestao,
              quantidade: numStr(it.quantidade),
              unidade: it.unidade ?? 'un',
              insumoSel: match,
            }
          }),
      })
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Fase 2: grava o pré-preparo com as linhas revisadas pelo usuário.
  const confirmarFichaPP = useMutation({
    mutationFn: async () => {
      if (!restaurante?.id || !novoItem || !revisaoPP) throw new Error('Dados incompletos')
      const rid = restaurante.id
      const { data: pp, error: errPP } = await supabase
        .from('pre_preparos')
        .insert({
          restaurante_id: rid,
          nome: capitalizar(formPP.nome),
          rendimento_qtd: parseNumeroBR(formPP.rendimento) || 1,
          unidade_rendimento: formPP.unidade_rendimento,
          ativo: true,
        })
        .select('id')
        .single()
      if (errPP) throw errPP

      try {
        const mapaUn = new Map<string, string>((insumos ?? []).map((i) => [i.id, i.unidade_uso]))
        const norm = (s: string) => s.trim().toLowerCase()
        const porNome = new Map((insumos ?? []).map((i) => [norm(i.nome), i.id]))
        let ordem = 0
        for (const l of revisaoPP.linhas) {
          let insumoId = l.insumoSel === '__criar__' ? (porNome.get(norm(l.sugestao || l.descricao)) ?? null) : l.insumoSel
          if (!insumoId) {
            const unUso = ({ kg: 'g', g: 'g', l: 'ml', ml: 'ml' } as Record<string, string>)[l.unidade.toLowerCase()] || 'un'
            const { data: novoIns, error: errIns } = await supabase
              .from('insumos')
              .insert({
                restaurante_id: rid,
                nome: capitalizar(l.sugestao || l.descricao),
                unidade_compra: unUso,
                unidade_uso: unUso,
                qtd_por_embalagem: 1,
                preco_compra: 0,
                fator_correcao: 1,
                ativo: true,
              })
              .select('id, unidade_uso')
              .single()
            if (errIns) throw errIns
            insumoId = novoIns.id
            mapaUn.set(novoIns.id, novoIns.unidade_uso)
            porNome.set(norm(l.sugestao || l.descricao), novoIns.id)
          }

          const un = mapaUn.get(insumoId)
          let qtd = parseNumeroBR(l.quantidade) || 0
          if (un && l.unidade) {
            const { data: conv } = await supabase.rpc('converter_quantidade', { p_qtd: qtd, p_de: l.unidade, p_para: un })
            if (typeof conv === 'number') qtd = conv
          }
          ordem++
          const { error: errItem } = await supabase.from('pre_preparo_itens').insert({
            restaurante_id: rid,
            pre_preparo_id: pp.id,
            insumo_id: insumoId,
            quantidade: qtd,
            ordem,
          })
          if (errItem) throw errItem
        }

        await supabase
          .from('importacoes')
          .update({ status: 'confirmada', confirmado_em: new Date().toISOString(), resultado_id: pp.id })
          .eq('id', revisaoPP.filhaId)
        return pp.id as string
      } catch (e) {
        await supabase.from('importacoes').update({ status: 'descartada' }).eq('id', revisaoPP.filhaId)
        await supabase.from('pre_preparos').delete().eq('id', pp.id)
        throw e
      }
    },
    onSuccess: (novoId) => {
      if (novoItem) {
        setEd(novoItem.id, {
          pre_preparo_id: novoId,
          insumo_id: null,
          acao: 'vincular',
          dados_novo_insumo: null,
        })
      }
      queryClient.invalidateQueries({ queryKey: ['pre-preparos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['pre-preparos'] })
      queryClient.invalidateQueries({ queryKey: ['insumos-opcoes'] })
      queryClient.invalidateQueries({ queryKey: ['importacoes'] })
      toast.success('Pré-preparo criado e vinculado à linha')
      setRevisaoPP(null)
      setNovoItem(null)
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  // Descarta a importação filha se o usuário voltar/cancelar durante a revisão.
  function cancelarRevisaoPP() {
    if (revisaoPP) {
      void supabase.from('importacoes').update({ status: 'descartada' }).eq('id', revisaoPP.filhaId)
      setRevisaoPP(null)
    }
  }

  function abrirCriar(item: Item, tipo: 'insumo' | 'pre_preparo' = 'insumo') {
    const d = (item.dados_novo_insumo ?? {}) as Record<string, unknown>
    const nome = String(d.nome ?? item.descricao_original ?? '')
    setFormInsumo({
      nome,
      unidade_compra: String(d.unidade_compra ?? item.unidade ?? 'un'),
      unidade_uso: UNIDADES_USO.includes(String(d.unidade_uso) as (typeof UNIDADES_USO)[number])
        ? String(d.unidade_uso)
        : 'un',
      qtd_por_embalagem: numStr(typeof d.qtd_por_embalagem === 'number' ? d.qtd_por_embalagem : item.qtd_por_embalagem) || '1',
      fator_correcao: numStr(typeof d.fator_correcao === 'number' ? d.fator_correcao : null) || '1',
      preco_compra: numStr(item.valor_unitario),
    })
    setFormPP({
      nome,
      rendimento: '1',
      unidade_rendimento: UNIDADES_USO.includes(item.unidade?.toLowerCase() as (typeof UNIDADES_USO)[number])
        ? item.unidade!.toLowerCase()
        : 'g',
      modoTexto: false,
      fichaTexto: '',
    })
    setPpItens([])
    setRevisaoPP(null)
    setPpNomeEditado(false)
    setNovoTipo(tipo)
    setNovoItem(item)
  }

  const st = STATUS[status] ?? STATUS.erro
  const titulo = imp
    ? (imp.tipo === 'nota_fiscal'
      ? (imp.fornecedor_nome ?? 'Nota fiscal')
      : (produtoDestino ? (produtoDestinoInfo?.nome ?? '…') : (cabecalho?.nome ?? TIPOS[imp.tipo] ?? 'Importação')))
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
          <Button variante="fantasma" tamanho="sm" onClick={() => navigate(produtoDestino ? `/produtos/${produtoDestino}` : '/importacoes')} className="mt-1">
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
              {posFila >= 0 && (
                <Badge tom="azul">Ficha {posFila + 1} de {fila.length}</Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {TIPOS[imp.tipo] ?? imp.tipo} · {dataBR(imp.criado_em)}
              {imp.formato ? ` · formato ${imp.formato.toUpperCase()}` : ''}
            </p>
          </div>
        </div>
        {(editavel || proximaFilaUrl) && (
          <div className="flex flex-wrap items-center gap-2">
            {proximaFilaUrl && (
              <Button variante="contorno" tamanho="sm" onClick={() => navigate(proximaFilaUrl)}>
                Próxima →
              </Button>
            )}
            {editavel && (
            <>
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
            <Button variante="primario" tamanho="sm" onClick={() => confirmar.mutate()} disabled={confirmar.isPending || !temItensValidos || outrosIncompletos.length > 0}
              title={outrosIncompletos.length > 0 ? `Outro custo sem custo definido: ${outrosIncompletos.map((i) => i.descricao_original).join(', ')}` : undefined}>
              {confirmar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirmar
            </Button>
            {outrosIncompletos.length > 0 && (
              <p className="basis-full text-[11px] text-ambar-700">
                <AlertTriangle className="mr-1 inline h-3 w-3" />
                {outrosIncompletos.length} outro(s) custo(s) sem custo — vincule insumo ou informe valor antes de confirmar.
              </p>
            )}
            </>
            )}
          </div>
        )}
      </div>

      <GlassCard>
        {produtoDestino && imp.tipo === 'ficha_produto' && (
          <p className="mb-3 rounded-lg border border-verde-200 bg-verde-50 px-3 py-2 text-sm text-verde-800">
            Destino: ficha do produto <strong>{produtoDestinoInfo?.nome ?? '…'}</strong> — os itens confirmados serão adicionados a ela.
          </p>
        )}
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
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Destino</dt>
                <dd className="mt-1">
                  {editavel && !produtoDestino ? (
                    <Select
                      className="h-8 py-0 text-sm"
                      value={imp.tipo}
                      onChange={(e) => mudarTipo.mutate(e.target.value as 'ficha_produto' | 'ficha_preparo')}
                      disabled={mudarTipo.isPending}
                    >
                      <option value="ficha_produto">Produto</option>
                      <option value="ficha_preparo">Pré-preparo</option>
                    </Select>
                  ) : (
                    <span className="text-sm font-medium text-verde-950">{TIPOS[imp.tipo] ?? imp.tipo}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Nome</dt>
                <dd className="mt-1 text-sm font-medium text-verde-950">
                  {produtoDestino ? (produtoDestinoInfo?.nome ?? '…') : (cabecalho?.nome ?? '—')}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Categoria</dt>
                <dd className="mt-1">
                  {imp.tipo === 'ficha_produto'
                    ? <SelectCategoria tipo="produto" value={cabCategoria} onChange={setCabCategoriaId} />
                    : <span className="text-sm font-medium text-verde-950">—</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Rendimento</dt>
                <dd className="mt-1">
                  {imp.tipo === 'ficha_produto' ? (
                    <span className="text-sm font-medium text-verde-950">1 un</span>
                  ) : imp.tipo === 'ficha_preparo' && editavel ? (
                    <Input
                      inputMode="decimal"
                      value={cabRend ?? numStr(cabecalho?.rendimento)}
                      onChange={(e) => setCabRend(e.target.value)}
                      placeholder="ex.: 2.000"
                    />
                  ) : (
                    <span className="text-sm font-medium text-verde-950">
                      {cabecalho?.rendimento != null ? `${numero(cabecalho.rendimento)} ${cabecalho.unidade_rendimento ?? ''}`.trim() : '—'}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Unidade de rendimento</dt>
                <dd className="mt-1">
                  {imp.tipo === 'ficha_produto' ? (
                    <span className="text-sm font-medium text-verde-950">un</span>
                  ) : imp.tipo === 'ficha_preparo' && editavel ? (
                    <Select value={cabUnidadeRend ?? 'g'} onChange={(e) => setCabUnRendimento(e.target.value)}>
                      {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
                    </Select>
                  ) : (
                    <span className="text-sm font-medium text-verde-950">{cabecalho?.unidade_rendimento ?? '—'}</span>
                  )}
                </dd>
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
                <div className="overflow-x-hidden">
                  <Table className="table-fixed [&_td]:px-2 [&_td]:py-2.5 [&_th]:px-2">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Descrição original</TableHead>
                        {!ehFicha && <TableHead className="w-[9%]">Código forn.</TableHead>}
                        <TableHead className="w-44">Qtd</TableHead>
                        {!ehFicha && <TableHead className="w-[10%]">Valor unit.</TableHead>}
                        {imp.tipo === 'nota_fiscal' && <TableHead className="w-[8%]">Qtd/emb.</TableHead>}
                        <TableHead className="w-[20%]">Vínculo</TableHead>
                        {ehFicha && <TableHead className="w-[18%]">Pré-preparo</TableHead>}
                        <TableHead className="w-[11%]">Ação</TableHead>
                        {editavel && <TableHead className="w-[8%] text-right">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itens.map((item) => {
                        const e = ed(item)
                        const linha = STATUS_LINHA[item.status_linha] ?? { label: item.status_linha, tom: 'padrao' as const }
                        const acaoAtual = e.acao ?? item.acao ?? 'vincular'
                        return (
                          <TableRow key={item.id} className={acaoAtual === 'ignorar' ? 'opacity-50' : undefined}>
                            <TableCell>
                              {(() => {
                                const nomeInsumo = typeof (item.dados_novo_insumo as any)?.nome === 'string'
                                  ? String((item.dados_novo_insumo as any).nome) : null
                                const nomeExibido = e.descricao ?? (nomeInsumo ?? item.descricao_original)
                                const difere = item.descricao_original && item.descricao_original !== nomeExibido
                                return (
                                  <>
                                    {editavel ? (
                                      <Input
                                        className="h-8 w-full min-w-0 py-0 text-sm"
                                        placeholder="Nome do item…"
                                        value={nomeExibido}
                                        title={item.descricao_original ?? undefined}
                                        onChange={(ev) => setEd(item.id, {
                                          descricao: ev.target.value,
                                          // mantém dados_novo_insumo.nome em sincronia — a RPC prefere ele na criação
                                          dados_novo_insumo: {
                                            ...((e.dados_novo_insumo ?? item.dados_novo_insumo ?? {}) as Record<string, unknown>),
                                            nome: ev.target.value.trim() || null,
                                          },
                                        })}
                                      />
                                    ) : (
                                      <span className="block truncate font-medium text-verde-950">{nomeExibido}</span>
                                    )}
                                    <div className="mt-1 flex items-center gap-1.5">
                                      <Badge tom={linha.tom}>{linha.label}</Badge>
                                      {difere && (
                                        <span className="truncate text-xs text-slate-400" title={item.descricao_original ?? undefined}>
                                          nota: {item.descricao_original}
                                        </span>
                                      )}
                                    </div>
                                    {imp?.tipo === 'ficha_produto' && editavel && acaoAtual !== 'ignorar' && (() => {
                                      const tipoAtual = e.tipo_item ?? item.tipo_item ?? 'ingrediente'
                                      const canaisAtuais = e.outros_canais ?? item.outros_canais ?? []
                                      return (
                                        <div className="mt-1 space-y-1">
                                          <button
                                            type="button"
                                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 transition ${
                                              tipoAtual === 'outro_custo'
                                                ? 'bg-ambar-100 text-ambar-800 ring-ambar-300'
                                                : 'bg-white/50 text-slate-500 ring-slate-200 hover:bg-white'
                                            }`}
                                            title="Custo direto não-ingrediente (embalagem, descartável…) — sai da ficha e aplica-se por canal"
                                            onClick={() => setEd(item.id, { tipo_item: tipoAtual === 'outro_custo' ? 'ingrediente' : 'outro_custo' })}
                                          >
                                            {tipoAtual === 'outro_custo' ? '✓ Outro custo' : 'Ingrediente'}
                                          </button>
                                          {tipoAtual === 'outro_custo' && (
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-ambar-50/60 px-2 py-1.5 ring-1 ring-ambar-200/50">
                                              <span className="text-[10px] text-slate-500">canais (nenhum = todos):</span>
                                              {(canaisOpts ?? []).map((c) => (
                                                <label key={c.id} className="flex items-center gap-1 text-[11px] text-slate-600">
                                                  <input
                                                    type="checkbox"
                                                    checked={canaisAtuais.includes(c.id)}
                                                    onChange={(ev) => setEd(item.id, {
                                                      outros_canais: ev.target.checked
                                                        ? [...canaisAtuais, c.id]
                                                        : canaisAtuais.filter((x) => x !== c.id),
                                                    })}
                                                  />
                                                  {c.nome}
                                                </label>
                                              ))}
                                              <label className="flex items-center gap-1 text-[11px] text-slate-600">
                                                R$/unid.:
                                                <Input
                                                  className="h-6 w-16 px-1 py-0 text-[11px]"
                                                  inputMode="decimal"
                                                  placeholder="0,00"
                                                  value={e.valor_unitario ?? numStr(item.valor_unitario)}
                                                  onChange={(ev) => setEd(item.id, { valor_unitario: ev.target.value })}
                                                />
                                              </label>
                                            </div>
                                          )}
                                        </div>
                                      )
                                    })()}
                                  </>
                                )
                              })()}
                            </TableCell>
                            {!ehFicha && <TableCell className="truncate text-sm text-slate-500">{item.codigo_fornecedor ?? '—'}</TableCell>}
                            <TableCell>
                              <div className="flex items-center gap-1">
                                {editavel ? (
                                  <Input
                                    className="h-8 w-20 shrink-0 py-0 text-sm"
                                    inputMode="decimal"
                                    value={e.quantidade ?? numStr(item.quantidade)}
                                    onChange={(ev) => setEd(item.id, { quantidade: ev.target.value })}
                                  />
                                ) : numero(item.quantidade)}
                                {editavel ? (
                                  <Select
                                    className="h-8 w-[4.5rem] shrink-0 py-0 pl-2 pr-1 text-xs"
                                    value={e.unidade ?? item.unidade ?? ''}
                                    onChange={(ev) => setEd(item.id, { unidade: ev.target.value })}
                                  >
                                    <option value="">—</option>
                                    {['un', 'g', 'kg', 'ml', 'l', 'cx', 'pct', 'fardo', 'folhas'].map((u) => <option key={u} value={u}>{u}</option>)}
                                  </Select>
                                ) : (
                                  <span className="whitespace-nowrap text-xs text-slate-500">{item.unidade ?? ''}</span>
                                )}
                              </div>
                            </TableCell>
                            {!ehFicha && (
                              <TableCell>
                                {editavel ? (
                                  <Input
                                    className="h-8 w-full min-w-0 max-w-24 py-0 text-sm"
                                    inputMode="decimal"
                                    placeholder="0,00"
                                    value={e.valor_unitario ?? numStr(item.valor_unitario)}
                                    onChange={(ev) => setEd(item.id, { valor_unitario: ev.target.value })}
                                  />
                                ) : moeda(item.valor_unitario)}
                              </TableCell>
                            )}
                            {imp.tipo === 'nota_fiscal' && (
                              <TableCell>
                                {editavel ? (
                                  <Input
                                    className="h-8 w-full min-w-0 max-w-20 py-0 text-sm"
                                    inputMode="decimal"
                                    value={e.qtd_por_embalagem ?? numStr(item.qtd_por_embalagem)}
                                    onChange={(ev) => setEd(item.id, { qtd_por_embalagem: ev.target.value })}
                                  />
                                ) : numero(item.qtd_por_embalagem)}
                              </TableCell>
                            )}
                            <TableCell>
                              {editavel ? (
                                <Select
                                  className="h-8 w-full min-w-0 py-0 text-sm"
                                  value={e.insumo_id !== undefined ? (e.insumo_id ?? '') : (item.insumo_id ?? '')}
                                  disabled={acaoAtual === 'ignorar'}
                                  onChange={(ev) => {
                                    if (ev.target.value === '__novo__') {
                                      abrirCriar(item, 'insumo')
                                      return
                                    }
                                    setEd(item.id, {
                                      insumo_id: ev.target.value,
                                      // escolher um insumo já implica ação "vincular"
                                      ...(ev.target.value ? { acao: 'vincular', pre_preparo_id: null } : {}),
                                    })
                                  }}
                                >
                                  <option value="">— Selecione —</option>
                                  {insumosFiltrados.map((i) => (
                                    <option key={i.id} value={i.id}>{i.nome} ({i.unidade_uso})</option>
                                  ))}
                                  <option value="__novo__">+ Criar novo insumo…</option>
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
                                    className="h-8 w-full min-w-0 py-0 text-sm"
                                    value={e.pre_preparo_id !== undefined ? (e.pre_preparo_id ?? '') : (item.pre_preparo_id ?? '')}
                                    disabled={acaoAtual === 'ignorar'}
                                    onChange={(ev) => {
                                      if (ev.target.value === '__novo__') {
                                        abrirCriar(item, 'pre_preparo')
                                        return
                                      }
                                      setEd(item.id, {
                                        pre_preparo_id: ev.target.value,
                                        // escolher um pré-preparo já implica ação "vincular"
                                        ...(ev.target.value ? { acao: 'vincular', insumo_id: null } : {}),
                                      })
                                    }}
                                  >
                                    <option value="">— Nenhum —</option>
                                    {prePreparos?.map((p) => (
                                      <option key={p.id} value={p.id}>{p.nome}</option>
                                    ))}
                                    <option value="__novo__">+ Novo pré-preparo…</option>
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
                                  className="h-8 w-full min-w-0 py-0 text-sm"
                                  value={acaoAtual}
                                  onChange={(ev) => setEd(item.id, {
                                    acao: ev.target.value,
                                    // "criar" descarta o vínculo escolhido
                                    ...(ev.target.value === 'criar' ? { insumo_id: null, pre_preparo_id: null } : {}),
                                  })}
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
                                <div className="flex items-center justify-end">
                                  <Button
                                    variante="fantasma"
                                    tamanho="sm"
                                    className="!h-7 !w-7 !p-0"
                                    onClick={() => excluirItem.mutate(item.id)}
                                    disabled={excluirItem.isPending}
                                    title="Excluir linha"
                                  >
                                    <Trash2 className="h-4 w-4 text-red-600" />
                                  </Button>
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                  {editavel && (
                    <div className="mt-3">
                      <Button
                        variante="contorno"
                        tamanho="sm"
                        onClick={() => adicionarItem.mutate()}
                        disabled={adicionarItem.isPending}
                      >
                        <Plus className="h-4 w-4" /> Adicionar insumo
                      </Button>
                    </div>
                  )}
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

      <Dialog open={Boolean(novoItem)} onOpenChange={(open) => { if (!open) { cancelarRevisaoPP(); setNovoItem(null) } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cadastrar novo</DialogTitle>
          </DialogHeader>
          <div className="flex gap-2">
            {([['insumo', 'Insumo'], ['pre_preparo', 'Pré-preparo']] as const).map(([v, l]) => (
              <Button
                key={v}
                variante={novoTipo === v ? 'primario' : 'contorno'}
                tamanho="sm"
                onClick={() => setNovoTipo(v)}
              >
                {l}
              </Button>
            ))}
          </div>
          {novoTipo === 'insumo' ? (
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
          ) : revisaoPP ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="pp-nome">Nome</Label>
                  <Input id="pp-nome" value={formPP.nome} onChange={(e) => { setPpNomeEditado(true); setFormPP({ ...formPP, nome: e.target.value }) }} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pp-rendimento">Rendimento</Label>
                  <Input id="pp-rendimento" inputMode="decimal" value={formPP.rendimento} onChange={(e) => setFormPP({ ...formPP, rendimento: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pp-unidade">Unidade de rendimento</Label>
                  <Select id="pp-unidade" value={formPP.unidade_rendimento} onChange={(e) => setFormPP({ ...formPP, unidade_rendimento: e.target.value })}>
                    {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
                  </Select>
                </div>
              </div>
              <Label>Itens extraídos da ficha — revise antes de confirmar</Label>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {revisaoPP.linhas.map((l, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-verde-950">{l.sugestao}</div>
                      <div className="truncate text-xs text-slate-400">{l.descricao}</div>
                    </div>
                    <Select
                      className="h-8 w-36 min-w-0 py-0 text-sm"
                      value={l.insumoSel}
                      onChange={(e) => setRevisaoPP({
                        ...revisaoPP,
                        linhas: revisaoPP.linhas.map((r, i) => i === idx ? { ...r, insumoSel: e.target.value } : r),
                      })}
                    >
                      <option value="__criar__">+ Criar insumo</option>
                      {(insumos ?? []).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                    </Select>
                    <Input
                      className="h-8 w-20 py-0 text-sm"
                      inputMode="decimal"
                      value={l.quantidade}
                      onChange={(e) => setRevisaoPP({
                        ...revisaoPP,
                        linhas: revisaoPP.linhas.map((r, i) => i === idx ? { ...r, quantidade: e.target.value } : r),
                      })}
                    />
                    <span className="w-6 shrink-0 text-xs text-slate-500">{l.unidade}</span>
                    <Button
                      variante="fantasma"
                      tamanho="sm"
                      className="!h-7 !w-7 !p-0"
                      onClick={() => setRevisaoPP({ ...revisaoPP, linhas: revisaoPP.linhas.filter((_, i) => i !== idx) })}
                      title="Remover linha"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="text-xs text-verde-700 underline"
                onClick={cancelarRevisaoPP}
              >
                Voltar e editar o texto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="pp-nome">Nome</Label>
                <Input id="pp-nome" value={formPP.nome} onChange={(e) => { setPpNomeEditado(true); setFormPP({ ...formPP, nome: e.target.value }) }} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pp-rendimento">Rendimento</Label>
                <Input id="pp-rendimento" inputMode="decimal" value={formPP.rendimento} onChange={(e) => setFormPP({ ...formPP, rendimento: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pp-unidade">Unidade de rendimento</Label>
                <Select id="pp-unidade" value={formPP.unidade_rendimento} onChange={(e) => setFormPP({ ...formPP, unidade_rendimento: e.target.value })}>
                  {UNIDADES_USO.map((u) => <option key={u} value={u}>{u}</option>)}
                </Select>
              </div>
              {!formPP.modoTexto && (
                <div className="col-span-2 space-y-2">
                  <Label>Ingredientes (opcional)</Label>
                  {ppItens.map((l, idx) => {
                    const opcoes = l.tipo === 'insumo' ? (insumos ?? []) : (prePreparos ?? [])
                    const unidade = l.tipo === 'insumo'
                      ? (insumos ?? []).find((i) => i.id === l.ref_id)?.unidade_uso
                      : (prePreparos ?? []).find((p) => p.id === l.ref_id)?.unidade_rendimento
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <Select
                          className="h-9 w-28 py-0"
                          value={l.tipo}
                          onChange={(e) => setPpItens(ppItens.map((r, i) => i === idx ? { ...r, tipo: e.target.value as 'insumo' | 'pre_preparo', ref_id: '' } : r))}
                        >
                          <option value="insumo">Insumo</option>
                          <option value="pre_preparo">Pré-preparo</option>
                        </Select>
                        <Select
                          className="h-9 min-w-0 flex-1 py-0"
                          value={l.ref_id}
                          onChange={(e) => {
                            if (e.target.value === '__novo_insumo__') {
                              setNovoInsumoIdx(idx)
                              return
                            }
                            setPpItens(ppItens.map((r, i) => i === idx ? { ...r, ref_id: e.target.value } : r))
                          }}
                        >
                          <option value="">Selecione…</option>
                          {l.tipo === 'insumo' && <option value="__novo_insumo__">+ Criar novo insumo…</option>}
                          {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                        </Select>
                        <Input
                          className="h-9 w-20 py-0 text-sm"
                          inputMode="decimal"
                          placeholder="Qtd."
                          value={l.quantidade}
                          onChange={(e) => setPpItens(ppItens.map((r, i) => i === idx ? { ...r, quantidade: e.target.value } : r))}
                        />
                        <span className="w-6 text-sm text-slate-500">{unidade ?? ''}</span>
                        <Button
                          variante="fantasma"
                          tamanho="sm"
                          onClick={() => setPpItens(ppItens.filter((_, i) => i !== idx))}
                          title="Remover ingrediente"
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    )
                  })}
                  <Button
                    variante="contorno"
                    tamanho="sm"
                    onClick={() => setPpItens([...ppItens, { tipo: 'insumo', ref_id: '', quantidade: '' }])}
                  >
                    <Plus className="h-4 w-4" /> Adicionar ingrediente
                  </Button>
                </div>
              )}
              <div className="col-span-2 space-y-1.5">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={formPP.modoTexto}
                    onChange={(e) => setFormPP({ ...formPP, modoTexto: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-verde-700"
                  />
                  Colar a ficha do pré-preparo em texto (a IA monta os ingredientes)
                </label>
                {formPP.modoTexto && (
                  <Textarea
                    value={formPP.fichaTexto}
                    onChange={(e) => setFormPP({ ...formPP, fichaTexto: e.target.value })}
                    placeholder="Ex.: Molho da casa&#10;Maionese — 200 g&#10;Ketchup — 50 g&#10;Mostarda — 20 g"
                    rows={6}
                  />
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variante="fantasma"
              onClick={() => { cancelarRevisaoPP(); setNovoItem(null) }}
            >
              Cancelar
            </Button>
            {novoTipo === 'insumo' ? (
              <Button variante="primario" onClick={() => criarInsumo.mutate()} disabled={criarInsumo.isPending || !formInsumo.nome.trim()}>
                {criarInsumo.isPending ? 'Criando…' : 'Criar e vincular'}
              </Button>
            ) : revisaoPP ? (
              <Button
                variante="primario"
                onClick={() => confirmarFichaPP.mutate()}
                disabled={confirmarFichaPP.isPending || !formPP.nome.trim() || revisaoPP.linhas.length === 0}
              >
                {confirmarFichaPP.isPending ? 'Criando…' : `Confirmar e vincular (${revisaoPP.linhas.length} itens)`}
              </Button>
            ) : formPP.modoTexto ? (
              <Button
                variante="primario"
                onClick={() => extrairFichaPP.mutate()}
                disabled={extrairFichaPP.isPending || !formPP.fichaTexto.trim()}
              >
                {extrairFichaPP.isPending ? 'Extraindo ficha…' : 'Analisar ficha'}
              </Button>
            ) : (
              <Button
                variante="primario"
                onClick={() => criarPrePreparo.mutate()}
                disabled={criarPrePreparo.isPending || !formPP.nome.trim()}
              >
                {criarPrePreparo.isPending ? 'Criando…' : 'Criar e vincular'}
              </Button>
            )}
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

      <InsumoFormDialog
        open={novoInsumoIdx !== null}
        onOpenChange={(open) => { if (!open) setNovoInsumoIdx(null) }}
        onSalvo={(id) => {
          if (novoInsumoIdx !== null) {
            setPpItens(ppItens.map((r, i) => i === novoInsumoIdx ? { ...r, ref_id: id } : r))
          }
          setNovoInsumoIdx(null)
          setRematchSeed((s) => s + 1)
        }}
      />
    </div>
  )
}
