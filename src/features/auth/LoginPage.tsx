import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
    <div className="bg-app grain flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center space-y-4">
          <div className="relative">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-verde-950 to-verde-800 shadow-lg">
              <Salad className="h-8 w-8 text-ambar-400" />
            </div>
            <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-ambar-500 flex items-center justify-center shadow-md">
              <Sparkles className="h-3 w-3 text-white" />
            </div>
          </div>
          <div>
            <CardTitle className="text-2xl">Precifica</CardTitle>
            <CardDescription className="text-base">Precificação inteligente para restaurantes</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">E-mail</Label>
              <Input id="email" type="email" autoComplete="email" className="h-11 text-base" {...register('email')} />
              {formState.errors.email && <p className="text-xs text-red-600 mt-1">{formState.errors.email.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="senha" className="text-sm font-medium">Senha</Label>
              <Input id="senha" type="password" autoComplete="current-password" className="h-11 text-base" {...register('senha')} />
              {formState.errors.senha && <p className="text-xs text-red-600 mt-1">{formState.errors.senha.message}</p>}
            </div>
            {erro && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {erro}
              </div>
            )}
            <Button type="submit" className="w-full h-11 text-base" variante="primario" disabled={enviando}>
              {enviando ? 'Entrando…' : 'Entrar'}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            Ainda não tem conta?{' '}
            <Link to="/cadastro" className="font-medium text-verde-800 hover:underline">
              Cadastre-se
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
