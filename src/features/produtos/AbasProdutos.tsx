import { useNavigate } from 'react-router-dom'
import { Tag } from 'lucide-react'
import { SegmentedTabs } from '@/components/glass'
import { Button } from '@/components/ui/button'

const ABAS = [
  { valor: 'prato', rotulo: 'Pratos', rota: '/produtos' },
  { valor: 'bebida', rotulo: 'Bebidas', rota: '/bebidas' },
  { valor: 'drink', rotulo: 'Drinks', rota: '/drinks' },
] as const

export type TipoProduto = (typeof ABAS)[number]['valor']

/** Abas Pratos | Bebidas | Drinks — navegação entre as páginas de produto */
export function AbasProdutos({ atual }: { atual: TipoProduto }) {
  const navigate = useNavigate()
  return (
    <div className="flex items-center justify-between gap-3">
      <SegmentedTabs
        idGrupo="produtos-tipo"
        valor={atual}
        onChange={(v) => navigate(ABAS.find((a) => a.valor === v)?.rota ?? '/produtos')}
        segmentos={ABAS.map(({ valor, rotulo }) => ({ valor, rotulo }))}
      />
      <Button variante="contorno" tamanho="sm" onClick={() => navigate('/configuracoes?tab=categorias')}>
        <Tag className="h-4 w-4" /> Categorias
      </Button>
    </div>
  )
}
