import * as React from 'react'
import { motion, type HTMLMotionProps } from 'motion/react'
import { cn } from '@/lib/utils'

export type GlassCardProps = Omit<HTMLMotionProps<'div'>, 'children'> & {
  children?: React.ReactNode
  /** hover lift + sombra maior */
  interativo?: boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
  /** vidro mais opaco/blur maior */
  forte?: boolean
}

const paddings = { none: '', sm: 'p-4', md: 'p-5 md:p-6', lg: 'p-6 md:p-8' }

/**
 * Card de vidro claro — superfície padrão do Precifica Glass.
 * Usar como container; nunca dentro de linhas de tabelas densas.
 */
export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ children, interativo, padding = 'md', forte, className, ...props }, ref) => (
    <motion.div
      ref={ref}
      whileHover={interativo ? { y: -4 } : undefined}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className={cn(
        forte ? 'glass-lg' : 'glass',
        'rounded-3xl text-slate-800',
        interativo && 'transition-shadow hover:shadow-[var(--shadow-glass-lg)]',
        paddings[padding],
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  ),
)
GlassCard.displayName = 'GlassCard'
