import { european, normalize, tidy } from '../shared/hearing.ts'
import { withVocabulary } from './vocabulary.ts'

// O reconhecimento corre no servidor da app, neste PC: serve o ditado e o modo de voz.
const listeners = new Set<(percent: number | null) => void>()
let ready = false
let watching = false
/** Pedidos à espera: sem nenhum, não há descarga para acompanhar. */
let pending = 0

/** Enquanto o modelo não está pronto, vai dizendo quanto falta descarregar. */
async function watch() {
  if (watching || !listeners.size) return
  watching = true
  try {
    while (!ready && pending) {
      const status: { percent: number | null } = await fetch('/api/hear').then((r) => r.json())
      if (ready) break
      for (const listener of listeners) listener(status.percent)
      await new Promise((resolve) => setTimeout(resolve, 700))
    }
  } catch {
    // A percentagem é um extra: o erro que conta aparece na transcrição.
  }
  for (const listener of listeners) listener(null)
  watching = false
}

/** Percentagem da descarga do modelo; null quando não há nada a descarregar. */
export function onModelProgress(listener: (percent: number | null) => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** O modelo usado até à 0.21 ocupa centenas de MB no disco. */
async function forgetWhisper() {
  if (!(await caches.has('transformers-cache'))) return
  const cache = await caches.open('transformers-cache')
  for (const request of await cache.keys()) if (request.url.includes('/whisper-')) await cache.delete(request)
}

/** Sem áudio só prepara o modelo. O áudio é a 16 kHz e pode ser alterado aqui. */
export async function transcribe(audio?: Float32Array): Promise<string> {
  if (audio) normalize(audio)
  pending++
  if (!ready) void watch()
  const res = await fetch('/api/hear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: audio ? Int16Array.from(audio, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)) : new Uint8Array(),
  }).finally(() => pending--)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? `Erro ${res.status}`)
  if (!ready) void forgetWhisper().catch(() => {})
  ready = true
  return withVocabulary(european(tidy(json.text)))
}
