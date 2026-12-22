import { supabase } from '@/lib/supabase'
import type { Database } from '@/lib/database.types'

type Importacao = Database['precifica']['Tables']['importacoes']['Row']

export function formatoParaArquivo(f: File): string {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'xml') return 'xml'
  if (ext === 'pdf') return 'pdf'
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'imagem'
  if (ext === 'txt' || ext === 'csv') return 'texto'
  return 'imagem'
}

// Lote: várias fichas/notas em um texto só, separadas por uma linha com --- (ou ***, ===).
// Cada trecho vira uma importação própria — a IA identifica nome e ficha de cada produto.
export function dividirTextoEmDocumentos(txt: string): string[] {
  return txt.split(/^\s*[-*=_~•]{3,}\s*$/m).map((p) => p.trim()).filter(Boolean)
}

// Insere a importação, sobe o arquivo (se houver) e dispara a extração pela IA.
// Retorna os ids criados (um por documento quando o texto traz vários).
export async function enviarImportacao({
  restauranteId,
  tipo,
  formato,
  arquivo,
  texto,
  tipoProduto,
}: {
  restauranteId: string
  tipo: Importacao['tipo']
  formato: 'texto' | 'arquivo'
  arquivo?: File | null
  texto?: string
  tipoProduto?: string | null
}): Promise<string[]> {
  if (formato === 'texto') {
    const docs = dividirTextoEmDocumentos(texto ?? '')
    const ids: string[] = []
    for (const doc of docs) {
      const { data: imp, error } = await supabase
        .from('importacoes')
        .insert({
          restaurante_id: restauranteId,
          tipo,
          formato: 'texto',
          texto_original: doc,
          tipo_produto: tipoProduto ?? null,
        })
        .select('id')
        .single()
      if (error) throw error
      ids.push(imp.id)
    }
    await Promise.all(ids.map(async (impId) => {
      const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: impId } })
      if (fnErr) {
        await supabase.from('importacoes').update({ status: 'erro', erro_msg: fnErr.message }).eq('id', impId)
      }
    }))
    return ids
  }

  if (!arquivo) throw new Error('Selecione um arquivo ou cole o texto')
  const fmt = formatoParaArquivo(arquivo)
  const { data: imp, error } = await supabase
    .from('importacoes')
    .insert({
      restaurante_id: restauranteId,
      tipo,
      formato: fmt as Importacao['formato'],
      tipo_produto: tipoProduto ?? null,
    })
    .select('id')
    .single()
  if (error) throw error

  const path = `${restauranteId}/${imp.id}/${arquivo.name.replace(/[^\w.\-() ]/g, '_')}`
  const up = await supabase.storage.from('importacoes').upload(path, arquivo, { upsert: false })
  if (up.error) throw up.error
  const { error: upErr } = await supabase.from('importacoes').update({ arquivo_path: path }).eq('id', imp.id)
  if (upErr) throw upErr

  const { error: fnErr } = await supabase.functions.invoke('extrair-importacao', { body: { importacao_id: imp.id } })
  if (fnErr) {
    await supabase.from('importacoes').update({ status: 'erro', erro_msg: fnErr.message }).eq('id', imp.id)
    throw fnErr
  }
  return [imp.id]
}
