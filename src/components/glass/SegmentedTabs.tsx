import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

export type Segmento = {
  valor: string
  rotulo: string
  /** contador exibido ao lado do rótulo (ex.: "Pendentes 3") */
  contador?: number
}

/**
 * Abas em pill segmentada (estilo "Todos • Concluídas 13 • Pendentes 3")
 * com indicador animado via layoutId. Vidro sutil por fora, pill escura no ativo.
 */
export function SegmentedTabs({
  segmentos,
  valor,
  onChange,
  idGrupo,
  className,
}: {
  segmentos: Segmento[]
  valor: string
  onChange: (valor: string) => void
  /** prefixo único do layoutId quando há mais de uma instância na página */
  idGrupo?: string
  className?: string
}) {
  const grupo = idGrupo ?? 'seg'
  return (
    <div
      role="tablist"
      className={cn('glass-subtle inline-flex items-center gap-1 rounded-full p-1', className)}
    >
      {segmentos.map((s) => {
        const ativo = s.valor === valor
        return (
          <button
            key={s.valor}
            role="tab"
            aria-selected={ativo}
            onClick={() => onChange(s.valor)}
            className={cn(
              'relative rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar-500',
              ativo ? 'text-white' : 'text-slate-600 hover:text-slate-800',
            )}
          >
            {ativo && (
              <motion.span
                layoutId={`${grupo}-seg-indicador`}
                className="absolute inset-0 rounded-full bg-verde-900 shadow-sm"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {s.rotulo}
              {typeof s.contador === 'number' && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[11px] font-semibold tnum',
                    ativo ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600',
                  )}
                >
                  {s.contador}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
