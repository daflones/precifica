import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GlassCard } from '@/components/glass'
import { AuthShell } from '@/components/layout/AuthShell'
import { Salad, Sparkles } from 'lucide-react'
import { erroAmigavel } from '@/lib/formatadores'

const schema = z.object({
  email: z.string().email('E-mail inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
})
type Form = z.infer<typeof schema>

export function LoginPage() {
  const navigate = useNavigate()
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })

  async function onSubmit(d: Form) {
    setErro(null)
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: d.email, password: d.senha })
    setEnviando(false)
    if (error) {
      setErro(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : erroAmigavel(error))
      return
    }
    navigate('/')
  }

  return (
    <AuthShell>
      <GlassCard>
        <div className="mb-6 flex flex-col items-center gap-4 text-center">
          <div className="relative lg:hidden">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-verde-950 to-verde-800 shadow-lg">
              <Salad className="h-7 w-7 text-ambar-400" />
            </div>
            <div className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-ambar-500 shadow-md">
              <Sparkles className="h-3 w-3 text-white" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-verde-950">Entrar</h1>
            <p className="mt-1 text-sm text-slate-500">Precificação inteligente para restaurantes</p>
          </div>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email" className="text-sm font-medium">E-mail</Label>
            <Input id="email" type="email" autoComplete="email" className="h-11 text-base" {...register('email')} />
            {formState.errors.email && <p className="mt-1 text-xs text-red-600">{formState.errors.email.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="senha" className="text-sm font-medium">Senha</Label>
            <Input id="senha" type="password" autoComplete="current-password" className="h-11 text-base" {...register('senha')} />
            {formState.errors.senha && <p className="mt-1 text-xs text-red-600">{formState.errors.senha.message}</p>}
          </div>
          {erro && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {erro}
            </div>
          )}
          <Button type="submit" className="h-11 w-full text-base" variante="primario" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-medium text-verde-800 hover:underline">
            Cadastre-se
          </Link>
        </p>
      </GlassCard>
    </AuthShell>
  )
}
