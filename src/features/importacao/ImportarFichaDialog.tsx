import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileText, Image as ImageIcon, Loader2, Upload } from 'lucide-react'
import { useRestaurante } from '@/hooks/useRestaurante'
import { DropZone } from '@/components/glass/DropZone'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, Textarea } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { erroAmigavel } from '@/lib/formatadores'
import { enviarImportacao } from '@/features/importacao/enviarImportacao'

/** Importação de ficha técnica — ambiente próprio, fora da aba Importações (só notas). */
export function ImportarFichaDialog({
  open,
  onOpenChange,
  tipo,
  tipoProduto,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  tipo: 'ficha_produto' | 'ficha_preparo'
  tipoProduto?: 'prato' | 'drink' | 'bebida'
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const [formato, setFormato] = useState<'arquivo' | 'texto'>('arquivo')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [texto, setTexto] = useState('')
  const [criarComo, setCriarComo] = useState<string>(tipoProduto ?? 'prato')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (open) {
      setFormato('arquivo')
      setArquivo(null)
      setTexto('')
      setCriarComo(tipoProduto ?? 'prato')
    }
  }, [open, tipoProduto])

  async function enviar() {
    if (!restaurante?.id) return
    if (formato === 'arquivo' && !arquivo) { toast.error('Selecione um arquivo ou cole o texto'); return }
    if (formato === 'texto' && !texto.trim()) { toast.error('Cole o conteúdo da ficha'); return }
    setEnviando(true)
    try {
      const ids = await enviarImportacao({
        restauranteId: restaurante.id,
        tipo,
        formato,
        arquivo,
        texto,
        tipoProduto: tipo === 'ficha_produto' && criarComo !== 'prato' ? criarComo : null,
      })
      queryClient.invalidateQueries({ queryKey: ['importacoes'] })
      toast.success(ids.length > 1 ? `${ids.length} fichas enviadas para processamento` : 'Ficha enviada para processamento')
      onOpenChange(false)
      if (ids.length === 1) navigate(`/importacoes/${ids[0]}`)
      else if (ids.length > 1) navigate(`/importacoes/${ids[0]}?fila=${ids.join(',')}`)
    } catch (e) {
      toast.error(erroAmigavel(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tipo === 'ficha_preparo' ? 'Importar ficha de pré-preparo' : 'Importar ficha técnica'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {tipo === 'ficha_produto' && (
            <div className="space-y-1.5">
              <Label>Criar como</Label>
              <Select value={criarComo} onChange={(e) => setCriarComo(e.target.value)}>
                <option value="prato">Prato</option>
                <option value="drink">Drink</option>
                <option value="bebida">Bebida</option>
              </Select>
              <p className="text-xs text-slate-500">O produto criado aparece na aba correspondente em Produtos.</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Formato</Label>
            <div className="grid grid-cols-2 gap-2">
              {[{ v: 'arquivo' as const, l: 'Foto/PDF', icon: ImageIcon }, { v: 'texto' as const, l: 'Colar texto', icon: FileText }].map((f) => (
                <button key={f.v} type="button" onClick={() => { setFormato(f.v); setArquivo(null) }}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${formato === f.v ? 'border-verde-700 bg-verde-50 text-verde-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                  <f.icon className="h-4 w-4" /> {f.l}
                </button>
              ))}
            </div>
          </div>

          {formato === 'arquivo' ? (
            <DropZone
              arquivo={arquivo}
              onArquivo={setArquivo}
              aceitar="image/*,.pdf"
              subtitulo="Foto ou PDF da ficha (máx. 20 MB)"
            />
          ) : (
            <div className="space-y-1.5">
              <Label>Ficha técnica em texto</Label>
              <Textarea
                rows={8}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={'Cole ou escreva a ficha técnica. Ex.:\n\n200 g de blend\n30 g de cheddar\n2 fatias de bacon'}
                className="font-mono text-xs"
              />
              <p className="text-xs text-slate-500">
                Para importar várias fichas de uma vez, cole todas juntas separando cada uma com uma linha <code className="rounded bg-slate-100 px-1">---</code>. Cada ficha vira uma importação própria.
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variante="fantasma" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variante="primario" onClick={enviar} disabled={enviando}>
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {enviando ? 'Enviando…' : 'Importar e revisar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
