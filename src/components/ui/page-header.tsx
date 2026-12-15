import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function PageHeader({
  titulo,
  descricao,
  icon: Icon,
  acaoLabel,
  onAcao,
}: {
  titulo: string
  descricao?: string
  icon?: LucideIcon
  acaoLabel?: string
  onAcao?: () => void
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="flex items-start gap-4">
        {Icon && (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-verde-950">
            <Icon className="h-6 w-6 text-ambar-400" />
          </div>
        )}
        <div>
          <h1 className="text-2xl font-semibold text-verde-950">{titulo}</h1>
          {descricao && <p className="mt-1 text-sm text-slate-500">{descricao}</p>}
        </div>
      </div>
      {acaoLabel && onAcao && (
        <Button variante="primario" onClick={onAcao}>
          {acaoLabel}
        </Button>
      )}
    </div>
  )
}
