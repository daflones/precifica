import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  LayoutDashboard,
  UtensilsCrossed,
  ChefHat,
  Package,
  Receipt,
  TrendingUp,
  Settings,
  LogOut,
  Salad,
  FileUp,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'

export const secoes = [
  {
    rotulo: 'Principal',
    itens: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    rotulo: 'Gestão',
    itens: [
      { to: '/produtos', label: 'Produtos', icon: UtensilsCrossed, filhos: [
        { to: '/produtos', label: 'Pratos', end: true },
        { to: '/bebidas', label: 'Bebidas' },
        { to: '/drinks', label: 'Drinks' },
      ] },
      { to: '/pre-preparos', label: 'Pré-preparos', icon: ChefHat },
      { to: '/insumos', label: 'Insumos', icon: Package },
      { to: '/despesas', label: 'Despesas', icon: Receipt },
      { to: '/projecao', label: 'Projeção', icon: TrendingUp },
    ],
  },
  {
    rotulo: 'Operação',
    itens: [{ to: '/importacoes', label: 'Importações', icon: FileUp }],
  },
  {
    rotulo: 'Conta',
    itens: [{ to: '/configuracoes', label: 'Configurações', icon: Settings }],
  },
]

export function usePendencias() {
  const rest = useRestaurante()
  return useQuery({
    queryKey: ['importacoes-pendentes', rest.data?.id],
    enabled: Boolean(rest.data?.id),
    queryFn: async () => {
      const { count, error } = await supabase
        .from('importacoes')
        .select('id', { count: 'exact', head: true })
        .eq('restaurante_id', rest.data!.id)
        .in('status', ['processando', 'em_revisao'])
      if (error) throw error
      return count ?? 0
    },
    refetchInterval: 15000,
  })
}

