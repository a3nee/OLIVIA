import { useEffect } from 'react'
import { hasPortugueseVoice } from '../speech.ts'
import type { useVoiceMode, VoiceState } from '../voice.ts'

const LABELS: Record<VoiceState, string> = {
  off: '',
  starting: 'A preparar…',
  listening: 'Diz «Olivia, …»',
  awake: 'Sim? Estou a ouvir.',
  thinking: 'A pensar…',
  speaking: 'A falar… (Esc para calar)',
}

/** Mostra que o microfone está ligado e o que a OLIVIA percebeu. */
export function VoiceBar({ voice }: { voice: ReturnType<typeof useVoiceMode> }) {
  const { state, interrupt } = voice
  useEffect(() => {
    if (state !== 'speaking') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && interrupt()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state, interrupt])

  if (state === 'off') return null
  return (
    <div className={`voicebar ${state}`} role="status">
      <div>
        <span className="dot" />
        <span>
          {voice.percent === null ? LABELS[state] : `A descarregar o modelo de voz (cerca de 600 MB)… ${voice.percent}%`}
        </span>
        {state === 'speaking' && <button onClick={interrupt}>Calar</button>}
        <button onClick={voice.toggle}>Desligar</button>
      </div>
      {voice.heard && <small>Ouvi: «{voice.heard}»</small>}
      {!hasPortugueseVoice() && (
        <small>
          O Windows não tem voz em português, por isso respondo só por escrito. Adiciona-a em Definições do Windows → Hora e
          idioma → Voz → Adicionar vozes.
        </small>
      )}
    </div>
  )
}
