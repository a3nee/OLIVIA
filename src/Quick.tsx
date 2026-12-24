/** A janela rápida: perguntar de qualquer lado, ou trabalhar o texto selecionado noutro programa. */
import { useEffect, useRef, useState } from 'react'
import { AUTO, type Conversation } from '../shared/types.ts'
import { api, stream } from './api.ts'
import { Icon } from './components/Icon.tsx'
import { Markdown } from './components/Markdown.tsx'
import { Working } from './components/Thinking.tsx'

const ACTIONS = [
  ['Corrigir', 'Corrige a ortografia, a gramática e a pontuação, sem mudar o sentido nem o tom.'],
  ['Melhorar', 'Reescreve de forma mais clara e natural, sem mudar o sentido nem acrescentar informação.'],
  ['Traduzir', 'Traduz para inglês. Se já estiver em inglês, traduz para português de Portugal.'],
  ['Resumir', 'Resume no essencial, em poucas frases.'],
  ['Responder', 'Isto é uma mensagem que recebi. Escreve a minha resposta, curta e natural, na mesma língua.'],
] as const

export function Quick() {
  const [selected, setSelected] = useState('')
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [since, setSince] = useState(0)
  const [conversation, setConversation] = useState('')
  const [permission, setPermission] = useState<{ id: string; detail: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController>(undefined)

  useEffect(() => {
    document.documentElement.classList.add('quick')
    return window.olivia?.quick.onShow((payload) => {
      abort.current?.abort()
      setSelected(payload.text ?? '')
      setError(payload.error ?? '')
      setText('')
      setAnswer('')
      setBusy(false)
      setConversation('')
      setPermission(null)
      setTimeout(() => input.current?.focus(), 30)
    })
  }, [])

  const close = () => {
    abort.current?.abort()
    window.olivia?.quick.hide()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const run = async (request: string) => {
    if (!request.trim() || busy) return
    const controller = (abort.current = new AbortController())
    setBusy(true)
    setSince(Date.now())
    setError('')
    setAnswer('')
    setText('')
    try {
      let path = 'transform'
      let body: object = { text: selected, instruction: request }
      if (!selected) {
        let id = conversation
        if (!id) {
          id = (await api<Conversation>('conversations', 'POST', { modelId: localStorage.getItem('model') ?? AUTO, web: true })).id
          setConversation(id)
        }
        path = `conversations/${id}/send`
        body = { content: request }
      }
      await stream(path, body, controller.signal, (event) => {
        if (event.type === 'delta') setAnswer((a) => a + event.text)
        if (event.type === 'error') setError(event.message)
        if (event.type === 'permission') setPermission({ id: event.id, detail: event.detail })
        if (event.type === 'done') {
          setAnswer(event.message.content)
          setError(event.message.error)
        }
      })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    }
    if (abort.current === controller) setBusy(false)
  }

  const decide = (allow: boolean) => {
    if (!permission) return
    void api(`permissions/${permission.id}`, 'POST', { allow }).catch((e) => setError(e.message))
    setPermission(null)
  }

  return (
    <div className="quick-card">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(text)
        }}
      >
        <img className="mark" src="/logo-small.png" alt="" />
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={selected ? 'O que faço com este texto?' : conversation ? 'Continua…' : 'Pergunta à OLIVIA…'}
          aria-label="Pedido"
          autoFocus
        />
        <button type="button" className="ghost" onClick={close} aria-label="Fechar" title="Fechar (Esc)">
          <Icon name="x" />
        </button>
      </form>
      {selected && !answer && !busy && (
        <>
          <blockquote>{selected.length > 400 ? `${selected.slice(0, 400)}…` : selected}</blockquote>
          <div className="quick-actions">
            {ACTIONS.map(([label, instruction]) => (
              <button key={label} onClick={() => void run(instruction)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      {(answer || busy || error || permission) && (
        <div className="quick-answer">
          {selected ? <p className="quick-plain">{answer}</p> : <div className="answer"><Markdown text={answer} /></div>}
          {permission && (
            <div className="quick-permission">
              <strong>Permites?</strong>
              <pre>{permission.detail}</pre>
              <div className="quick-actions">
                <button className="primary" onClick={() => decide(true)}>Permitir</button>
                <button onClick={() => decide(false)}>Recusar</button>
              </div>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          {busy && !permission && (
            <Working since={since} phase={answer ? 'write' : 'think'} />
          )}
        </div>
      )}
      {answer && !busy && (
        <div className="quick-actions">
          {selected && (
            <button className="primary" onClick={() => void window.olivia?.quick.replace(answer)}>
              Substituir
            </button>
          )}
          <button
            onClick={() => {
              void navigator.clipboard.writeText(answer)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          {conversation && <button onClick={() => window.olivia?.quick.open(conversation)}>Abrir na OLIVIA</button>}
        </div>
      )}
    </div>
  )
}
