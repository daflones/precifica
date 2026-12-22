import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { GlassSurface } from '@/components/glass'
import { FloatingSidebar, SidebarMobile } from './FloatingSidebar'
import { Topbar } from './Topbar'
import { CommandPalette } from './CommandPalette'
import { AiChatPanel } from '@/components/ai/AiChatPanel'

export function AppLayout() {
  const [colapsada, setColapsada] = useState(() => localStorage.getItem('sidebar-colapsada') === '1')
  const [menuMobile, setMenuMobile] = useState(false)
  const [buscaAberta, setBuscaAberta] = useState(false)
  const location = useLocation()

  useEffect(() => {
    localStorage.setItem('sidebar-colapsada', colapsada ? '1' : '0')
  }, [colapsada])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setBuscaAberta((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <GlassSurface className="flex h-screen overflow-hidden">
      <FloatingSidebar
        colapsado={colapsada}
        onToggle={() => setColapsada((v) => !v)}
        onAbrirBusca={() => setBuscaAberta(true)}
      />
      <SidebarMobile aberto={menuMobile} onFechar={() => setMenuMobile(false)} />

      <div
        className={`relative z-10 flex min-w-0 flex-1 flex-col overflow-y-auto transition-[margin] duration-300 ease-out ${
          colapsada ? 'lg:ml-[104px]' : 'lg:ml-[280px]'
        }`}
      >
        <Topbar onAbrirBusca={() => setBuscaAberta(true)} onAbrirMenuMobile={() => setMenuMobile(true)} />
        <main className="relative z-10 flex-1 px-3 pb-10 pt-4 md:px-6">
          {/* Transição por CSS (key no pathname remonta e anima a entrada) —
              sem AnimatePresence: com Outlet + lazy routes o exit podia travar e a página ficava em branco */}
          <div key={location.pathname} className="pagina-entra mx-auto max-w-6xl">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <CommandPalette aberto={buscaAberta} onFechar={() => setBuscaAberta(false)} />
      <AiChatPanel />
    </GlassSurface>
  )
}
