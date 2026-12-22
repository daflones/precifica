import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth } from '@/lib/auth'
import { supabaseConfigurado } from '@/lib/supabase'
import { useMembro } from '@/hooks/useRestaurante'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { CadastroPage } from '@/features/auth/CadastroPage'
import { OnboardingPage } from '@/features/onboarding/OnboardingPage'
import { Salad } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'

// Code-splitting por rota: páginas pesadas (Recharts, tabelas) viram chunks.
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ProdutosPage = lazy(() =>
  import('@/features/produtos/ProdutosPage').then((m) => ({ default: m.ProdutosPage })),
)
const BebidasPage = lazy(() =>
  import('@/features/bebidas/BebidasPage').then((m) => ({ default: m.BebidasPage })),
)
const DrinksPage = lazy(() =>
  import('@/features/drinks/DrinksPage').then((m) => ({ default: m.DrinksPage })),
)
const PrePreparosPage = lazy(() =>
  import('@/features/pre-preparos/PrePreparosPage').then((m) => ({ default: m.PrePreparosPage })),
)
const InsumosPage = lazy(() =>
  import('@/features/insumos/InsumosPage').then((m) => ({ default: m.InsumosPage })),
)
const ImportacaoPage = lazy(() =>
  import('@/features/importacao/ImportacaoPage').then((m) => ({ default: m.ImportacaoPage })),
)
const RevisaoImportacao = lazy(() =>
  import('@/features/importacao/RevisaoImportacao').then((m) => ({ default: m.RevisaoImportacao })),
)
const DespesasPage = lazy(() =>
  import('@/features/despesas/DespesasPage').then((m) => ({ default: m.DespesasPage })),
)
const ProjecaoPage = lazy(() =>
  import('@/features/projecao/ProjecaoPage').then((m) => ({ default: m.ProjecaoPage })),
)
const ConfiguracoesPage = lazy(() =>
  import('@/features/configuracoes/ConfiguracoesPage').then((m) => ({ default: m.ConfiguracoesPage })),
)

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

function Carregando() {
  return (
    <div className="flex h-full items-center justify-center bg-fundo">
      <div className="flex flex-col items-center gap-3 text-slate-500">
        <Salad className="h-10 w-10 animate-pulse text-verde-800" />
        <p className="text-sm">Carregando…</p>
      </div>
    </div>
  )
}

function SemConfiguracao() {
  return (
    <div className="flex h-full items-center justify-center bg-fundo p-6">
      <div className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-amber-900">Supabase não configurado</h1>
        <p className="mt-2 text-sm text-amber-800">
          Crie o arquivo <code className="rounded bg-amber-100 px-1">.env</code> a partir do{' '}
          <code className="rounded bg-amber-100 px-1">.env.example</code> e preencha{' '}
          <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code> e{' '}
          <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code>.
        </p>
      </div>
    </div>
  )
}

function RotaProtegida({ children }: { children: ReactNode }) {
  const { session, carregando } = useAuth()
  const membro = useMembro()
  if (carregando || (session && membro.isLoading)) return <Carregando />
  if (!session) return <Navigate to="/login" replace />
  if (membro.data === null || (membro.isSuccess && !membro.data)) return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

function Rotas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<CadastroPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route
        element={
          <RotaProtegida>
            <AppLayout />
          </RotaProtegida>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="produtos" element={<ProdutosPage />} />
        <Route path="produtos/:id" element={<ProdutosPage />} />
        <Route path="bebidas" element={<BebidasPage />} />
        <Route path="drinks" element={<DrinksPage />} />
        <Route path="pre-preparos" element={<PrePreparosPage />} />
        <Route path="pre-preparos/:id" element={<PrePreparosPage />} />
        <Route path="insumos" element={<InsumosPage />} />
        <Route path="insumos/:id" element={<InsumosPage />} />
        <Route path="importacoes" element={<ImportacaoPage />} />
        <Route path="importacoes/:id" element={<RevisaoImportacao />} />
        <Route path="despesas" element={<DespesasPage />} />
        <Route path="projecao" element={<ProjecaoPage />} />
        <Route path="configuracoes" element={<ConfiguracoesPage />} />
      </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  if (!supabaseConfigurado) return <SemConfiguracao />
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Rotas />
        </BrowserRouter>
        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  )
}
