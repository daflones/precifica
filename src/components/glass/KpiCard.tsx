import { Line, LineChart, ResponsiveContainer } from 'recharts'
import type { LucideIcon } from 'lucide-react'
import { GlassCard, type GlassCardProps } from './GlassCard'
import { CountUp } from './CountUp'
import { StatPill } from './StatPill'
import { cn } from '@/lib/utils'

/**
 * Card de KPI do Super Dashboard: label, valor grande (CountUp, tabular-nums),
 * selo de delta opcional e sparkline opcional.
 */
export function KpiCard({
  rotulo,
  valor,
  formatar,
  delta,
  deltaTexto,
  bomQuandoSobe,
  icone: Icone,
  sparkline,
  sparkCor = '#2a8462',
  className,
  ...props
}: {
  rotulo: string
  valor: number | null | undefined
  formatar?: (v: number) => string
  delta?: number | null
  deltaTexto?: string
  bomQuandoSobe?: boolean
  icone?: LucideIcon
  /** série simples p/ sparkline (ex.: últimos valores) */
  sparkline?: number[]
  sparkCor?: string
  className?: string
} & GlassCardProps) {
  const dados = sparkline?.map((v, i) => ({ i, v }))
  return (
    <GlassCard interativo padding="md" className={cn('relative overflow-hidden', className)} {...props}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-verde-950 tnum">
            {valor == null ? '—' : <CountUp valor={valor} formatar={formatar} />}
          </p>
          {delta != null && (
            <div className="mt-2">
              <StatPill delta={delta} texto={deltaTexto} bomQuandoSobe={bomQuandoSobe} />
            </div>
          )}
        </div>
        {Icone && (
          <div className="rounded-2xl bg-verde-100/70 p-2.5 text-verde-800">
            <Icone className="h-5 w-5" aria-hidden />
          </div>
        )}
      </div>
      {dados && dados.length > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 opacity-60">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dados} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
              <Line type="monotone" dataKey="v" stroke={sparkCor} strokeWidth={2} dot={false} isAnimationActive />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </GlassCard>
  )
}
