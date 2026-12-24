import { useState } from 'react'
import type { Settings, VoiceId } from '../../shared/types.ts'
import { api } from '../api.ts'
import { speak } from '../speech.ts'
import { MicrophoneTest } from './MicrophoneTest.tsx'

const VOICES: { id: VoiceId; name: string; about: string; size?: number; azure?: boolean }[] = [
  { id: 'f07', name: 'F07', about: 'Sotaque de Lisboa, um pouco rouca. Gerada no teu computador, sem internet.', size: 41 },
  { id: 'dii', name: 'Dii', about: 'Gerada no teu computador, sem internet. Só para uso não comercial.', size: 63 },
  { id: 'raquel', name: 'Raquel', about: 'Voz natural. O texto lido é enviado à Microsoft.', azure: true },
  { id: 'fernanda', name: 'Fernanda', about: 'Outra voz natural. O texto lido é enviado à Microsoft.', azure: true },
]
/** A que fala mesmo: as do Azure, sem chave, dão lugar à Dii. */
const voiceOf = ({ voice, hasAzureKey }: Settings): VoiceId => {
  const wanted = voice ?? (hasAzureKey ? 'raquel' : 'dii')
  return VOICES.find((v) => v.id === wanted)?.azure && !hasAzureKey ? 'dii' : wanted
}
const SPEEDS = [[0.85, 'Calma'], [1, 'Normal'], [1.15, 'Rápida'], [1.3, 'Muito rápida']] as const

interface Props {
  settings: Settings
  save: (next: Settings) => Promise<void>
  onChange: (settings: Settings) => void
  onError: (message: string) => void
}

export function VoiceCard({ settings, save, onChange, onError }: Props) {
  const [key, setKey] = useState('')
  const [status, setStatus] = useState('')

  const saveKey = async (value: string) => {
    setStatus('')
    try {
      onChange(await api<Settings>('voice/key', 'PUT', { key: value }))
      setKey('')
    } catch (e) {
      onError((e as Error).message)
    }
  }

  const current = voiceOf(settings)
  const speed = settings.voiceSpeed ?? 1

  /** Escolhe a voz e di-la logo, para se ouvir a diferença. */
  const listen = async (next: Partial<Settings>) => {
    const chosen = { ...settings, ...next }
    const { size } = VOICES.find((v) => v.id === voiceOf(chosen))!
    setStatus(size ? `A preparar a voz (a primeira vez descarrega ${size} MB)…` : 'A preparar a voz…')
    try {
      await save(chosen)
      await api('voice/test', 'POST')
      setStatus('')
      speak('Olá, eu sou a Olivia. Amanhã tens teste de Matemática às nove e meia, queres rever a matéria?', () => {})
    } catch (e) {
      setStatus((e as Error).message)
    }
  }

  return (
    <>
    <h3>Quem fala</h3>
    <section className="card">
      <div className="voices" role="group" aria-label="Voz da OLIVIA">
        {VOICES.map((v) => (
          <button key={v.id} aria-pressed={current === v.id} disabled={v.azure && !settings.hasAzureKey} onClick={() => void listen({ voice: v.id })}>
            <strong>{v.name}</strong>
            <small>{v.azure && !settings.hasAzureKey ? 'Precisa da chave do Azure, em baixo.' : v.about}</small>
          </button>
        ))}
      </div>
      <div className="setting voice-speed">
        <span>
          Velocidade
          <small>Experimenta: ela diz uma frase de cada vez que mudas.</small>
        </span>
        <span className="row" role="group" aria-label="Velocidade da voz">
          {SPEEDS.map(([value, label]) => (
            <button key={value} aria-pressed={speed === value} onClick={() => void listen({ voiceSpeed: value })}>
              {label}
            </button>
          ))}
        </span>
      </div>
      {status && <small className="hint" role="status">{status}</small>}
    </section>

    <h3>Microfone</h3>
    <MicrophoneTest settings={settings} save={save} />

    <h3>Vozes Raquel e Fernanda, pelo Azure (opcional)</h3>
    <section className="card">
      <small className="hint">
        Cria um recurso «Speech» gratuito (F0) no portal do Azure e cola aqui a chave e a região. O texto lido passa a ser
        enviado à Microsoft.
      </small>
      <label>
        Chave
      <div className="row">
        <input
          type="password"
          autoComplete="off"
          placeholder={settings.hasAzureKey ? 'Chave guardada (escreve para substituir)' : 'Chave do Azure Speech'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <button onClick={() => saveKey(key)} disabled={!key && !settings.hasAzureKey}>
          {key || !settings.hasAzureKey ? 'Guardar chave' : 'Remover chave'}
        </button>
      </div>
      </label>
      <label>
        Região
        <input
          defaultValue={settings.azureRegion ?? 'westeurope'}
          onBlur={(e) => save({ ...settings, azureRegion: e.target.value.trim().toLowerCase() })}
          title="Região do recurso no Azure"
          placeholder="Ex.: westeurope"
        />
      </label>
    </section>

    <h3>Vocabulário</h3>
    <section className="card">
      <small className="hint">
        Nomes e termos que o ditado e a voz costumam errar. Uma linha cada: escreve só a palavra certa (ex.: Prospetor) e a OLIVIA
        corrige o que soar parecido, ou usa «ouvido = certo» (ex.: prospeitor = Prospetor).
      </small>
      <textarea
        rows={5}
        aria-label="Vocabulário"
        placeholder={'Prospetor\nSafe Guard\nolivia = OLIVIA'}
        key={settings.vocabulary}
        defaultValue={settings.vocabulary ?? ''}
        onBlur={(e) => save({ ...settings, vocabulary: e.target.value })}
      />
    </section>
    </>
  )
}
