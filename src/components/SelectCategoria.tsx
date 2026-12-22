import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { erroAmigavel, capitalizar } from '@/lib/formatadores'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'

export type CategoriaItem = { id: string; nome: string; ordem: number }

export function useCategorias(tipo: 'produto' | 'insumo' | 'despesa') {
  const { data: restaurante } = useRestaurante()
  return useQuery({
    queryKey: ['categorias', tipo, restaurante?.id],
    enabled: Boolean(restaurante?.id),
    queryFn: async (): Promise<CategoriaItem[]> => {
      const { data, error } = await supabase
        .from('categorias')
        .select('id, nome, ordem')
        .eq('restaurante_id', restaurante!.id)
        .eq('tipo', tipo)
        .order('ordem')
      if (error) throw error
      return data ?? []
    },
  })
}

const NOVA_CATEGORIA = '__nova__'

type Props = {
  tipo: 'produto' | 'insumo' | 'despesa'
  value: string
  onChange: (id: string) => void
  id?: string
  className?: string
}

export function SelectCategoria({ tipo, value, onChange, id, className }: Props) {
  const queryClient = useQueryClient()
  const { data: restaurante } = useRestaurante()
  const { data: categorias } = useCategorias(tipo)
  const [criando, setCriando] = useState(false)
  const [nome, setNome] = useState('')

  const criar = useMutation({
    mutationFn: async () => {
      const ordem = (categorias ?? []).reduce((m, c) => Math.max(m, c.ordem), 0) + 1
      const { data, error } = await supabase
        .from('categorias')
        .insert({ restaurante_id: restaurante!.id, tipo, nome: capitalizar(nome), ordem })
        .select('id')
        .single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (novoId) => {
      queryClient.invalidateQueries({ queryKey: ['categorias'] })
      onChange(novoId)
      setCriando(false)
      setNome('')
      toast.success('Categoria criada')
    },
    onError: (e) => toast.error(erroAmigavel(e)),
  })

  if (criando) {
    return (
      <div className="flex gap-2">
        <Input
          autoFocus
          value={nome}
          placeholder="Nome da nova categoria"
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (nome.trim()) criar.mutate()
            }
            if (e.key === 'Escape') setCriando(false)
          }}
        />
        <Button variante="primario" onClick={() => criar.mutate()} disabled={criar.isPending || !nome.trim()}>
          <Plus className="h-4 w-4" />
        </Button>
        <Button variante="fantasma" onClick={() => { setCriando(false); setNome('') }}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    )
  }

  return (
    <Select
      id={id}
      className={className}
      value={value}
      onChange={(e) => {
        if (e.target.value === NOVA_CATEGORIA) setCriando(true)
        else onChange(e.target.value)
      }}
    >
      <option value="">—</option>
      {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      <option value={NOVA_CATEGORIA}>+ Nova categoria…</option>
    </Select>
  )
}
