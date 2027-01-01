import { useEffect, useRef, useState } from 'react'
import { api } from './api.ts'
import { clean } from '../shared/hearing.ts'
import { openMicrophone } from './microphone.ts'
import { createSegmenter } from './segmenter.ts'
import { createSpeaker, nowSaying, speakingLevel, stopSpeaking, type Speaker } from './speech.ts'
import { onModelProgress, transcribe } from './transcribe.ts'
import type { VadReply } from './vad.worker.ts'
import { isDismissal, isInterruption, matchWake, seemsUnfinished } from './wake.ts'

/** Quando só se diz «Olivia», tempo para começar a dizer o pedido. */
const AFTER_NAME = 8000
/** Na conversa contínua, quanto tempo fica à espera da frase seguinte depois de responder. */
const KEEP_TALKING = 20_000

export type VoiceState = 'off' | 'starting' | 'listening' | 'awake' | 'thinking' | 'speaking'

/** O que o reconhecimento costuma inventar quando não percebe nada. */
const INVENTED = /^\W*(legendas?\b.*|obrigad[oa]( por assistir.*)?|ate a proxima.*|tchau|e ai|\.+)\W*$/i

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

/** Uma resposta longa é lida até aqui; o resto fica no ecrã. */
export const MAX_SPOKEN = 600

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Fica à escuta de "Olivia, …", pede a resposta e lê-a em voz alta. */
export function useVoiceMode(
  ask: (text: string, onText: (partial: string) => void) => Promise<string | null>,
  onError: (message: string) => void,
) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem('voice') === 'on')
  const [state, setState] = useState<VoiceState>('off')
  const [heard, setHeard] = useState('')
  const [percent, setPercent] = useState<number | null>(null)
  const [continuous, setContinuous] = useState(() => localStorage.getItem('voice-continuous') !== 'off')
  useEffect(() => localStorage.setItem('voice-continuous', continuous ? 'on' : 'off'), [continuous])
  const latest = useRef({ ask, onError, continuous })
  latest.current = { ask, onError, continuous }

  useEffect(() => onModelProgress(setPercent), [])

  /** Atalho global: ouve o próximo pedido sem ser preciso dizer «Olivia». */
  const listen = useRef({ wanted: false, now: () => {} })
  const listenNow = () => {
    listen.current.wanted = true
    setEnabled(true)
    listen.current.now()
  }
  useEffect(() => window.olivia?.onListen?.(listenNow), [])

  useEffect(() => {
    localStorage.setItem('voice', enabled ? 'on' : 'off')
    if (!enabled) return setState('off')

    let alive = true
    let busy = false
    // O que já disse desta resposta. Desde que começa a falar até acabar o pedido fica à
    // escuta, mesmo depois de calada, para não perder o resto da frase de quem interrompeu.
    let saying: (() => string) | undefined
    let next = ''
    let awakeUntil = 0
    let talkUntil = 0
    let answeredAt = 0
    /** A última vez que se leu em voz alta algo que não foi pedido por voz. */
    let readAt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let queue = Promise.resolve()
    let release = () => {}

    /** Volta ao início: o próximo pedido tem de começar por «Olivia». */
    const reset = () => {
      clearTimeout(timer)
      awakeUntil = 0
      talkUntil = 0
      if (alive) setState('listening')
    }
    /** Acabou de responder: na conversa contínua fica a ouvir, sem ser preciso o nome. */
    const keepTalking = () => {
      reset()
      if (!latest.current.continuous) return
      talkUntil = Date.now() + KEEP_TALKING
      timer = setTimeout(() => alive && setState('listening'), KEEP_TALKING)
      if (alive) setState('awake')
    }
    /** Esta frase é a seguinte de uma conversa em curso? */
    const talking = (startedAt: number) =>
      latest.current.continuous && (busy ? Boolean(saying) : startedAt < talkUntil && startedAt >= answeredAt)
    /** Chamada só pelo nome: aceita uma frase, e só uma. */
    const wake = () => {
      clearTimeout(timer)
      awakeUntil = Date.now() + AFTER_NAME
      // Uma frase começada a tempo conta mesmo que acabe depois.
      timer = setTimeout(() => alive && setState('listening'), AFTER_NAME)
      if (alive) setState('awake')
    }

    /** O microfone apanhou a própria voz dela? */
    const isEcho = (text: string) => Boolean(saying && plain(saying()).includes(plain(text)))

    let ready = false
    listen.current.now = () => {
      if (!ready || !listen.current.wanted) return
      listen.current.wanted = false
      // Enquanto responde, o atalho serve para a calar.
      if (busy) return stopSpeaking()
      beep()
      wake()
    }

    const answer = async (command: string) => {
      busy = true
      clearTimeout(timer)
      setState('thinking')
      let finished = () => {}
      const spoke = new Promise<void>((done) => (finished = done))
      let speaker: Speaker | undefined
      const voice = () =>
        (speaker ??= createSpeaker(
          () => {
            answeredAt = Date.now()
            finished()
          },
          (said) => {
            saying = said
            if (alive) setState('speaking')
          },
          MAX_SPOKEN,
        ))
      const reply = await latest.current.ask(command, (partial) => alive && voice().add(partial))
      if (!alive) return
      if (reply) voice().end(reply)
      else speaker?.end('')
      if (speaker) await spoke
      if (!alive) return
      busy = false
      saying = undefined
      setHeard('')
      if (reply) keepTalking()
      else reset()
      // O que foi pedido ao interromper segue agora.
      const pending = next
      next = ''
      if (pending) run(pending)
    }

    const run = (command: string) =>
      void answer(command).catch((e) => latest.current.onError(`Modo de voz: ${e.message}`))

    const handle = async (heardText: Promise<string>, startedAt: number) => {
      const text = clean(await heardText)
      if (!alive || !text) return
      if (INVENTED.test(text.normalize('NFD').replace(/\p{M}/gu, ''))) return
      const called = matchWake(text)
      // O que se ouviu enquanto ela lia era, o mais certo, a voz dela.
      if (called === null && startedAt < readAt) return
      const chatting = called === null && talking(startedAt)
      // A meio da resposta, sem o nome, só conta o que não parece ser a própria voz dela.
      if (chatting && busy && !isInterruption(text, saying!())) return
      // O que foi dito antes da última resposta só conta se a chamou pelo nome.
      if (called === null && !chatting && (busy || startedAt < answeredAt)) return
      const command = called ?? (chatting || startedAt < awakeUntil ? text : null)
      if (command === null || isEcho(text)) return
      // Enquanto pensa não aceita pedidos; depois de começar a falar, o nome cala-a.
      if (busy && !saying) return
      // Só se mostra o que lhe foi dirigido.
      setHeard(text)
      if (busy) {
        stopSpeaking()
        if (command && !isDismissal(command)) next = command
        return
      }
      // Na app de PC a janela não salta para a frente: aparece a bolha no topo do ecrã.
      if (!command) {
        beep()
        return wake()
      }
      reset()
      if (isDismissal(command)) return
      run(command)
    }

    const segmenter = createSegmenter<Promise<string>>(
      (audio, early) => {
        // O momento em que a frase começou; a transcrição apaga o tamanho do áudio.
        const startedAt = Date.now() - audio.length / 16
        // Se nada se disse desde a pausa, a transcrição já está feita.
        const text = early ?? transcribe(audio)
        queue = queue.then(() => handle(text, startedAt)).catch((e) => latest.current.onError(`Modo de voz: ${e.message}`))
      },
      (audio, verdict) => {
        const text = transcribe(audio)
        text.then(
          (said) => {
            verdict(seemsUnfinished(said))
            // Vai mostrando o que apanhou, só quando é para ela.
            const called = matchWake(said)
            // Chamada a meio da fala: cala-se logo, sem esperar pelo fim da frase.
            if (alive && saying && !isEcho(said) && (called !== null || (latest.current.continuous && isInterruption(said, saying(), 3)))) stopSpeaking()
            if (alive && !busy && (called !== null || Date.now() < Math.max(awakeUntil, talkUntil))) setHeard(said)
          },
          () => verdict(false),
        )
        return text
      },
    )

    const start = async () => {
      setState('starting')
      await transcribe()
      const stream = await openMicrophone()
      const context = new AudioContext({ sampleRate: 16_000 })
      const vad = new Worker(new URL('./vad.worker.ts', import.meta.url), { type: 'module' })
      release = () => {
        vad.terminate()
        stream.getTracks().forEach((t) => t.stop())
        void context.close()
      }
      await new Promise<void>((ready, failed) => {
        vad.onerror = (e) => failed(new Error(e.message))
        vad.onmessage = ({ data }: MessageEvent<VadReply>) => {
          if (data.type === 'ready') ready()
          else if (data.type === 'error') failed(new Error(data.message))
          else if (!busy || saying) segmenter.push(data.frame, data.speech)
        }
      })
      await context.audioWorklet.addModule('/mic.js')
      if (!alive) return release()
      const node = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0 })
      let deaf = false
      // Enquanto pensa não ouve. Enquanto fala ouve, mas só reage ao nome (o eco é cancelado pelo browser).
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (busy && !saying) {
          if (!deaf) vad.postMessage({ reset: true })
          deaf = true
          return segmenter.reset()
        }
        deaf = false
        if (!busy && nowSaying()) readAt = Date.now()
        vad.postMessage({ frame: data }, [data.buffer])
      }
      context.createMediaStreamSource(stream).connect(node)
      setState('listening')
      ready = true
      listen.current.now()
    }
    // Sem uso, o modelo sai da memória: aqui tem de estar pronto para o «Olivia» seguinte.
    const awake = setInterval(() => void transcribe().catch(() => {}), 5 * 60_000)
    // Prepara já a voz, para a primeira resposta não esperar por ela.
    void api('voice/prepare', 'POST').catch(() => {})

    start().catch((e) => {
      if (!alive) return
      latest.current.onError(`Não consegui ligar o modo de voz: ${e.message}`)
      setEnabled(false)
    })

    return () => {
      alive = false
      listen.current.now = () => {}
      clearTimeout(timer)
      clearInterval(awake)
      release()
      stopSpeaking()
      setHeard('')
    }
  }, [enabled])

  useEffect(() => window.olivia?.voiceState(state, heard), [state, heard])

  // Enquanto fala, o volume vai para a bolha, para o logótipo mexer com a voz.
  useEffect(() => {
    if (state !== 'speaking' || !window.olivia?.voiceLevel) return
    let caption = ''
    const timer = setInterval(() => {
      window.olivia!.voiceLevel!(speakingLevel())
      // Legendas: a frase que está a tocar agora.
      const now = nowSaying()
      if (now !== caption) window.olivia?.voiceCaption?.((caption = now))
    }, 50)
    return () => {
      clearInterval(timer)
      window.olivia?.voiceLevel?.(0)
      window.olivia?.voiceCaption?.('')
    }
  }, [state])

  return { enabled, state, heard, percent, listen: listenNow, turnOff: () => setEnabled(false), toggle: () => setEnabled((on) => !on), interrupt: stopSpeaking, continuous, toggleContinuous: () => setContinuous((on) => !on) }
}
