import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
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
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/produtos', label: 'Produtos', icon: UtensilsCrossed },
  { to: '/pre-preparos', label: 'Pré-preparos', icon: ChefHat },
  { to: '/insumos', label: 'Insumos', icon: Package },
  { to: '/importacoes', label: 'Importações', icon: FileUp, end: false },
  { to: '/despesas', label: 'Despesas', icon: Receipt },
  { to: '/projecao', label: 'Projeção', icon: TrendingUp },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

function usePendencias() {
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

export function AppLayout() {
  const { data: restaurante } = useRestaurante()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const pendencias = usePendencias()

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col bg-verde-950 text-verde-50 shadow-lg">
        <div className="flex items-center gap-3 px-5 py-6 border-b border-verde-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-verde-800">
            <Salad className="h-5 w-5 text-ambar-400" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight">Precifica</div>
            <div className="text-xs text-verde-100/60">{restaurante?.nome ?? 'Restaurante'}</div>
          </div>
        </div>
        <nav className="mt-4 flex-1 space-y-0.5 px-3">
          {nav.map(({ to, label, icon: Icon, end }) => {
            const badge = to === '/importacoes' ? (pendencias.data ?? 0) : 0
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-verde-800 text-white shadow-sm'
                      : 'text-verde-100/70 hover:bg-verde-900/50 hover:text-white',
                  )
                }
              >
                <Icon className="h-4.5 w-4.5" />
                <span className="flex-1">{label}</span>
                {badge > 0 && (
                  <span className="rounded-full bg-ambar-500 px-2 py-0.5 text-xs font-semibold text-verde-950">
                    {badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
        <div className="border-t border-verde-900 p-3">
          <button
            onClick={async () => {
              await signOut()
              navigate('/login')
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-verde-100/70 hover:bg-verde-900/50 hover:text-white transition-colors"
          >
            <LogOut className="h-4 w-4" /> Sair
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl p-6">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