function ItemNav({
  to,
  label,
  icon: Icon,
  end,
  badge,
  colapsado,
  filhos,
}: {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
  badge?: number
  colapsado?: boolean
  filhos?: { to: string; label: string; end?: boolean }[]
}) {
  const { pathname } = useLocation()
  const filhoAtivo = (f: { to: string; end?: boolean }) => (f.end ? pathname === f.to : pathname.startsWith(f.to))
  const grupoAtivo = Boolean(filhos?.some(filhoAtivo))
  const [aberto, setAberto] = useState(grupoAtivo)
  useEffect(() => { if (grupoAtivo) setAberto(true) }, [grupoAtivo])
  const ativo = (end ? pathname === to : pathname.startsWith(to)) || grupoAtivo
  return (
    <div>
      <NavLink
        to={to}
        end={end}
        title={colapsado ? label : undefined}
        className={cn(
          'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
          ativo ? 'text-white' : 'text-verde-100/60 hover:bg-white/5 hover:text-white',
          colapsado && 'justify-center px-0',
        )}
      >
        {ativo && (
          <motion.span
            layoutId="sidebar-item-ativo"
            className="absolute inset-0 rounded-xl bg-white/12 ring-1 ring-white/15"
            transition={{ type: 'spring', stiffness: 450, damping: 35 }}
          />
        )}
        <Icon className="relative z-10 h-[18px] w-[18px] shrink-0" />
        {!colapsado && <span className="relative z-10 flex-1 truncate">{label}</span>}
        {!colapsado && (badge ?? 0) > 0 && (
          <span className="relative z-10 rounded-full bg-ambar-500 px-2 py-0.5 text-[11px] font-bold text-verde-950 tnum">
            {badge}
          </span>
        )}
        {colapsado && (badge ?? 0) > 0 && (
          <span className="absolute right-1 top-1 z-10 h-2 w-2 rounded-full bg-ambar-500" />
        )}
        {filhos && !colapsado && (
          <span
            role="button"
            aria-label={aberto ? 'Recolher submenu' : 'Expandir submenu'}
            className="relative z-10 rounded-md p-0.5 hover:bg-white/15"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setAberto(!aberto) }}
          >
            {aberto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </span>
        )}
      </NavLink>
      {filhos && !colapsado && aberto && (
        <div className="ml-9 mt-0.5 space-y-0.5 border-l border-white/10 pl-3">
          {filhos.map((f) => (
            <NavLink
              key={f.to}
              to={f.to}
              end={f.end}
              className={cn(
                'block truncate rounded-lg px-2.5 py-1.5 text-[13px] transition-colors',
                filhoAtivo(f) ? 'bg-white/12 font-medium text-white' : 'text-verde-100/50 hover:bg-white/5 hover:text-white',
              )}
            >
              {f.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}

export function FloatingSidebar({
  colapsado,
  onToggle,
  onAbrirBusca,
}: {
  colapsado: boolean
  onToggle: () => void
  onAbrirBusca: () => void
}) {
  const { data: restaurante } = useRestaurante()
  const { signOut, session } = useAuth()
  const navigate = useNavigate()
  const pendencias = usePendencias()
  const email = session?.user?.email ?? ''
  const iniciais = (restaurante?.nome ?? 'P')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

  return (
    <motion.aside
      layout
      initial={false}
      animate={{ width: colapsado ? 72 : 248 }}
      transition={{ type: 'spring', stiffness: 350, damping: 34 }}
      className="glass-dark fixed bottom-4 left-4 top-4 z-40 hidden flex-col overflow-hidden rounded-3xl lg:flex"
    >
      {/* logo + campo IA */}
      <div className={cn('flex items-center gap-3 px-4 pt-5', colapsado && 'justify-center px-0')}>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ambar-500/20 ring-1 ring-ambar-400/30">
          <Salad className="h-5 w-5 text-ambar-400" />
        </div>
        {!colapsado && (
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold tracking-tight text-white">Precifica</div>
            <div className="truncate text-[11px] text-verde-100/50">{restaurante?.nome ?? 'Restaurante'}</div>
          </div>
        )}
      </div>

      {!colapsado ? (
        <button
          onClick={onAbrirBusca}
          className="mx-4 mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-verde-100/50 transition-colors hover:bg-white/10 hover:text-verde-100/80"
        >
          <Sparkles className="h-3.5 w-3.5 text-ambar-400" />
          <span className="flex-1 text-left">Buscar ou perguntar…</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">⌘K</kbd>
        </button>
      ) : (
        <button
          onClick={onAbrirBusca}
          title="Buscar (Ctrl+K)"
          className="mx-auto mt-4 flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ambar-400 transition-colors hover:bg-white/10"
        >
          <Sparkles className="h-4 w-4" />
        </button>
      )}

      {/* navegação */}
      <nav className={cn('mt-4 flex-1 space-y-5 overflow-y-auto px-3 pb-2', colapsado && 'px-2')}>
        {secoes.map((sec) => (
          <div key={sec.rotulo}>
            {!colapsado && (
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-verde-100/35">
                {sec.rotulo}
              </p>
            )}
            <div className="space-y-0.5">
              {sec.itens.map((item) => (
                <ItemNav
                  key={item.to}
                  {...item}
                  badge={item.to === '/importacoes' ? pendencias.data : 0}
                  colapsado={colapsado}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* rodapé: usuário + ações */}
      <div className={cn('space-y-1 border-t border-white/8 p-3', colapsado && 'p-2')}>
        <button
          onClick={onToggle}
          title={colapsado ? 'Expandir menu' : 'Recolher menu'}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs text-verde-100/50 transition-colors hover:bg-white/5 hover:text-verde-100/80',
            colapsado && 'justify-center px-0',
          )}
        >
          {colapsado ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!colapsado && 'Recolher menu'}
        </button>
        <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2', colapsado && 'justify-center px-0')}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ambar-500 text-xs font-bold text-verde-950">
            {iniciais}
          </div>
          {!colapsado && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-white">{restaurante?.nome}</div>
              <div className="truncate text-[10px] text-verde-100/40">{email}</div>
            </div>
          )}
          {!colapsado && (
            <button
              onClick={async () => {
                await signOut()
                navigate('/login')
              }}
              title="Sair"
              className="rounded-lg p-1.5 text-verde-100/50 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
        {colapsado && (
          <button
            onClick={async () => {
              await signOut()
              navigate('/login')
            }}
            title="Sair"
            className="flex w-full items-center justify-center rounded-xl px-3 py-2 text-verde-100/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>
    </motion.aside>
  )
}

/** Drawer mobile (overlay) — mesma navegação, abre/fecha com AnimatePresence. */
export function SidebarMobile({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const { data: restaurante } = useRestaurante()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const pendencias = usePendencias()

  return (
    <AnimatePresence>
      {aberto && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onFechar}
            className="fixed inset-0 z-40 bg-verde-950/40 backdrop-blur-sm lg:hidden"
          />
          <motion.aside
            initial={{ x: -300, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -300, opacity: 0.6 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="glass-dark fixed bottom-3 left-3 top-3 z-50 flex w-[260px] flex-col rounded-3xl lg:hidden"
          >
            <div className="flex items-center gap-3 px-4 pt-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ambar-500/20 ring-1 ring-ambar-400/30">
                <Salad className="h-5 w-5 text-ambar-400" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-bold text-white">Precifica</div>
                <div className="truncate text-[11px] text-verde-100/50">{restaurante?.nome}</div>
              </div>
            </div>
            <nav className="mt-5 flex-1 space-y-5 overflow-y-auto px-3" onClick={onFechar}>
              {secoes.map((sec) => (
                <div key={sec.rotulo}>
                  <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-verde-100/35">
                    {sec.rotulo}
                  </p>
                  <div className="space-y-0.5">
                    {sec.itens.map((item) => (
                      <ItemNav
                        key={item.to}
                        {...item}
                        badge={item.to === '/importacoes' ? pendencias.data : 0}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <div className="border-t border-white/8 p-3">
              <button
                onClick={async () => {
                  await signOut()
                  navigate('/login')
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-verde-100/60 hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-4 w-4" /> Sair
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
