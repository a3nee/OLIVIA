import { useEffect, useRef, useState } from 'react'
import type { Message, Model, Settings, StreamEvent } from '../../shared/types.ts'
import { stream } from '../api.ts'
import { Dropdown } from './Dropdown.tsx'
import { Icon } from './Icon.tsx'
import { Markdown } from './Markdown.tsx'
import { Working } from './Thinking.tsx'

interface Props {
  conversationId: string
  message: Message
  models: Model[]
  settings: Settings
  onClose: () => void
}

/** O modelo que mais faz sentido para comparar: de outra empresa do que o que respondeu. */
function other(models: Model[], label: string): string {
  const answered = models.find((m) => label.endsWith(m.label))
  const rest = models.filter((m) => m.providerId !== answered?.providerId)
  const pool = rest.length ? rest : models.filter((m) => m.id !== answered?.id)
  return (pool.find((m) => m.providerId === 'antigravity' && /carbon/.test(m.model)) ?? pool.find((m) => /sonnet|terra/i.test(m.model)) ?? pool[0] ?? models[0])?.id ?? ''
}

export function Opinion({ conversationId, message, models, settings, onClose }: Props) {
  const [modelId, setModelId] = useState(() => other(models, message.modelLabel))
  const [text, setText] = useState('')
  const [thinking, setThinking] = useState('')
  const [since, setSince] = useState(Date.now)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [copied, setCopied] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  useEffect(() => {
    const abort = new AbortController()
    setText('')
    setThinking('')
    setSince(Date.now())
    setError('')
    setBusy(true)
    stream(`conversations/${conversationId}/opinion`, { messageId: message.id, modelId }, abort.signal, (event: StreamEvent) => {
      if (event.type === 'delta') setText((t) => t + event.text)
      if (event.type === 'thinking') setThinking((t) => t + event.text)
      if (event.type === 'error') setError(event.message)
    })
      .catch((e) => e.name !== 'AbortError' && setError(e.message))
      .finally(() => !abort.signal.aborted && setBusy(false))
    return () => abort.abort()
  }, [conversationId, message.id, modelId])

  const copy = (which: string, value: string) => {
    void navigator.clipboard.writeText(value)
    setCopied(which)
    setTimeout(() => setCopied(''), 1500)
  }

  return (
    <dialog ref={dialog} className="opinion" onClose={onClose} aria-label="Segunda opinião">
      <header>
        <strong>Segunda opinião</strong>
        <button className="ghost" onClick={onClose} aria-label="Fechar">
          <Icon name="x" />
        </button>
      </header>
      <div className="opinion-columns">
        <section>
          <div className="opinion-head">
            <span>{message.modelLabel || 'Primeira resposta'}</span>
            <button className="ghost" onClick={() => copy('a', message.content)}>
              {copied === 'a' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <div className="opinion-body">
            <Markdown text={message.content} />
          </div>
        </section>
        <section>
          <div className="opinion-head">
            <Dropdown
              align="left"
              title="Modelo da segunda opinião"
              value={modelId}
              options={models.map((m) => ({ value: m.id, label: m.label, group: settings.providers.find((p) => p.id === m.providerId)?.name }))}
              onChange={setModelId}
            />
            {text && !busy && (
              <button className="ghost" onClick={() => copy('b', text)}>
                {copied === 'b' ? 'Copiado' : 'Copiar'}
              </button>
            )}
          </div>
          <div className="opinion-body">
            <Markdown text={text} />
            {error && <p className="error">{error}</p>}
            {busy && (
              <Working since={since} phase={text ? 'write' : 'think'} thinking={text ? '' : thinking} />
            )}
          </div>
        </section>
      </div>
    </dialog>
  )
}
