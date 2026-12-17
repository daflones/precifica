import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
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
  nome: z.string().min(2, 'Informe o nome do restaurante'),
  faturamento: z.string().optional(),
})
type Form = z.infer<typeof schema>

export function OnboardingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })

  async function onSubmit(d: Form) {
    setErro(null)
    setEnviando(true)
    try {
      const { error } = await supabase.rpc('criar_restaurante', { p_nome: d.nome.trim() })
      if (error) {
        setErro(erroAmigavel(error))
        setEnviando(false)
        return
      }
      await queryClient.refetchQueries({ queryKey: ['membro'] })
      navigate('/', { replace: true })
    } catch (e) {
      setErro(erroAmigavel(e))
      setEnviando(false)
    }
  }

  return (
    <AuthShell>
      <GlassCard className="max-w-md">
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
            <h1 className="text-2xl font-bold tracking-tight text-verde-950">Bem-vindo ao Precifica</h1>
            <p className="mt-1 text-sm text-slate-500">Vamos cadastrar seu restaurante para começar</p>
          </div>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="nome" className="text-sm font-medium">Nome do restaurante</Label>
            <Input
              id="nome"
              placeholder="Ex.: Restaurante Sabor & Cia"
              autoFocus
              className="h-11 text-base"
              {...register('nome')}
            />
            {formState.errors.nome && <p className="mt-1 text-xs text-red-600">{formState.errors.nome.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="faturamento" className="text-sm font-medium">Faturamento médio mensal (opcional)</Label>
            <Input
              id="faturamento"
              inputMode="decimal"
              placeholder="Ex.: 80.000,00"
              className="h-11 text-base"
              {...register('faturamento')}
            />
            <p className="mt-1 text-xs text-slate-500">Usado para calcular DF% e markup base nas despesas.</p>
          </div>
          {erro && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {erro}
            </div>
          )}
          <Button type="submit" className="h-11 w-full text-base" variante="primario" disabled={enviando}>
            {enviando ? 'Criando…' : 'Criar restaurante'}
          </Button>
        </form>
      </GlassCard>
    </AuthShell>
  )
}
