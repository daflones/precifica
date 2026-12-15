import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { Database } from '@/lib/database.types'

type Membro = Database['precifica']['Tables']['membros']['Row']
type Restaurante = Database['precifica']['Tables']['restaurantes']['Row']

export function useMembro() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['membro', user?.id],
    enabled: Boolean(user),
    queryFn: async (): Promise<Membro | null> => {
      const { data, error } = await supabase
        .from('membros')
        .select('*')
        .eq('user_id', user!.id)
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export function useRestaurante() {
  const membro = useMembro()
  return useQuery({
    queryKey: ['restaurante', membro.data?.restaurante_id],
    enabled: Boolean(membro.data?.restaurante_id),
    queryFn: async (): Promise<Restaurante | null> => {
      const { data, error } = await supabase
        .from('restaurantes')
        .select('*')
        .eq('id', membro.data!.restaurante_id)
        .single()
      if (error) throw error
      return data
    },
  })
}
