import { useEffect, useRef, useState } from 'react'
import { createLive } from './live.ts'
import { onModelProgress, transcribe } from './transcribe.ts'

export type DictationState = 'idle' | 'recording' | 'transcribing'

type Session = { live: ReturnType<typeof createLive>; release: () => void }

/**
 * Ouve o microfone e vai entregando o texto enquanto a pessoa fala.
 * `onText` recebe de cada vez tudo o que foi dito até agora; ao cancelar, recebe ''.
 */
export function useDictation(onText: (text: string) => void, onError: (message: string) => void) {
  const [state, setState] = useState<DictationState>('idle')
  const [percent, setPercent] = useState<number | null>(null)
  const session = useRef<Session | null>(null)
  const starting = useRef(false)
  const callbacks = useRef({ onText, onError })
  callbacks.current = { onText, onError }

  useEffect(() => onModelProgress(setPercent), [])

  const start = async () => {
    if (starting.current || session.current) return
    starting.current = true
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    const release = () => {
      stream?.getTracks().forEach((t) => t.stop())
      if (context && context.state !== 'closed') void context.close()
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // O Whisper espera 16 kHz; o contexto converte o que vem do microfone.
      context = new AudioContext({ sampleRate: 16_000 })
      await context.audioWorklet.addModule('/mic.js')
      const node = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0 })
      const live = createLive(transcribe, (text) => callbacks.current.onText(text))
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => live.push(data)
      context.createMediaStreamSource(stream).connect(node)
      const current: Session = { live, release }
      session.current = current
      setState('recording')
      live.done
        .then(
          ({ text, heard }) => {
            if (session.current !== current || text) return
            // Em silêncio o Whisper inventa frases: esse som nem lhe chega.
            callbacks.current.onError(heard ? 'Não percebi nada. Tenta outra vez.' : 'Não ouvi nada. Confirma o microfone.')
          },
          (e: Error) => {
            if (session.current === current) callbacks.current.onError(`Não consegui transcrever: ${e.message}`)
          },
        )
        .finally(() => {
          release()
          if (session.current !== current) return
          session.current = null
          setState('idle')
        })
      // Adianta o carregamento; um erro aparece na transcrição.
      transcribe().catch(() => {})
    } catch {
      release()
      onError('Não consegui usar o microfone. Confirma que está ligado e autorizado nas definições do Windows.')
    } finally {
      starting.current = false
    }
  }

  const stop = (cancel = false) => {
    const current = session.current
    if (!current) return
    current.release()
    if (cancel) {
      session.current = null
      current.live.cancel()
      callbacks.current.onText('')
      setState('idle')
    } else {
      setState('transcribing')
      current.live.finish()
    }
  }

  // Ao sair do ecrã o microfone não pode ficar ligado.
  useEffect(() => () => stop(true), [])

  return { state, percent, start, stop }
}
