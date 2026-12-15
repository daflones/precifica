import { useLocation, useNavigate } from 'react-router-dom'
import { Bell, Menu, Search } from 'lucide-react'
import { usePendencias } from './FloatingSidebar'

const titulos: Record<string, string> = {
  '/': 'Dashboard',
  '/produtos': 'Produtos',
  '/pre-preparos': 'Pré-preparos',
  '/insumos': 'Insumos',
  '/importacoes': 'Importações',
  '/despesas': 'Despesas',
  '/projecao': 'Projeção',
  '/configuracoes': 'Configurações',
}

function tituloDaRota(pathname: string) {
  if (titulos[pathname]) return titulos[pathname]
  const base = '/' + pathname.split('/').filter(Boolean)[0]
  return titulos[base] ?? 'Precifica'
}

/** Barra superior de vidro: título, busca (⌘K), notificações e menu mobile. */
export function Topbar({
  onAbrirBusca,
  onAbrirMenuMobile,
}: {
  onAbrirBusca: () => void
  onAbrirMenuMobile: () => void
}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const pendencias = usePendencias()
  const titulo = tituloDaRota(pathname)

  return (
    <header className="glass sticky top-3 z-30 mx-3 mt-3 flex h-14 items-center gap-3 rounded-2xl px-3 md:mx-6 md:px-4 lg:top-4">
      <button
        onClick={onAbrirMenuMobile}
        className="rounded-xl p-2 text-slate-600 transition-colors hover:bg-white/60 lg:hidden"
        aria-label="Abrir menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <h1 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight text-verde-950 md:text-lg">
        {titulo}
      </h1>

      <button
        onClick={onAbrirBusca}
        className="hidden items-center gap-2 rounded-full border border-slate-200/70 bg-white/50 px-3.5 py-1.5 text-xs text-slate-500 transition-all hover:bg-white/80 hover:shadow-sm sm:flex"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Buscar…</span>
        <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">⌘K</kbd>
      </button>
      <button
        onClick={onAbrirBusca}
        className="rounded-full p-2 text-slate-600 transition-colors hover:bg-white/60 sm:hidden"
        aria-label="Buscar"
      >
        <Search className="h-4.5 w-4.5" />
      </button>

      <button
        onClick={() => navigate('/importacoes')}
        className="relative rounded-full p-2 text-slate-600 transition-colors hover:bg-white/60"
        aria-label="Notificações"
        title={pendencias.data ? `${pendencias.data} importação(ões) aguardando revisão` : 'Notificações'}
      >
        <Bell className="h-4.5 w-4.5" />
        {(pendencias.data ?? 0) > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ambar-500 px-1 text-[10px] font-bold text-verde-950">
            {pendencias.data}
          </span>
        )}
      </button>
    </header>
  )
}
