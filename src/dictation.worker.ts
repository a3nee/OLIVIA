/** Transcreve fala com o Whisper, neste PC: o áudio nunca sai do computador. */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

/** Na placa gráfica usa-se o modelo grande, bem mais certeiro; no processador, o pequeno. */
const MODEL = 'onnx-community/whisper-large-v3-turbo'
const SMALL = 'onnx-community/whisper-small'

// O motor vem dentro da app; sem isto seria carregado de um CDN.
env.backends.onnx.wasm!.wasmPaths = { mjs, wasm }

export type Reply =
  | { type: 'progress'; percent: number }
  | { type: 'ready'; id: number }
  | { type: 'text'; id: number; text: string }
  | { type: 'error'; id: number; message: string }

const reply = (message: Reply) => postMessage(message)
const files = new Map<string, [number, number]>()
let loading: Promise<AutomaticSpeechRecognitionPipeline> | undefined

async function create() {
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== 'progress' || !p.file || !p.total) return
    files.set(p.file, [p.loaded ?? 0, p.total])
    // Só os pesos contam: os ficheiros pequenos fariam a percentagem saltar.
    const weights = [...files].filter(([name]) => name.includes('.onnx')).map(([, size]) => size)
    const total = weights.reduce((sum, [, t]) => sum + t, 0)
    if (total) reply({ type: 'progress', percent: Math.floor((100 * weights.reduce((sum, [l]) => sum + l, 0)) / total) })
  }
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  if (await gpu?.requestAdapter().catch(() => null)) {
    try {
      const loaded = await pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu',
        dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' },
        progress_callback,
      })
      void forgetOldModel()
      return loaded
    } catch (e) {
      console.warn('Sem placa gráfica para a transcrição, uso o processador.', e)
      files.clear()
    }
  }
  return pipeline('automatic-speech-recognition', SMALL, { device: 'wasm', dtype: 'q8', progress_callback })
}

/** O modelo que se usava antes ocupa centenas de MB no disco. */
async function forgetOldModel() {
  const cache = await caches.open('transformers-cache')
  for (const request of await cache.keys()) if (request.url.includes('/whisper-small/')) await cache.delete(request)
}

/** Sem áudio só carrega o modelo, para adiantar enquanto a pessoa fala. */
onmessage = async ({ data }: MessageEvent<{ id: number; audio?: Float32Array }>) => {
  try {
    loading ??= create()
    const transcribe = await loading.catch((e) => {
      loading = undefined
      throw e
    })
    if (!data.audio) return reply({ type: 'ready', id: data.id })
    const result = await transcribe(data.audio, {
      language: 'portuguese',
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    })
    reply({ type: 'text', id: data.id, text: [result].flat().map((r) => r.text).join(' ').trim() })
  } catch (e) {
    reply({ type: 'error', id: data.id, message: e instanceof Error ? e.message : String(e) })
  }
}
