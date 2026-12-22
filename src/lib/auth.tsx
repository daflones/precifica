import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

type AuthCtx = {
  session: Session | null
  user: User | null
  carregando: boolean
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthCtx>({ session: null, user: null, carregando: true, signOut: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let ativo = true
    supabase.auth.getSession().then(({ data }) => {
      if (!ativo) return
      setSession(data.session)
      setCarregando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      setCarregando(false)
    })
    // Abas suspensas pausam o timer de refresh do Supabase e o token expira —
    // ao voltar o foco, getSession() renova antes das próximas queries
    const aoFocar = () => {
      if (document.visibilityState === 'visible') void supabase.auth.getSession()
    }
    window.addEventListener('visibilitychange', aoFocar)
    window.addEventListener('focus', aoFocar)
    return () => {
      ativo = false
      sub.subscription.unsubscribe()
      window.removeEventListener('visibilitychange', aoFocar)
      window.removeEventListener('focus', aoFocar)
    }
  }, [])

  return (
    <Ctx.Provider
      value={{
        session,
        user: session?.user ?? null,
        carregando,
        signOut: async () => {
          await supabase.auth.signOut()
        },
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export function useAuth() {
  return useContext(Ctx)
}
