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
import { Salad } from 'lucide-react'
import { erroAmigavel } from '@/lib/formatadores'

const schema = z
  .object({
    nome: z.string().min(2, 'Informe seu nome'),
    email: z.string().email('E-mail inválido'),
    senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
    confirmar: z.string(),
  })
  .refine((d) => d.senha === d.confirmar, { message: 'As senhas não conferem', path: ['confirmar'] })
type Form = z.infer<typeof schema>

export function CadastroPage() {
  const navigate = useNavigate()
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })

  async function onSubmit(d: Form) {
    setErro(null)
    setEnviando(true)
    const { data, error } = await supabase.auth.signUp({
      email: d.email,
      password: d.senha,
      options: { data: { nome: d.nome } },
    })
    if (error) {
      setErro(error.message === 'User already registered' ? 'Este e-mail já está cadastrado.' : erroAmigavel(error))
      setEnviando(false)
      return
    }
    if (data.session) navigate('/')
    else setErro('Conta criada! Verifique seu e-mail para confirmar o cadastro e depois entre.')
    setEnviando(false)
  }

  return (
    <div className="bg-app grain flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-verde-950">
            <Salad className="h-6 w-6 text-ambar-400" />
          </div>
          <CardTitle className="text-xl">Criar conta</CardTitle>
          <CardDescription>Comece a precificar seu cardápio</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" autoComplete="name" {...register('nome')} />
              {formState.errors.nome && <p className="text-xs text-red-600">{formState.errors.nome.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" type="email" autoComplete="email" {...register('email')} />
              {formState.errors.email && <p className="text-xs text-red-600">{formState.errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senha">Senha</Label>
              <Input id="senha" type="password" autoComplete="new-password" {...register('senha')} />
              {formState.errors.senha && <p className="text-xs text-red-600">{formState.errors.senha.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmar">Confirmar senha</Label>
              <Input id="confirmar" type="password" autoComplete="new-password" {...register('confirmar')} />
              {formState.errors.confirmar && <p className="text-xs text-red-600">{formState.errors.confirmar.message}</p>}
            </div>
            {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
            <Button type="submit" className="w-full" disabled={enviando}>
              {enviando ? 'Criando…' : 'Cadastrar'}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-slate-500">
            Já tem conta?{' '}
            <Link to="/login" className="font-medium text-verde-800 hover:underline">
              Entrar
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
