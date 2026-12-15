import * as React from 'react'
import { cn } from '@/lib/utils'

const tons = {
  padrao: 'bg-slate-100 text-slate-700 border-slate-200',
  verde: 'bg-verde-100 text-verde-800 border-verde-200',
  ambar: 'bg-amber-100 text-amber-800 border-amber-200',
  vermelho: 'bg-red-100 text-red-700 border-red-200',
  azul: 'bg-sky-100 text-sky-700 border-sky-200',
}

export function Badge({
  className,
  tom = 'padrao',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tom?: keyof typeof tons }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium', tons[tom], className)}
      {...props}
    />
  )
}
