import type { LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

export function EmBreve({ titulo, descricao, icon: Icon }: { titulo: string; descricao: string; icon: LucideIcon }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-verde-950">{titulo}</h1>
        <p className="mt-1 text-sm text-slate-500">{descricao}</p>
      </div>
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-verde-50">
            <Icon className="h-7 w-7 text-verde-800" />
          </div>
          <p className="font-medium text-slate-700">Em construção</p>
          <p className="max-w-sm text-sm text-slate-500">
            Esta tela será implementada na próxima etapa do projeto.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
