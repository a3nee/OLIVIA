import type { Reply } from './dictation.worker.ts'
import { withVocabulary } from './vocabulary.ts'

// Um só motor para o ditado e para o modo de voz: o modelo fica carregado.
let worker: Worker | undefined
let nextId = 0
const waiting = new Map<number, { resolve: (text: string) => void; reject: (e: Error) => void }>()
const listeners = new Set<(percent: number | null) => void>()

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./dictation.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'progress') {
      for (const listener of listeners) listener(data.percent < 100 ? data.percent : null)
      return
    }
    for (const listener of listeners) listener(null)
    const request = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.type === 'error') request?.reject(new Error(data.message))
    else request?.resolve(data.type === 'text' ? withVocabulary(data.text) : '')
  }
  return worker
}

/** Percentagem da descarga do modelo; null quando não há nada a descarregar. */
export function onModelProgress(listener: (percent: number | null) => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Quem fala baixo ou longe do microfone chega ao Whisper com o volume de quem fala bem. */
function normalize(audio: Float32Array) {
  let peak = 0
  for (const v of audio) peak = Math.max(peak, Math.abs(v))
  if (!peak || peak >= 0.5) return
  const gain = Math.min(40, 0.9 / peak)
  for (let i = 0; i < audio.length; i++) audio[i] *= gain
}

/** Sem áudio só carrega o modelo. O áudio é transferido e deixa de poder ser usado. */
export function transcribe(audio?: Float32Array): Promise<string> {
  const id = ++nextId
  if (audio) normalize(audio)
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    getWorker().postMessage({ id, audio }, audio ? [audio.buffer] : [])
  })
}
