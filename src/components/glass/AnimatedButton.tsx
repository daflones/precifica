import * as React from 'react'
import { motion } from 'motion/react'
import { buttonClasses, type ButtonProps } from '@/components/ui/button'

export type AnimatedButtonProps = Omit<
  ButtonProps,
  'onDrag' | 'onDragStart' | 'onDragEnd' | 'onDragEnter' | 'onDragLeave' | 'onDragOver' | 'onDrop' | 'onAnimationStart'
> & {
  /** adiciona leve glow na cor do botão */
  glow?: boolean
}

/**
 * Button com física de mola (Motion): hover scale + tap press.
 * Mesmas variantes/tamanhos do primitive `Button`.
 */
export const AnimatedButton = React.forwardRef<HTMLButtonElement, AnimatedButtonProps>(
  ({ className, variante = 'primario', tamanho = 'md', type = 'button', glow, disabled, ...props }, ref) => (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.03 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 420, damping: 26 }}
      className={buttonClasses({
        variante,
        tamanho,
        className: `${glow && variante === 'secundario' ? 'shadow-[0_6px_24px_rgba(245,158,11,0.35)]' : ''} ${className ?? ''}`,
      })}
      {...props}
    />
  ),
)
AnimatedButton.displayName = 'AnimatedButton'
