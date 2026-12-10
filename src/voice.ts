import { useEffect, useRef, useState } from 'react'
import { createSegmenter } from './segmenter.ts'
import { hasPortugueseVoice, speak, spokenPart, stopSpeaking } from './speech.ts'
import { onModelProgress, transcribe } from './transcribe.ts'
import { isDismissal, matchWake } from './wake.ts'

/** Depois de responder (ou de ser chamada) não é preciso repetir o nome durante este tempo. */
const FOLLOW_UP = 8000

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
    let timer: ReturnType<typeof setTimeout> | undefined
    let queue = Promise.resolve()
    let release = () => {}

    const wait = () => {
      clearTimeout(timer)
      awakeUntil = 0
      if (alive) setState('listening')
    }
    const wake = () => {
      clearTimeout(timer)
      awakeUntil = Date.now() + FOLLOW_UP
      timer = setTimeout(wait, FOLLOW_UP)
      if (alive) setState('awake')
    }

    const answer = async (command: string) => {
      busy = true
      clearTimeout(timer)
      setState('thinking')
      const reply = await latest.current.ask(command)
      if (!alive) return
      if (reply && hasPortugueseVoice()) {
        setState('speaking')
        await new Promise<void>((done) => speak(spokenPart(reply), done))
      }
      if (!alive) return
      busy = false
      wake()
    }

    const handle = async (audio: Float32Array) => {
      // Conta o momento em que a frase começou, não o fim da transcrição.
      const wasAwake = Date.now() - audio.length / 16 < awakeUntil
      const text = await transcribe(audio)
      if (!alive || busy || !text) return
      setHeard(text)
      const called = matchWake(text)
      const command = called ?? (wasAwake ? text : null)
      if (command === null) return
      if (!command) {
        beep()
        void window.olivia?.show()
        return wake()
      }
      if (isDismissal(command)) return wait()
      void window.olivia?.show()
      await answer(command)
    }

    const segmenter = createSegmenter((audio) => {
      queue = queue.then(() => handle(audio)).catch((e) => latest.current.onError(`Modo de voz: ${e.message}`))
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
