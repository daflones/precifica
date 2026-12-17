import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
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
import { Select } from '@/components/ui/input'
import { Textarea } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { tempoRelativo, erroAmigavel } from '@/lib/formatadores'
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
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [dialogOpen, setDialogOpen] = useState(false)
  const tipoInicial = TIPOS.some((t) => t.valor === searchParams.get('tipo')) ? searchParams.get('tipo')! : 'nota_fiscal'
  const [tipo, setTipo] = useState<string>(tipoInicial)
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
        .limit(50)
      if (error) throw error
      return data ?? []
    },
    refetchInterval: (q) => (q.state.data?.some((i) => i.status === 'processando') ? 3000 : false),
  })

  function formatoParaArquivo(f: File): string {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
    if (ext === 'xml') return 'xml'
    if (ext === 'pdf') return 'pdf'
    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'imagem'
    if (ext === 'txt' || ext === 'csv') return 'texto'
    return 'imagem'
  }

  // Lote: várias fichas em um texto só, separadas por uma linha com --- (ou ***, ===).
  // Cada trecho vira uma importação própria — a IA identifica nome e ficha de cada produto.
  function dividirTextoEmDocumentos(txt: string): string[] {
    return txt.split(/^\s*[-*=_~•]{3,}\s*$/m).map((p) => p.trim()).filter(Boolean)
  }

  async function enviar() {
    if (!restaurante?.id) return
    const usarTexto = formato === 'texto'
    if (!usarTexto && !arquivo) { toast.error('Selecione um arquivo ou cole o texto'); return }
    if (usarTexto && !texto.trim()) { toast.error('Cole o conteúdo da ficha/nota'); return }

    setEnviando(true)
    try {
      if (usarTexto) {
        const docs = dividirTextoEmDocumentos(texto)
        const ids: string[] = []
        for (const doc of docs) {
          const { data: imp, error } = await supabase
            .from('importacoes')
            .insert({
              restaurante_id: restaurante.id,
              tipo: tipo as Importacao['tipo'],
              formato: 'texto',
              texto_original: doc,
            })
            .select('id')
            .single()
          if (error) throw error
          ids.push(imp.id)
        }
        await Promise.all(ids.map(async (impId) => {
          const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: impId } })
          if (fnErr) {
            await supabase.from('importacoes').update({ status: 'erro', erro_msg: fnErr.message }).eq('id', impId)
          }
        }))
        queryClient.invalidateQueries({ queryKey: ['importacoes'] })
        toast.success(ids.length > 1 ? `${ids.length} fichas enviadas para processamento` : 'Importação enviada para processamento')
        setDialogOpen(false)
        resetForm()
        if (ids.length === 1) navigate(`/importacoes/${ids[0]}`)
        return
      }

      const fmt = formatoParaArquivo(arquivo!)
      const { data: imp, error } = await supabase
        .from('importacoes')
        .insert({
          restaurante_id: restaurante.id,
          tipo: tipo as Importacao['tipo'],
          formato: fmt as Importacao['formato'],
        })
        .select('id')
        .single()
      if (error) throw error

      const path = `${restaurante.id}/${imp.id}/${arquivo!.name.replace(/[^\w.\-() ]/g, '_')}`
      const up = await supabase.storage.from('importacoes').upload(path, arquivo!, { upsert: false })
      if (up.error) throw up.error
      const { error: upErr } = await supabase.from('importacoes').update({ arquivo_path: path }).eq('id', imp.id)
      if (upErr) throw upErr

      const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: imp.id } })
      if (fnErr) {
        await supabase.from('importacoes').update({ status: 'erro', erro_msg: fnErr.message }).eq('id', imp.id)
        throw fnErr
      }

      queryClient.invalidateQueries({ queryKey: ['importacoes'] })
      toast.success('Importação enviada para processamento')
      setDialogOpen(false)
      resetForm()
      navigate(`/importacoes/${imp.id}`)
    } catch (e) {
      toast.error(erroAmigavel(e))
    } finally {
      setEnviando(false)
    }
  }

  function resetForm() {
    setTipo(tipoInicial); setFormato(tipoInicial === 'nota_fiscal' ? 'xml' : 'imagem'); setArquivo(null); setTexto('')
  }

  return (
    <div className="space-y-6">
      <PageHeader titulo="Importações" descricao="Notas fiscais e fichas técnicas com revisão antes de salvar" icon={FileUp} acaoLabel="Nova importação" onAcao={() => { resetForm(); setDialogOpen(true) }} />

      <GlassCard padding="sm">
        <DropZone
          grande
          titulo="Arraste uma nota ou ficha para começar"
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
            onClick={() => { resetForm(); setTipo('ficha_produto'); setFormato('texto'); setDialogOpen(true) }}
          >
            <FileText className="h-4 w-4" /> ou escreva/cole a ficha em texto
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
                {importacoes.map((imp) => {
                  const st = STATUS[imp.status] ?? STATUS.erro
                  return (
                    <TableRow key={imp.id} className="cursor-pointer" onClick={() => navigate(`/importacoes/${imp.id}`)}>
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
                        <Button variante="fantasma" tamanho="sm" onClick={(e) => { e.stopPropagation(); navigate(`/importacoes/${imp.id}`) }}>
                          {imp.status === 'em_revisao' ? 'Revisar' : 'Ver'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <EmptyState icon={Inbox} titulo="Nenhuma importação" descricao="Importe uma nota fiscal (XML, foto ou PDF) ou uma ficha de produto para criar itens automaticamente — tudo passa por revisão antes de salvar." acaoLabel="Importar agora" onAcao={() => setDialogOpen(true)} />
          )}
        </div>
      </GlassCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova importação</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Tipo de documento</Label>
              <Select value={tipo} onChange={(e) => { setTipo(e.target.value); setFormato(e.target.value === 'nota_fiscal' ? 'xml' : 'imagem'); setArquivo(null) }}>
                {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.label}</option>)}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Formato</Label>
              <div className="grid grid-cols-2 gap-2">
                {(tipo === 'nota_fiscal'
                  ? [{ v: 'xml', l: 'XML NF-e', icon: FileCode }, { v: 'imagem', l: 'Foto/PDF', icon: ImageIcon }, { v: 'texto', l: 'Colar texto', icon: FileText }]
                  : [{ v: 'imagem', l: 'Foto/PDF', icon: ImageIcon }, { v: 'texto', l: 'Colar texto', icon: FileText }]
                ).map((f) => (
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
                subtitulo={tipo === 'nota_fiscal' && formato === 'xml' ? 'XML da NF-e (.xml)' : 'Imagem ou PDF (máx. 20 MB)'}
              />
            ) : (
              <div className="space-y-1.5">
                <Label>Conteúdo</Label>
                <Textarea
                  rows={8}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder={tipo === 'nota_fiscal' ? 'Cole aqui os dados da nota fiscal em texto…' : 'Cole aqui a ficha técnica em texto…'}
                  className="font-mono text-xs"
                />
                {tipo !== 'nota_fiscal' && (
                  <p className="text-xs text-slate-500">
                    Para importar várias fichas de uma vez, cole todas juntas separando cada uma com uma linha <code className="rounded bg-slate-100 px-1">---</code>. Cada ficha vira uma importação própria.
                  </p>
                )}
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
