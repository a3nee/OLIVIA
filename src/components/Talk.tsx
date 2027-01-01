import { useEffect, useRef, useState, type ReactNode } from 'react'
import { nowSaying, stopSpeaking } from '../speech.ts'
import type { useVoiceMode } from '../voice.ts'
import type { Mood } from '../head.ts'
import { Face } from './Face.tsx'
import { Icon } from './Icon.tsx'

interface Props {
  voice: ReturnType<typeof useVoiceMode>
  /** Há uma resposta a ser feita nesta conversa. */
  busy: boolean
  /** Começa outra conversa; sem isto, a que está aberta ainda não tem nada. */
  onNew?: () => void
  children: ReactNode
}

/** Falar com a Olivia cara a cara: ela de um lado, a conversa do outro. */
export function Talk({ voice, busy, onNew, children }: Props) {
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setSpeaking(Boolean(nowSaying())), 100)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!speaking) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stopSpeaking()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [speaking])

  // Um microfone ligado aqui desliga-se ao sair; o modo de voz que já vinha ligado continua.
  const mine = useRef(false)
  const latest = useRef(voice)
  latest.current = voice
  useEffect(
    () => () => {
      if (mine.current) latest.current.turnOff()
      if (mine.current || !latest.current.enabled) stopSpeaking()
    },
    [],
  )
  const listen = () => {
    if (!voice.enabled) mine.current = true
    voice.listen()
  }
  const turnOff = () => {
    mine.current = false
    voice.turnOff()
  }

  const thinking = busy || voice.state === 'thinking'
  const mood: Mood = speaking ? 'speaking' : thinking ? 'thinking' : voice.state === 'awake' ? 'listening' : 'idle'
  const status = speaking
    ? 'A falar…'
    : voice.percent !== null
      ? `A descarregar o reconhecimento de voz (cerca de 900 MB)… ${voice.percent}%`
      : thinking
        ? 'A pensar…'
        : {
            off: 'Carrega em Falar ou escreve-me.',
            starting: 'A preparar o microfone…',
            listening: 'Diz «Olivia, …» ou carrega em Falar.',
            awake: 'Estou a ouvir.',
            thinking: '',
            speaking: '',
          }[voice.state]

  return (
    <div className="talk">
      <section className="talk-stage" aria-label="Olivia">
        <header className="bar">
          <strong>Falar com a Olivia</strong>
          {onNew && (
            <button className="ghost" onClick={onNew}>
              <Icon name="plus" /> Nova conversa
            </button>
          )}
        </header>
        <div className="talk-face">
          <Face mood={mood} />
        </div>
        <div className="talk-status" role="status">
          <p>{status}</p>
          <small>{voice.heard && `Ouvi: «${voice.heard}»`}</small>
        </div>
        <div className="talk-controls">
          {speaking ? (
            <button className="primary" onClick={stopSpeaking} title="Calar (Esc)">
              <Icon name="stop" /> Calar
            </button>
          ) : (
            <button className="primary" onClick={listen} disabled={thinking || voice.state === 'starting' || voice.state === 'awake'}>
              <Icon name="mic" /> Falar
            </button>
          )}
          {voice.enabled && (
            <>
              <button aria-pressed={voice.continuous} onClick={voice.toggleContinuous} title="Depois de responder, fica a ouvir-te sem teres de dizer «Olivia»">
                {voice.continuous ? 'Conversa contínua' : 'Só com «Olivia»'}
              </button>
              <button onClick={turnOff}>Desligar microfone</button>
            </>
          )}
        </div>
      </section>
      <section className="talk-chat" aria-label="Conversa">
        {children}
      </section>
    </div>
  )
}
