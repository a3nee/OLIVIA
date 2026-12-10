import { useEffect, useRef, useState } from 'react'
import { createSegmenter } from './segmenter.ts'
import { speak, spokenPart, stopSpeaking } from './speech.ts'
import { onModelProgress, transcribe } from './transcribe.ts'
import { isDismissal, matchWake } from './wake.ts'

/** Quando só se diz «Olivia», tempo para começar a dizer o pedido. */
const AFTER_NAME = 8000

export type VoiceState = 'off' | 'starting' | 'listening' | 'awake' | 'thinking' | 'speaking'

function beep() {
  const context = new AudioContext()
  const tone = context.createOscillator()
  const volume = context.createGain()
  tone.frequency.value = 880
  volume.gain.value = 0.08
  tone.connect(volume).connect(context.destination)
  tone.onended = () => void context.close()
  tone.start()
  tone.stop(context.currentTime + 0.15)
}

/** Fica à escuta de "Olivia, …", pede a resposta e lê-a em voz alta. */
export function useVoiceMode(ask: (text: string) => Promise<string | null>, onError: (message: string) => void) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem('voice') === 'on')
  const [state, setState] = useState<VoiceState>('off')
  const [heard, setHeard] = useState('')
  const [percent, setPercent] = useState<number | null>(null)
  const latest = useRef({ ask, onError })
  latest.current = { ask, onError }

  useEffect(() => onModelProgress(setPercent), [])

  useEffect(() => {
    localStorage.setItem('voice', enabled ? 'on' : 'off')
    if (!enabled) return setState('off')

    let alive = true
    let busy = false
    let awakeUntil = 0
    let answeredAt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let queue = Promise.resolve()
    let release = () => {}

    /** Volta ao início: o próximo pedido tem de começar por «Olivia». */
    const reset = () => {
      clearTimeout(timer)
      awakeUntil = 0
      if (alive) setState('listening')
    }
    /** Chamada só pelo nome: aceita uma frase, e só uma. */
    const wake = () => {
      clearTimeout(timer)
      awakeUntil = Date.now() + AFTER_NAME
      // Uma frase começada a tempo conta mesmo que acabe depois.
      timer = setTimeout(() => alive && setState('listening'), AFTER_NAME)
      if (alive) setState('awake')
    }

    const answer = async (command: string) => {
      busy = true
      clearTimeout(timer)
      setState('thinking')
      const reply = await latest.current.ask(command)
      if (!alive) return
      if (reply) {
        setState('speaking')
        await new Promise<void>((done) => speak(spokenPart(reply), done))
      }
      if (!alive) return
      busy = false
      answeredAt = Date.now()
      setHeard('')
      reset()
    }

    const handle = async (audio: Float32Array, startedAt: number) => {
      const text = await transcribe(audio)
      // O que foi dito antes da última resposta já não conta.
      if (!alive || busy || !text || startedAt < answeredAt) return
      const called = matchWake(text)
      const command = called ?? (startedAt < awakeUntil ? text : null)
      if (command === null) return
      // Só se mostra o que lhe foi dirigido.
      setHeard(text)
      if (!command) {
        beep()
        void window.olivia?.show()
        return wake()
      }
      reset()
      if (isDismissal(command)) return
      void window.olivia?.show()
      await answer(command)
    }

    const segmenter = createSegmenter((audio) => {
      // O momento em que a frase começou; a transcrição apaga o tamanho do áudio.
      const startedAt = Date.now() - audio.length / 16
      queue = queue.then(() => handle(audio, startedAt)).catch((e) => latest.current.onError(`Modo de voz: ${e.message}`))
    })

    const start = async () => {
      setState('starting')
      await transcribe()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const context = new AudioContext({ sampleRate: 16_000 })
      release = () => {
        stream.getTracks().forEach((t) => t.stop())
        void context.close()
      }
      await context.audioWorklet.addModule('/mic.js')
      if (!alive) return release()
      const node = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0 })
      // Enquanto responde não ouve, para não responder a si própria.
      node.port.onmessage = ({ data }) => (busy ? segmenter.reset() : segmenter.push(data))
      context.createMediaStreamSource(stream).connect(node)
      setState('listening')
    }
    start().catch((e) => {
      if (!alive) return
      latest.current.onError(`Não consegui ligar o modo de voz: ${e.message}`)
      setEnabled(false)
    })

    return () => {
      alive = false
      clearTimeout(timer)
      release()
      stopSpeaking()
      setHeard('')
    }
  }, [enabled])

  return { enabled, state, heard, percent, toggle: () => setEnabled((on) => !on), interrupt: stopSpeaking }
}
