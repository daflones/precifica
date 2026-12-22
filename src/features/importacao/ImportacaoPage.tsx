import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileUp, Upload, FileText, Image as ImageIcon, FileCode, Loader2, Inbox } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { PageHeader } from '@/components/ui/page-header'
import { GlassCard } from '@/components/glass'
import { DropZone } from '@/components/glass/DropZone'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { tempoRelativo, erroAmigavel } from '@/lib/formatadores'
import { formatoParaArquivo, enviarImportacao } from '@/features/importacao/enviarImportacao'
import type { Database } from '@/lib/database.types'

type Importacao = Database['precifica']['Tables']['importacoes']['Row']

const TIPOS = [
  { valor: 'nota_fiscal', label: 'Nota fiscal' },
  { valor: 'ficha_produto', label: 'Ficha de produto' },
  { valor: 'ficha_preparo', label: 'Ficha de pré-preparo' },
] as const

const STATUS: Record<string, { label: string; tom: 'verde' | 'ambar' | 'vermelho' | 'azul' | 'padrao' }> = {
  processando: { label: 'Processando', tom: 'azul' },
  em_revisao: { label: 'Em revisão', tom: 'ambar' },
  confirmada: { label: 'Confirmada', tom: 'verde' },
  descartada: { label: 'Descartada', tom: 'padrao' },
  erro: { label: 'Erro', tom: 'vermelho' },
}

