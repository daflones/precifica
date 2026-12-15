import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Fundo da aplicação Precifica Glass: creme + blobs verde/âmbar + grão sutil.
 * Renderizar uma única vez no shell (atrás de todo o conteúdo).
 */
export function GlassSurface({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={cn('bg-app grain relative min-h-screen', className)}>
      {children}
    </div>
  )
}
