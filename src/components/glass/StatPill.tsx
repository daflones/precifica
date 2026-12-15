import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Selo de delta (ex.: "+12% vs mês anterior").
 * `bomQuandoSobe=false` inverte a cor (subida ruim — ex.: custo de insumo).
 */
export function StatPill({
  delta,
  texto,
  bomQuandoSobe = true,
  className,
}: {
  /** variação em pontos percentuais (12.5 = +12,5%) */
  delta: number | null | undefined
  /** legenda ao lado (ex.: "este mês") */
  texto?: string
  bomQuandoSobe?: boolean
  className?: string
}) {
  if (delta == null || Number.isNaN(delta)) return null
  const neutro = Math.abs(delta) < 0.05
  const sobe = delta > 0
  const bom = neutro ? null : sobe === bomQuandoSobe
  const Icon = neutro ? Minus : sobe ? TrendingUp : TrendingDown
  const rotulo = `${sobe ? '+' : ''}${delta.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tnum',
        neutro && 'bg-slate-200/80 text-slate-600',
        bom === true && 'bg-verde-100 text-verde-800',
        bom === false && 'bg-red-100 text-red-700',
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {rotulo}
      {texto && <span className="font-normal opacity-80">{texto}</span>}
    </span>
  )
}