export function ImportacaoPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [formato, setFormato] = useState<string>('xml')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)

  const { data: importacoes, isLoading } = useQuery({
    queryKey: ['importacoes', restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<Importacao[]> => {
      const { data, error } = await supabase
        .from('importacoes')
        .select('*')
        .eq('restaurante_id', restaurante!.id)
        .order('criado_em', { ascending: false })
      if (error) throw error
      return data ?? []
    },
    refetchInterval: (q) => (q.state.data?.some((i) => i.status === 'processando') ? 3000 : false),
  })

  // Paginação client-side da lista
  const POR_PAGINA = 15
  const [pagina, setPagina] = useState(0)
  const totalPaginas = Math.max(1, Math.ceil((importacoes?.length ?? 0) / POR_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas - 1)
  const paginadas = (importacoes ?? []).slice(paginaAtual * POR_PAGINA, (paginaAtual + 1) * POR_PAGINA)

  // Fila de revisão: entrar em qualquer item "em_revisao" reconstrói a fila com
  // todas as pendentes — retoma a revisão em lote de onde parou
  const filaRevisao = (importacoes ?? []).filter((i) => i.status === 'em_revisao').map((i) => i.id)
  const urlRevisao = (imp: Importacao) =>
    imp.status === 'em_revisao' && filaRevisao.length > 1
      ? `/importacoes/${imp.id}?fila=${filaRevisao.join(',')}`
      : `/importacoes/${imp.id}`

  async function enviar() {
    if (!restaurante?.id) return
    const usarTexto = formato === 'texto'
    if (!usarTexto && !arquivo) { toast.error('Selecione um arquivo ou cole o texto'); return }
    if (usarTexto && !texto.trim()) { toast.error('Cole o conteúdo da nota'); return }

    setEnviando(true)
    try {
      const ids = await enviarImportacao({
        restauranteId: restaurante.id,
        tipo: 'nota_fiscal',
        formato: usarTexto ? 'texto' : 'arquivo',
        arquivo,
        texto,
      })
      queryClient.invalidateQueries({ queryKey: ['importacoes'] })
      toast.success(ids.length > 1 ? `${ids.length} documentos enviados para processamento` : 'Importação enviada para processamento')
      setDialogOpen(false)
      resetForm()
      if (ids.length === 1) navigate(`/importacoes/${ids[0]}`)
      else if (ids.length > 1) navigate(`/importacoes/${ids[0]}?fila=${ids.join(',')}`)
    } catch (e) {
      toast.error(erroAmigavel(e))
    } finally {
      setEnviando(false)
    }
  }

  function resetForm() {
    setFormato('xml'); setArquivo(null); setTexto('')
  }

  return (
    <div className="space-y-6">
      <PageHeader titulo="Importações" descricao="Notas fiscais e listas de insumos com revisão antes de salvar" icon={FileUp} acaoLabel="Nova importação" onAcao={() => { resetForm(); setDialogOpen(true) }} />

      <GlassCard padding="sm">
        <DropZone
          grande
          titulo="Arraste uma nota fiscal ou lista de insumos para começar"
          subtitulo="XML de NF-e, foto, PDF ou imagem — a IA extrai e você revisa antes de salvar"
          onArquivo={(f) => {
            setArquivo(f)
            setFormato(formatoParaArquivo(f))
            setDialogOpen(true)
          }}
        />
        <div className="mt-3 flex justify-center">
          <Button
            variante="fantasma"
            tamanho="sm"
            onClick={() => { resetForm(); setFormato('texto'); setDialogOpen(true) }}
          >
            <FileText className="h-4 w-4" /> ou escreva/cole a nota em texto
          </Button>
        </div>
      </GlassCard>

      <GlassCard>
        <h3 className="mb-3 text-sm font-semibold text-verde-950">Histórico de importações</h3>
        <div>
          {isLoading ? (
            <div className="h-40 animate-pulse bg-slate-100 rounded-lg" />
          ) : importacoes && importacoes.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Formato</TableHead>
                  <TableHead>Fornecedor / Ficha</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginadas.map((imp) => {
                  const st = STATUS[imp.status] ?? STATUS.erro
                  return (
                    <TableRow key={imp.id} className="cursor-pointer" onClick={() => navigate(urlRevisao(imp))}>
                      <TableCell className="font-medium">{TIPOS.find((t) => t.valor === imp.tipo)?.label ?? imp.tipo}</TableCell>
                      <TableCell className="uppercase text-xs text-slate-500">{imp.formato}</TableCell>
                      <TableCell className="text-sm text-slate-600">
                        {imp.fornecedor_nome ?? (imp.cabecalho as any)?.nome ?? '—'}
                        {imp.numero_nota ? ` · NF ${imp.numero_nota}` : ''}
                      </TableCell>
                      <TableCell>
                        <Badge tom={st.tom}>
                          {imp.status === 'processando' && <Loader2 className="h-3 w-3 animate-spin" />}
                          {st.label}
                        </Badge>
                        {imp.status === 'erro' && imp.erro_msg && <p className="mt-1 text-xs text-red-600 max-w-xs truncate">{imp.erro_msg}</p>}
                      </TableCell>
                      <TableCell className="text-sm text-slate-500">{tempoRelativo(imp.criado_em)}</TableCell>
                      <TableCell className="text-right">
                        <Button variante="fantasma" tamanho="sm" onClick={(e) => { e.stopPropagation(); navigate(urlRevisao(imp)) }}>
                          {imp.status === 'em_revisao' ? 'Revisar' : 'Ver'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <EmptyState icon={Inbox} titulo="Nenhuma importação" descricao="Importe uma nota fiscal (XML, foto ou PDF) ou uma lista de insumos para criar itens automaticamente — tudo passa por revisão antes de salvar." acaoLabel="Importar agora" onAcao={() => setDialogOpen(true)} />
          )}
          {(importacoes?.length ?? 0) > POR_PAGINA && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">
                {paginaAtual * POR_PAGINA + 1}–{Math.min((paginaAtual + 1) * POR_PAGINA, importacoes!.length)} de {importacoes!.length}
              </span>
              <div className="flex items-center gap-1">
                <Button variante="contorno" tamanho="sm" disabled={paginaAtual === 0} onClick={() => setPagina(0)} title="Primeira página">«</Button>
                <Button variante="contorno" tamanho="sm" disabled={paginaAtual === 0} onClick={() => setPagina(paginaAtual - 1)}>Anterior</Button>
                <span className="px-2 text-xs text-slate-500">{paginaAtual + 1} / {totalPaginas}</span>
                <Button variante="contorno" tamanho="sm" disabled={paginaAtual >= totalPaginas - 1} onClick={() => setPagina(paginaAtual + 1)}>Próxima</Button>
                <Button variante="contorno" tamanho="sm" disabled={paginaAtual >= totalPaginas - 1} onClick={() => setPagina(totalPaginas - 1)} title="Última página">»</Button>
              </div>
            </div>
          )}
        </div>
      </GlassCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova importação</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Formato</Label>
              <div className="grid grid-cols-3 gap-2">
                {[{ v: 'xml', l: 'XML NF-e', icon: FileCode }, { v: 'imagem', l: 'Foto/PDF', icon: ImageIcon }, { v: 'texto', l: 'Colar texto', icon: FileText }].map((f) => (
                  <button key={f.v} type="button" onClick={() => { setFormato(f.v); setArquivo(null) }}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${formato === f.v ? 'border-verde-700 bg-verde-50 text-verde-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                    <f.icon className="h-4 w-4" /> {f.l}
                  </button>
                ))}
              </div>
            </div>

            {formato !== 'texto' ? (
              <DropZone
                arquivo={arquivo}
                onArquivo={(f) => { setArquivo(f); setFormato(formatoParaArquivo(f)) }}
                aceitar={formato === 'xml' ? '.xml,text/xml' : formato === 'pdf' ? '.pdf,application/pdf' : 'image/*,.pdf'}
                subtitulo={formato === 'xml' ? 'XML da NF-e (.xml)' : 'Imagem ou PDF da nota (máx. 20 MB)'}
              />
            ) : (
              <div className="space-y-1.5">
                <Label>Conteúdo</Label>
                <Textarea
                  rows={8}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Cole aqui os dados da nota fiscal ou da lista de insumos em texto…"
                  className="font-mono text-xs"
                />
                <p className="text-xs text-slate-500">
                  Várias notas/listas em um texto só: separe cada uma com uma linha <code className="rounded bg-slate-100 px-1">---</code>.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variante="fantasma" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variante="primario" onClick={enviar} disabled={enviando}>
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {enviando ? 'Enviando…' : 'Importar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
