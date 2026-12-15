import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Sparkles, X, Send, Paperclip, Loader2, ArrowRight, Bot } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRestaurante } from '@/hooks/useRestaurante'
import { cn } from '@/lib/utils'
import { erroAmigavel } from '@/lib/formatadores'

/** Evento global para abrir o painel da assistente (ex.: botão do dashboard). */
export const EVENTO_ABRIR_ASSISTENTE = 'precifica:abrir-assistente'

type Msg = { id: string; papel: 'usuario' | 'assistente'; conteudo: string; linkRevisao?: string }

const TIPOS_ANEXO = [
  { valor: 'nota_fiscal', label: 'Nota fiscal' },
  { valor: 'ficha_produto', label: 'Ficha de produto' },
  { valor: 'ficha_preparo', label: 'Ficha de pré-preparo' },
] as const

function formatoParaArquivo(f: File): string {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'xml') return 'xml'
  if (ext === 'pdf') return 'pdf'
  if (ext === 'txt' || ext === 'csv') return 'texto'
  return 'imagem'
}

export function AiChatPanel() {
  const navigate = useNavigate()
  const { data: restaurante } = useRestaurante()
  const [aberto, setAberto] = useState(false)
  const [conversaId, setConversaId] = useState<string | null>(null)
  const [mensagens, setMensagens] = useState<Msg[]>([
    {
      id: 'inicial',
      papel: 'assistente',
      conteudo: 'Olá! Me conte o que quer cadastrar — uma compra, uma nota fiscal ou uma ficha técnica. Pode descrever em texto ou anexar um arquivo.',
    },
  ])
  const [entrada, setEntrada] = useState('')
  const [chips, setChips] = useState<string[]>([])
  const [perguntas, setPerguntas] = useState<string[]>([])
  const [pronto, setPronto] = useState(false)
  const [anexoPendente, setAnexoPendente] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const listaRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const abrir = () => setAberto(true)
    window.addEventListener(EVENTO_ABRIR_ASSISTENTE, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_ASSISTENTE, abrir)
  }, [])

  useEffect(() => {
    listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight, behavior: 'smooth' })
  }, [mensagens, chips])

  function push(papel: Msg['papel'], conteudo: string, linkRevisao?: string) {
    setMensagens((m) => [...m, { id: crypto.randomUUID(), papel, conteudo, linkRevisao }])
  }

  async function enviar(texto: string) {
    const msg = texto.trim()
    if (!msg || enviando) return
    setEntrada('')
    setChips([])
    setPerguntas([])
    push('usuario', msg)
    setEnviando(true)
    try {
      const { data, error } = await supabase.functions.invoke('assistente-cadastro', {
        body: { conversa_id: conversaId, mensagem: msg },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      setConversaId(data.conversa_id)
      push('assistente', data.resposta)
      setPerguntas(data.perguntas ?? [])
      setChips(data.chips ?? [])
      setPronto(Boolean(data.pronto_para_revisao))
    } catch (e) {
      toast.error(erroAmigavel(e))
      push('assistente', 'Desculpe, tive um problema para processar. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  async function enviarAnexo(tipo: string) {
    if (!anexoPendente || !restaurante?.id || enviando) return
    const arquivo = anexoPendente
    setAnexoPendente(null)
    push('usuario', `Anexo: ${arquivo.name} (${TIPOS_ANEXO.find((t) => t.valor === tipo)?.label ?? tipo})`)
    setEnviando(true)
    try {
      const formato = formatoParaArquivo(arquivo)
      const { data: imp, error } = await supabase
        .from('importacoes')
        .insert({
          restaurante_id: restaurante.id,
          tipo: tipo as 'nota_fiscal' | 'ficha_produto' | 'ficha_preparo',
          formato: formato as 'xml' | 'imagem' | 'pdf' | 'texto',
        })
        .select('id')
        .single()
      if (error) throw error

      const path = `${restaurante.id}/${imp.id}/${arquivo.name.replace(/[^\w.\-() ]/g, '_')}`
      const up = await supabase.storage.from('importacoes').upload(path, arquivo)
      if (up.error) throw up.error
      const { error: upErr } = await supabase.from('importacoes').update({ arquivo_path: path }).eq('id', imp.id)
      if (upErr) throw upErr

      const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: imp.id } })
      if (fnErr) throw fnErr

      push('assistente', 'Recebi o arquivo e já extraí os dados. Revise os itens antes de aplicar ao cadastro.', `/importacoes/${imp.id}`)
    } catch (e) {
      toast.error(erroAmigavel(e))
      push('assistente', 'Não consegui processar esse arquivo. Você pode tentar novamente ou descrever em texto.')
    } finally {
      setEnviando(false)
    }
  }

  async function gerarRevisao() {
    if (!conversaId || enviando) return
    setEnviando(true)
    try {
      const { data, error } = await supabase.functions.invoke('assistente-cadastro', {
        body: { conversa_id: conversaId, acao: 'gerar_revisao' },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      push('assistente', 'Pronto! Gerei a revisão da importação.', `/importacoes/${data.importacao_id}`)
      setPronto(false)
      navigate(`/importacoes/${data.importacao_id}`)
      setAberto(false)
    } catch (e) {
      toast.error(erroAmigavel(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      {/* Botão flutuante */}
      <motion.button
        type="button"
        aria-label="Abrir assistente de cadastro"
        onClick={() => setAberto(true)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        className="fixed bottom-5 right-5 z-40 flex h-13 w-13 items-center justify-center rounded-full bg-verde-800 text-ambar-400 shadow-[0_8px_24px_rgba(12,46,31,0.35)] ring-1 ring-verde-700/60 hover:bg-verde-700"
        style={{ width: 52, height: 52 }}
      >
        <Sparkles className="h-5 w-5" />
      </motion.button>

      <AnimatePresence>
        {aberto && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-verde-950/30 backdrop-blur-[2px]"
              onClick={() => setAberto(false)}
            />
            <motion.aside
              role="dialog"
              aria-label="Assistente de cadastro"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 32 }}
              className="glass-lg fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-md flex-col border-l border-white/40"
            >
              <div className="flex items-center justify-between border-b border-white/40 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-verde-800 text-ambar-400">
                    <Bot className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-verde-950">Assistente de cadastro</h2>
                    <p className="text-[11px] text-slate-500">Nada é gravado sem sua revisão</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setAberto(false)}
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/50 hover:text-slate-600"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div ref={listaRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {mensagens.map((m) => (
                  <div key={m.id} className={cn('flex', m.papel === 'usuario' ? 'justify-end' : 'justify-start')}>
                    <div
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm',
                        m.papel === 'usuario'
                          ? 'rounded-br-md bg-verde-800 text-white'
                          : 'rounded-bl-md border border-white/50 bg-white/70 text-verde-950',
                      )}
                    >
                      <p className="whitespace-pre-wrap">{m.conteudo}</p>
                      {m.linkRevisao && (
                        <button
                          type="button"
                          onClick={() => { setAberto(false); navigate(m.linkRevisao!) }}
                          className="mt-2 inline-flex items-center gap-1 rounded-full bg-ambar-500/90 px-3 py-1 text-xs font-medium text-white hover:bg-ambar-600"
                        >
                          Ir para a revisão <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {perguntas.length > 0 && (
                  <div className="space-y-1">
                    {perguntas.map((p) => (
                      <p key={p} className="text-xs text-slate-500">• {p}</p>
                    ))}
                  </div>
                )}

                {enviando && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-white/50 bg-white/70 px-3.5 py-2.5 text-sm text-slate-500 shadow-sm">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Pensando…
                    </div>
                  </div>
                )}
              </div>

              {/* Chips de resposta rápida / escolha de tipo do anexo */}
              {(chips.length > 0 || anexoPendente) && (
                <div className="flex flex-wrap gap-1.5 border-t border-white/40 px-4 py-2.5">
                  {anexoPendente ? (
                    <>
                      <span className="w-full text-[11px] text-slate-500">{anexoPendente.name} — esse arquivo é:</span>
                      {TIPOS_ANEXO.map((t) => (
                        <button
                          key={t.valor}
                          type="button"
                          onClick={() => enviarAnexo(t.valor)}
                          className="rounded-full border border-verde-200 bg-verde-50 px-3 py-1 text-xs font-medium text-verde-800 transition-colors hover:bg-verde-100"
                        >
                          {t.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setAnexoPendente(null)}
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-500 hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    chips.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => enviar(c)}
                        className="rounded-full border border-verde-200 bg-verde-50 px-3 py-1 text-xs font-medium text-verde-800 transition-colors hover:bg-verde-100"
                      >
                        {c}
                      </button>
                    ))
                  )}
                </div>
              )}

              <div className="border-t border-white/40 p-3">
                {pronto && (
                  <button
                    type="button"
                    onClick={gerarRevisao}
                    className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-ambar-500 px-3 py-2.5 text-sm font-semibold text-white shadow-md transition-colors hover:bg-ambar-600"
                  >
                    <ArrowRight className="h-4 w-4" /> Gerar revisão com o que conversamos
                  </button>
                )}
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    aria-label="Anexar arquivo"
                    onClick={() => fileRef.current?.click()}
                    className="rounded-xl border border-slate-200 bg-white/60 p-2.5 text-slate-500 transition-colors hover:bg-white hover:text-verde-700"
                  >
                    <Paperclip className="h-4.5 w-4.5" />
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept=".xml,.pdf,image/*,.txt,.csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) setAnexoPendente(f)
                      e.target.value = ''
                    }}
                  />
                  <textarea
                    rows={1}
                    value={entrada}
                    onChange={(e) => setEntrada(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        enviar(entrada)
                      }
                    }}
                    placeholder="Ex.: comprei 2kg de filé a 89,90 no Fornecedor Central"
                    className="min-h-10 flex-1 resize-none rounded-xl border border-slate-200 bg-white/70 px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-verde-500 focus:ring-2 focus:ring-verde-500/20"
                  />
                  <button
                    type="button"
                    aria-label="Enviar"
                    onClick={() => enviar(entrada)}
                    disabled={enviando || !entrada.trim()}
                    className="rounded-xl bg-verde-800 p-2.5 text-white shadow-sm transition-colors hover:bg-verde-700 disabled:opacity-40"
                  >
                    <Send className="h-4.5 w-4.5" />
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
