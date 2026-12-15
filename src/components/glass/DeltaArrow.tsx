import { ArrowUpRight, ArrowDownRight, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Seta de variação com semântica de custo:
 * - `bomQuandoSobe=false` (padrão, insumos): alta do custo = vermelho.
 * - `bomQuandoSobe=true` (margem/receita): alta = verde.
 */
export function DeltaArrow({
  delta,
  bomQuandoSobe = false,
  className,
}: {
  delta: number | null | undefined
  bomQuandoSobe?: boolean
  className?: string
}) {
  if (delta == null || Number.isNaN(delta)) return <span className="text-slate-400">—</span>
  const neutro = Math.abs(delta) < 0.05
  const sobe = delta > 0
  const bom = neutro ? true : sobe === bomQuandoSobe
  const Icon = neutro ? ArrowRight : sobe ? ArrowUpRight : ArrowDownRight
  const rotulo = `${sobe ? '+' : ''}${delta.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-xs font-semibold tnum',
        neutro ? 'text-slate-500' : bom ? 'text-verde-700' : 'text-red-600',
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {rotulo}
    </span>
  )
}
