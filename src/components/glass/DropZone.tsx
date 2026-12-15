import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { FileText, FileUp } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Área de drop animada: documento flutuando acima da zona, borda
 * tracejada que "respira" ao arrastar. Clique abre o seletor de arquivo.
 */
export function DropZone({
  onArquivo,
  arquivo,
  aceitar,
  titulo = 'Arraste o arquivo aqui',
  subtitulo,
  grande,
  className,
}: {
  onArquivo: (f: File) => void
  arquivo?: File | null
  aceitar?: string
  titulo?: string
  subtitulo?: string
  grande?: boolean
  className?: string
}) {
  const [arrastando, setArrastando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault()
        setArrastando(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onArquivo(f)
      }}
      className={cn(
        'relative flex w-full cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed text-center transition-all duration-200',
        grande ? 'px-8 py-14' : 'px-6 py-9',
        arrastando
          ? 'scale-[1.015] border-verde-600 bg-verde-50/70 shadow-[0_0_0_6px_rgba(42,132,98,0.12)]'
          : 'border-slate-300/80 bg-white/40 hover:border-verde-500/60 hover:bg-verde-50/40',
        className,
      )}
    >
      <motion.div
        animate={{ y: arrastando ? -8 : 0, rotate: arrastando ? -5 : 0, scale: arrastando ? 1.06 : 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 22 }}
        className={cn('float-y', !arrastando && '[animation-duration:5s]')}
      >
        <div
          className={cn(
            'flex items-center justify-center rounded-2xl shadow-md ring-1',
            grande ? 'h-16 w-16' : 'h-12 w-12',
            arquivo
              ? 'bg-verde-800 text-ambar-400 ring-verde-700'
              : 'bg-white text-slate-400 ring-slate-200',
          )}
        >
          {arquivo ? <FileText className={grande ? 'h-8 w-8' : 'h-6 w-6'} /> : <FileUp className={grande ? 'h-8 w-8' : 'h-6 w-6'} />}
        </div>
      </motion.div>

      <p className={cn('mt-4 font-medium text-slate-700', grande ? 'text-base' : 'text-sm')}>
        {arquivo ? arquivo.name : titulo}
      </p>
      {subtitulo && <p className="mt-1 text-xs text-slate-500">{subtitulo}</p>}

      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={aceitar}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onArquivo(f)
          e.target.value = ''
        }}
      />
    </button>
  )
}
