import { useCallback, useEffect, useState } from 'react'
import type { AppState, Today as Data } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Icon, type IconName } from './Icon.tsx'

interface Props {
  state: AppState
  running: string[]
  onChat: (id: string | null) => void
  onSettings: (tab: 'contas' | 'assistente') => void
  onError: (message: string) => void
}

const hour = (at: number) => new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })

function Section({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <section className="card today-card">
      <h3>
        <Icon name={icon} /> {title}
      </h3>
      {children}
    </section>
  )
}

export function Today({ state, running, onChat, onSettings, onError }: Props) {
  const [place, setPlace] = useState(() => localStorage.getItem('place') ?? '')
  // O servidor também precisa dela, para a OLIVIA saber o tempo quando lho pedes.
  useEffect(() => {
    if (place !== state.settings.assistant.place) void api('place', 'PUT', { place }).catch(() => {})
  }, [place])
  const [typed, setTyped] = useState('')
  const [data, setData] = useState<Data | null>(null)
  const load = useCallback(() => {
    api<Data>(`today?${new URLSearchParams({ local: place })}`).then(setData, (e) => onError(e.message))
  }, [place])
  useEffect(() => {
    load()
    const timer = setInterval(load, 5 * 60_000)
    return () => clearInterval(timer)
  }, [load])

  const now = new Date()
  const h = now.getHours()
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const recent = state.conversations.filter((c) => !running.includes(c.id)).slice(0, 5)
  const tasks = state.conversations.filter((c) => running.includes(c.id))
  const part = (p: Data['events'], empty: string) =>
    p.error ? <p className="hint">{p.error}</p> : <p className="today-text">{p.data?.trim() || empty}</p>
  const connect = (
    <>
      <p className="hint">Liga a tua conta Google para veres isto aqui.</p>
      <div>
        <button onClick={() => onSettings('contas')}>Ligar conta</button>
      </div>
    </>
  )

  return (
    <>
      <header className="bar">
        <strong>Hoje</strong>
      </header>
      <div className="panel wide today">
        <div className="today-head">
          <h2>{greeting}.</h2>
          <p>{now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {tasks.length > 0 && (
          <Section icon="clock" title="A trabalhar em segundo plano">
            <ul className="today-list">
              {tasks.map((c) => (
                <li key={c.id}>
                  <button onClick={() => onChat(c.id)}>
                    <i className="spin" /> {c.title}
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {!data ? (
          <p className="hint">A ver o teu dia…</p>
        ) : (
          <div className="today-grid">
            <Section icon="check" title="Agenda">
              {data.googleConnected ? part(data.events, 'Não tens nada na agenda hoje.') : connect}
            </Section>
            <Section icon="file" title="E-mails por ler">
              {data.googleConnected ? part(data.mail, 'Nada por ler nos últimos três dias.') : connect}
            </Section>
            <Section icon="sun" title="Tempo">
              {place ? (
                <>
                  {part(data.weather, 'Sem previsão.')}
                  <div>
                    <button className="link" onClick={() => (localStorage.removeItem('place'), setPlace(''))}>
                      Mudar localidade
                    </button>
                  </div>
                </>
              ) : (
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const value = typed.trim()
                    if (!value) return
                    localStorage.setItem('place', value)
                    setPlace(value)
                  }}
                >
                  <input placeholder="Onde moras? (ex.: Porto)" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Localidade" />
                  <button>Guardar</button>
                </form>
              )}
            </Section>
            <Section icon="clock" title="Lembretes e rotinas">
              {data.reminders.length + data.routines.length ? (
                <ul className="today-list plain">
                  {data.reminders.map((r) => (
                    <li key={r.id}>
                      <time>{hour(r.at)}</time> {r.text}
                    </li>
                  ))}
                  {data.routines.map((r) => (
                    <li key={r.id}>
                      <time>{r.time}</time> {r.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="today-text">Nada marcado para hoje.</p>
                  <div>
                    <button onClick={() => onSettings('assistente')}>Marcar</button>
                  </div>
                </>
              )}
            </Section>
            <Section icon="retry" title="Onde ficaste">
              {recent.length ? (
                <ul className="today-list">
                  {recent.map((c) => (
                    <li key={c.id}>
                      <button onClick={() => onChat(c.id)}>{c.title}</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="today-text">Ainda não há conversas.</p>
              )}
            </Section>
          </div>
        )}
      </div>
    </>
  )
}
