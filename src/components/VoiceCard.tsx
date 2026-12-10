import { useState } from 'react'
import type { Settings } from '../../shared/types.ts'
import { api } from '../api.ts'
import { speak } from '../speech.ts'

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

  const test = async () => {
    setStatus(settings.hasAzureKey ? 'A testar…' : 'A preparar a voz (a primeira vez descarrega 63 MB)…')
    try {
      await api('voice/test', 'POST')
      setStatus(`A voz ${settings.hasAzureKey ? 'Raquel' : 'Dii'} está a funcionar.`)
      speak('Olá, eu sou a Olivia. É assim que vou falar contigo.', () => {})
    } catch (e) {
      setStatus((e as Error).message)
    }
  }

  return (
    <section className="card">
      <small className="hint">
        A OLIVIA fala com a voz Dii (português de Portugal), gerada no teu computador e só para uso não comercial. Se
        preferires a Raquel, cria um recurso «Speech» gratuito (F0) no portal do Azure e cola aqui a chave e a região; o texto
        lido passa a ser enviado à Microsoft.
      </small>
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
      <div className="row">
        <input
          defaultValue={settings.azureRegion ?? 'westeurope'}
          onBlur={(e) => save({ ...settings, azureRegion: e.target.value.trim().toLowerCase() })}
          title="Região do recurso no Azure"
          placeholder="Região (ex.: westeurope)"
        />
        <button onClick={test}>Ouvir a voz</button>
      </div>
      {status && <small className="hint">{status}</small>}
    </section>
  )
}
