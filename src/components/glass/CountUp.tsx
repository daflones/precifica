import { useEffect, useRef } from 'react'
import { useMotionValue, useSpring, useInView } from 'motion/react'

/**
 * Número que anima do valor anterior ao novo ao montar/mudar.
 * `formatar` define a saída (padrão: inteiro com separador pt-BR).
 */
export function CountUp({
  valor,
  formatar = (v: number) => Math.round(v).toLocaleString('pt-BR'),
  className,
}: {
  valor: number
  formatar?: (v: number) => string
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { stiffness: 90, damping: 24 })
  const emVista = useInView(ref, { once: true, margin: '-20px' })

  useEffect(() => {
    if (emVista) mv.set(valor)
  }, [emVista, valor, mv])

  useEffect(() => {
    const unsub = spring.on('change', (v) => {
      if (ref.current) ref.current.textContent = formatar(v)
    })
    return unsub
  }, [spring, formatar])

  return (
    <span ref={ref} className={className}>
      {formatar(0)}
    </span>
  )
}
