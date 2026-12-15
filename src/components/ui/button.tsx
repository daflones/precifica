import * as React from 'react'
import { cn } from '@/lib/utils'

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'primario' | 'secundario' | 'fantasma' | 'perigo' | 'contorno' | 'ghost'
  tamanho?: 'sm' | 'md' | 'lg'
}

const variantes = {
  primario: 'bg-verde-800 text-white hover:bg-verde-700 hover:scale-[1.02] active:scale-[0.98] focus-visible:ring-verde-600 shadow-sm',
  secundario: 'bg-ambar-500 text-verde-950 hover:bg-ambar-400 hover:scale-[1.02] active:scale-[0.98] focus-visible:ring-ambar-500 shadow-sm',
  contorno: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-slate-400',
  fantasma: 'text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-400',
  ghost: 'text-slate-500 hover:text-slate-700 hover:bg-slate-100/50',
  perigo: 'bg-red-600 text-white hover:bg-red-500 hover:scale-[1.02] active:scale-[0.98] focus-visible:ring-red-500 shadow-sm',
}

const tamanhos = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
}

export function buttonClasses({
  variante = 'primario',
  tamanho = 'md',
  className,
}: Pick<ButtonProps, 'variante' | 'tamanho' | 'className'>) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white',
    'disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none disabled:scale-100',
    variantes[variante],
    tamanhos[tamanho],
    className,
  )
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variante = 'primario', tamanho = 'md', type = 'button', disabled, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={buttonClasses({ variante, tamanho, className })}
      {...props}
    />
  ),
)
Button.displayName = 'Button'
