import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { Salad, Sparkles, TrendingUp, FileUp, Calculator } from 'lucide-react'

const PROVAS = [
  { icon: Calculator, texto: 'Preço sugerido pelo seu markup real, por canal de venda' },
  { icon: FileUp, texto: 'Nota fiscal ou foto: a IA cadastra insumos e fichas por você' },
  { icon: TrendingUp, texto: 'CMV, margem e lucro de cada prato atualizados ao vivo' },
]

/**
 * Casca das telas de entrada (login, cadastro, onboarding).
 * Painel de marca verde-escuro à esquerda com blobs e provas de valor;
 * formulário em card de vidro à direita.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-app grain flex min-h-screen">
      {/* Painel de marca */}
      <div className="relative hidden w-[46%] overflow-hidden bg-verde-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(560px 420px at 85% -5%, rgba(42,132,98,0.45), transparent 65%),' +
              'radial-gradient(480px 380px at 0% 100%, rgba(217,148,37,0.22), transparent 60%),' +
              'radial-gradient(360px 300px at 60% 60%, rgba(255,255,255,0.05), transparent 60%)',
          }}
        />
        <div className="relative flex items-center gap-3">
          <div className="relative">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 shadow-lg ring-1 ring-white/20 backdrop-blur">
              <Salad className="h-6 w-6 text-ambar-400" />
            </div>
            <div className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-ambar-500 shadow-md">
              <Sparkles className="h-3 w-3 text-white" />
            </div>
          </div>
          <span className="text-lg font-semibold tracking-tight text-white">Precifica</span>
        </div>

        <div className="relative max-w-md">
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl"
          >
            Seu cardápio com preço de verdade.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-4 text-base leading-relaxed text-white/65"
          >
            Pare de chutar margem. O Precifica cruza ficha técnica, custo de insumos e
            suas despesas para mostrar o lucro real de cada prato.
          </motion.p>

          <ul className="mt-10 space-y-4">
            {PROVAS.map((p, i) => (
              <motion.li
                key={p.texto}
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.45, delay: 0.2 + i * 0.1 }}
                className="flex items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 backdrop-blur"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ambar-500/15 ring-1 ring-ambar-500/25">
                  <p.icon className="h-4.5 w-4.5 text-ambar-400" />
                </div>
                <span className="text-sm leading-snug text-white/80">{p.texto}</span>
              </motion.li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/35">Feito para restaurantes que levam margem a sério.</p>
      </div>

      {/* Lado do formulário */}
      <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm"
        >
          {children}
        </motion.div>
      </div>
    </div>
  )
}
