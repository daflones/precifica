import { Component, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = { children: ReactNode }
type State = { erro: Error | null }

/** Evita tela em branco: qualquer erro de render na rota vira mensagem com recarga. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null }

  static getDerivedStateFromError(erro: Error): State {
    return { erro }
  }

  componentDidCatch(erro: Error, info: { componentStack: string }) {
    console.error('[ErrorBoundary]', erro, info.componentStack)
  }

  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="flex min-h-[40vh] items-center justify-center p-6">
        <div className="glass max-w-md rounded-3xl p-8 text-center">
          <TriangleAlert className="mx-auto h-10 w-10 text-ambar-600" />
          <h2 className="mt-3 text-lg font-semibold text-verde-950">Algo deu errado nesta tela</h2>
          <p className="mt-1 text-sm text-slate-600">{this.state.erro.message}</p>
          <Button
            variante="primario"
            tamanho="sm"
            className="mt-4"
            onClick={() => window.location.reload()}
          >
            Recarregar página
          </Button>
        </div>
      </div>
    )
  }
}
