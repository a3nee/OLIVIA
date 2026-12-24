import { useEffect } from 'react'
import type { useVoiceMode, VoiceState } from '../voice.ts'

const LABELS: Record<VoiceState, string> = {
  off: '',
  starting: 'A preparar…',
  listening: 'Diz «Olivia, …»',
  awake: 'Sim? Estou a ouvir.',
  thinking: 'A pensar…',
  speaking: 'A falar… (interrompe quando quiseres, ou carrega em Esc)',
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
          {voice.percent === null ? LABELS[state] : `A descarregar o reconhecimento de voz (cerca de 900 MB)… ${voice.percent}%`}
        </span>
        {state === 'speaking' && <button onClick={interrupt}>Calar</button>}
        <button aria-pressed={voice.continuous} onClick={voice.toggleContinuous} title="Depois de responder, fica a ouvir-te sem teres de dizer «Olivia»">
          {voice.continuous ? 'Conversa contínua' : 'Só com «Olivia»'}
        </button>
        <button onClick={voice.toggle}>Desligar</button>
      </div>
      {voice.heard && <small>Ouvi: «{voice.heard}»</small>}
    </div>
  )
}
