import type { Provider } from '../../shared/types.ts'
import { getKey } from '../config.ts'
import type { Run, Turn } from './types.ts'

/** Qualquer API compatível com OpenAI: Gemini, OpenRouter, NVIDIA, Ollama, ... */
function endpoint(provider: Provider, path: string) {
  const key = getKey(provider.id)
  return {
    url: `${provider.baseUrl!.replace(/\/+$/, '')}${path}`,
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
  }
}

async function failure(res: Response): Promise<Error> {
  const body = (await res.text()).slice(0, 600)
  if (res.status === 429) {
    // «limit: 0» quer dizer que o plano não inclui o modelo: esperar não resolve.
    return new Error(
      /limit: 0\b/.test(body)
        ? 'O teu plano neste fornecedor não inclui este modelo (erro 429). Escolhe outro no seletor, ou ativa a faturação na conta do fornecedor.'
        : 'Chegaste ao limite de pedidos deste fornecedor (erro 429). Tenta daqui a pouco ou escolhe outro modelo.',
    )
  }
  return new Error(`O fornecedor respondeu ${res.status}: ${body}`)
}

export async function listRemoteModels(provider: Provider): Promise<string[]> {
  const { url, headers } = endpoint(provider, '/models')
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw await failure(res)
  const body = (await res.json()) as { data: { id: string }[] }
  return body.data.map((m) => m.id.replace(/^models\//, '')).sort()
}

/** Lê o corpo SSE e devolve o conteúdo de cada linha "data:". */
export async function* sseData(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()!
    for (const line of lines) {
      if (line.startsWith('data:')) yield line.slice(5).trim()
    }
  }
}

/** As imagens vão juntas na última mensagem do utilizador. */
function withImages(turns: Turn[], images: string[] = []) {
  if (!images.length) return turns
  const last = turns.at(-1)!
  const content = [{ type: 'text', text: last.content }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))]
  return [...turns.slice(0, -1), { role: last.role, content }]
}

export const runOpenAI: Run = async function* (r) {
  const { url, headers } = endpoint(r.provider, '/chat/completions')
  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal: r.signal,
    body: JSON.stringify({
      model: r.model,
      stream: true,
      messages: [{ role: 'system', content: r.system }, ...withImages(r.turns, r.images)],
      // Estas APIs só aceitam low/medium/high.
      ...(r.effort ? { reasoning_effort: r.effort === 'xhigh' || r.effort === 'max' ? 'high' : r.effort } : {}),
    }),
  })
  if (!res.ok || !res.body) throw await failure(res)
  for await (const data of sseData(res.body)) {
    if (data === '[DONE]') return
    const json = JSON.parse(data)
    if (json.error) throw new Error(json.error.message ?? 'Erro do fornecedor.')
    const delta = json.choices?.[0]?.delta
    // Cada fornecedor dá-lhe o seu nome (DeepSeek e NVIDIA; OpenRouter e Ollama).
    const thought = delta?.reasoning_content ?? delta?.reasoning
    if (typeof thought === 'string' && thought) yield { type: 'thinking', text: thought }
    const text = delta?.content
    if (text) yield { type: 'delta', text }
  }
}
