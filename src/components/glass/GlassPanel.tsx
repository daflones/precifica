import * as React from 'react'
import { cn } from '@/lib/utils'

export type GlassPanelProps = React.HTMLAttributes<HTMLDivElement> & {
  /** 'dark' = vidro verde-escuro (sidebar flutuante, tooltips); 'light' = padrão */
  variante?: 'light' | 'dark'
  padding?: 'none' | 'sm' | 'md'
}

const paddings = { none: '', sm: 'p-3', md: 'p-5' }

/** Painel de vidro — claro (conteúdo) ou escuro (vidro verde, shell). */
export const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  ({ variante = 'light', padding = 'md', className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        variante === 'dark' ? 'glass-dark text-white' : 'glass text-slate-800',
        'rounded-2xl',
        paddings[padding],
        className,
      )}
      {...props}
    />
  ),
)
GlassPanel.displayName = 'GlassPanel'
