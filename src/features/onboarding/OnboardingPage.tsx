import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
  nome: z.string().min(2, 'Informe o nome do restaurante'),
  faturamento: z.string().optional(),
})
type Form = z.infer<typeof schema>

export function OnboardingPage() {
  const navigate = useNavigate()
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
      navigate('/', { replace: true })
    } catch (e) {
      setErro(erroAmigavel(e))
      setEnviando(false)
    }
  }

  return (
    <div className="bg-app grain flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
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
            <CardTitle className="text-2xl">Bem-vindo ao Precifica</CardTitle>
            <CardDescription className="text-base">Vamos cadastrar seu restaurante para começar</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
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
              {formState.errors.nome && <p className="text-xs text-red-600 mt-1">{formState.errors.nome.message}</p>}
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
              <p className="text-xs text-slate-500 mt-1">Usado para calcular DF% e markup base nas despesas.</p>
            </div>
            {erro && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {erro}
              </div>
            )}
            <Button 
              type="submit" 
              className="w-full h-11 text-base" 
              variante="primario" 
              disabled={enviando}
            >
              {enviando ? 'Criando…' : 'Criar restaurante'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
