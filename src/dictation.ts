import { useEffect, useRef, useState } from 'react'
import type { Reply } from './dictation.worker.ts'

// Um só para toda a app: o modelo fica carregado entre conversas.
let worker: Worker | undefined
const getWorker = () => (worker ??= new Worker(new URL('./dictation.worker.ts', import.meta.url), { type: 'module' }))

async function toSamples(blob: Blob): Promise<Float32Array> {
  // O Whisper espera 16 kHz; o contexto converte ao descodificar.
  const context = new AudioContext({ sampleRate: 16_000 })
  try {
    return (await context.decodeAudioData(await blob.arrayBuffer())).getChannelData(0)
  } finally {
    void context.close()
  }
}

export type DictationState = 'idle' | 'recording' | 'transcribing'

/** Grava o microfone e devolve o texto dito. */
export function useDictation(onText: (text: string) => void, onError: (message: string) => void) {
  const [state, setState] = useState<DictationState>('idle')
  const [percent, setPercent] = useState<number | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const discard = useRef(false)
  const starting = useRef(false)

  const listen = () => {
    getWorker().onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.type === 'progress') return setPercent(data.percent < 100 ? data.percent : null)
      setPercent(null)
      if (data.type === 'ready') return
      setState('idle')
      if (data.type === 'error') onError(`Não consegui transcrever: ${data.message}`)
      else if (data.text) onText(data.text)
      else onError('Não percebi nada. Tenta outra vez.')
    }
  }

  const start = async () => {
    if (starting.current || state !== 'idle') return
    starting.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      const media = new MediaRecorder(stream)
      media.ondataavailable = (e) => chunks.push(e.data)
      media.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        recorder.current = null
        if (discard.current) return setState('idle')
        setState('transcribing')
        try {
          const audio = await toSamples(new Blob(chunks, { type: media.mimeType }))
          // Em silêncio o Whisper inventa frases: nem vale a pena perguntar.
          if (!audio.some((v) => Math.abs(v) > 0.02)) {
            setState('idle')
            return onError('Não ouvi nada. Confirma o microfone.')
          }
          listen()
          getWorker().postMessage({ audio }, [audio.buffer])
        } catch {
          setState('idle')
          onError('Não consegui ler a gravação.')
        }
      }
      recorder.current = media
      discard.current = false
      media.start()
      setState('recording')
      listen()
      getWorker().postMessage({})
    } catch {
      onError('Não consegui usar o microfone. Confirma que está ligado e autorizado nas definições do Windows.')
    } finally {
      starting.current = false
    }
  }

  const stop = (cancel = false) => {
    discard.current = cancel
    recorder.current?.stop()
  }

  // Ao sair do ecrã o microfone não pode ficar ligado.
  useEffect(() => () => stop(true), [])

  return { state, percent, start, stop }
}
