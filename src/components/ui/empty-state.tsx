import type { LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export function EmptyState({
  icon: Icon,
  titulo,
  descricao,
  acaoLabel,
  onAcao,
}: {
  icon: LucideIcon
  titulo: string
  descricao: string
  acaoLabel?: string
  onAcao?: () => void
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-verde-50">
          <Icon className="h-8 w-8 text-verde-700" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-verde-950">{titulo}</h3>
          <p className="max-w-sm text-sm text-slate-500">{descricao}</p>
        </div>
        {acaoLabel && onAcao && (
          <Button variante="primario" onClick={onAcao}>
            {acaoLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
