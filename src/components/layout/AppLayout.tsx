import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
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
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="mx-auto max-w-6xl"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <CommandPalette aberto={buscaAberta} onFechar={() => setBuscaAberta(false)} />
      <AiChatPanel />
    </GlassSurface>
  )
}
