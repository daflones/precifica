import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Search } from 'lucide-react'
import { secoes } from './FloatingSidebar'
import { cn } from '@/lib/utils'

type Acao = { rotulo: string; grupo: string; to: string; dica?: string }

const acoes: Acao[] = [
  ...secoes.flatMap((s) =>
    s.itens.map((i) => ({ rotulo: i.label, grupo: 'Ir para', to: i.to })),
  ),
  { rotulo: 'Novo produto', grupo: 'Ações', to: '/produtos?novo=1' },
  { rotulo: 'Novo insumo', grupo: 'Ações', to: '/insumos?novo=1' },
  { rotulo: 'Novo pré-preparo', grupo: 'Ações', to: '/pre-preparos?novo=1' },
  { rotulo: 'Importar nota fiscal', grupo: 'Ações', to: '/importacoes?tipo=nota_fiscal' },
  { rotulo: 'Importar ficha técnica', grupo: 'Ações', to: '/importacoes?tipo=ficha_produto' },
  { rotulo: 'Novo cenário de projeção', grupo: 'Ações', to: '/projecao' },
  { rotulo: 'Registrar despesa', grupo: 'Ações', to: '/despesas' },
]

function normalizar(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

/** Paleta de comandos (Ctrl/Cmd+K): busca páginas e ações rápidas. */
export function CommandPalette({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [busca, setBusca] = useState('')
  const [indice, setIndice] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (aberto) {
      setBusca('')
      setIndice(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [aberto])

  const filtradas = useMemo(() => {
    const q = normalizar(busca.trim())
    if (!q) return acoes
    return acoes.filter((a) => normalizar(a.rotulo).includes(q))
  }, [busca])

  const ir = (to: string) => {
    onFechar()
    navigate(to)
  }

  return (
    <AnimatePresence>
      {aberto && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onFechar}
            className="fixed inset-0 z-50 bg-verde-950/40 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="glass-lg fixed left-1/2 top-[18%] z-50 w-[92vw] max-w-xl -translate-x-1/2 overflow-hidden rounded-3xl"
          >
            <div className="flex items-center gap-3 border-b border-slate-200/60 px-5 py-4">
              <Search className="h-4.5 w-4.5 text-slate-400" />
              <input
                ref={inputRef}
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value)
                  setIndice(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setIndice((i) => Math.min(i + 1, filtradas.length - 1))
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setIndice((i) => Math.max(i - 1, 0))
                  } else if (e.key === 'Enter' && filtradas[indice]) {
                    ir(filtradas[indice].to)
                  } else if (e.key === 'Escape') {
                    onFechar()
                  }
                }}
                placeholder="Buscar página ou ação…"
                className="flex-1 bg-transparent text-[15px] text-slate-800 outline-none placeholder:text-slate-400"
              />
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">esc</kbd>
            </div>
            <div className="max-h-[46vh] overflow-y-auto p-2">
              {filtradas.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  Nada encontrado para “{busca}”.
                </p>
              )}
              {filtradas.map((a, i) => (
                <button
                  key={a.grupo + a.rotulo}
                  onMouseEnter={() => setIndice(i)}
                  onClick={() => ir(a.to)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm transition-colors',
                    i === indice ? 'bg-verde-900 text-white' : 'text-slate-700',
                  )}
                >
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                      i === indice ? 'bg-white/15 text-white/80' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {a.grupo}
                  </span>
                  <span className="flex-1">{a.rotulo}</span>
                  <ArrowRight className={cn('h-3.5 w-3.5', i === indice ? 'text-white/70' : 'text-slate-300')} />
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
