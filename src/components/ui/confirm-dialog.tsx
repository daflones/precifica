import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { AlertTriangle } from 'lucide-react'

/** Confirmação no padrão visual da plataforma (substitui window.confirm). */
export function ConfirmDialog({
  aberto,
  titulo,
  mensagem,
  confirmar = 'Confirmar',
  cancelar = 'Cancelar',
  tom = 'padrao',
  onConfirmar,
  onCancelar,
  carregando,
}: {
  aberto: boolean
  titulo: string
  mensagem: string
  confirmar?: string
  cancelar?: string
  tom?: 'padrao' | 'perigo'
  onConfirmar: () => void
  onCancelar: () => void
  carregando?: boolean
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onCancelar() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {tom === 'perigo' && <AlertTriangle className="h-4 w-4 text-ambar-600" />}
            {titulo}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm leading-relaxed text-slate-600">{mensagem}</p>
        <DialogFooter>
          <Button variante="fantasma" onClick={onCancelar} disabled={carregando}>{cancelar}</Button>
          <Button variante="primario" onClick={onConfirmar} disabled={carregando}>
            {carregando ? 'Processando…' : confirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
