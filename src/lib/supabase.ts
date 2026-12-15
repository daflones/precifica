import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigurado = Boolean(url && anonKey)

// O Precifica usa o schema dedicado `precifica` dentro do projeto Supabase
// compartilhado (o schema `public` pertence ao SeekerAi).
export const supabase = createClient<Database>(url ?? 'http://localhost:54321', anonKey ?? 'anon', {
  db: { schema: 'precifica' },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
})

export const supabaseFunctions = supabase.functions
