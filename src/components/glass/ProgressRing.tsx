import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

/**
 * Anel de progresso animado (metas, DF%/DV%, ponto de equilíbrio).
 * `pct` em 0–100; cor muda conforme `limite` (verde até limite, âmbar acima, vermelho acima do dobro).
 */
export function ProgressRing({
  pct,
  rotulo,
  subtexto,
  tamanho = 96,
  limite,
  className,
}: {
  pct: number | null | undefined
  rotulo: string
  subtexto?: string
  tamanho?: number
  /** pct limiar: acima vira âmbar; acima de limite*2 vira vermelho */
  limite?: number
  className?: string
}) {
  const v = pct == null || Number.isNaN(pct) ? 0 : Math.min(100, Math.max(0, pct))
  const raio = (tamanho - 10) / 2
  const circ = 2 * Math.PI * raio
  const cor =
    limite == null ? '#2a8462' : v <= limite ? '#2a8462' : v <= limite * 2 ? '#d97706' : '#dc2626'

  return (
    <div className={cn('flex flex-col items-center gap-1.5', className)}>
      <div className="relative" style={{ width: tamanho, height: tamanho }}>
        <svg width={tamanho} height={tamanho} className="-rotate-90">
          <circle cx={tamanho / 2} cy={tamanho / 2} r={raio} fill="none" stroke="rgba(12,46,31,0.08)" strokeWidth={8} />
          <motion.circle
            cx={tamanho / 2}
            cy={tamanho / 2}
            r={raio}
            fill="none"
            stroke={cor}
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={circ}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ - (v / 100) * circ }}
            transition={{ type: 'spring', stiffness: 90, damping: 20 }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-lg font-bold text-verde-950 tnum">
            {pct == null ? '—' : `${Math.round(v)}%`}
          </span>
        </div>
      </div>
      <p className="text-xs font-medium text-slate-600">{rotulo}</p>
      {subtexto && <p className="text-[10px] text-slate-400">{subtexto}</p>}
    </div>
  )
}
