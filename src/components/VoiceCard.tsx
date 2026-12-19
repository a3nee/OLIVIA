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
    <>
    <h3>Voz atual</h3>
    <section className="card">
      <div className="setting">
        <span>
          {settings.hasAzureKey ? 'Raquel' : 'Dii'}
          <small>
            {settings.hasAzureKey
              ? 'Português de Portugal, pelo Azure. O texto lido é enviado à Microsoft.'
              : 'Português de Portugal, gerada no teu computador. Só para uso não comercial.'}
          </small>
        </span>
        <button onClick={test}>Ouvir</button>
      </div>
      {status && <small className="hint" role="status">{status}</small>}
    </section>

    <h3>Voz Raquel, pelo Azure (opcional)</h3>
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
        defaultValue={settings.vocabulary ?? ''}
        onBlur={(e) => save({ ...settings, vocabulary: e.target.value })}
      />
    </section>
    </>
  )
}
