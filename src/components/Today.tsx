import { Fragment, useCallback, useEffect, useState } from 'react'
import type { AppState, Briefing } from '../../shared/types.ts'
import { summarize } from '../../shared/daySummary.ts'
import { api } from '../api.ts'
import { sky, SkyIcon } from '../sky.tsx'
import { Icon } from './Icon.tsx'

interface Props {
  state: AppState
  running: string[]
  onChat: (id: string | null) => void
  onSettings: (tab: 'contas' | 'assistente') => void
  onError: (message: string) => void
}

/** O ecrã Hoje: uma frase sobre o dia, a linha do tempo, o tempo, o e-mail e onde ficaste. */
export function Today({ state, running, onChat, onSettings, onError }: Props) {
  const [place, setPlace] = useState(() => localStorage.getItem('place') ?? '')
  const [typed, setTyped] = useState('')
  const [editingPlace, setEditingPlace] = useState(false)
  const [data, setData] = useState<Briefing | null>(null)
  const load = useCallback(() => {
    api<Briefing>(`briefing?${new URLSearchParams({ local: place })}`).then(setData, (e) => onError(e.message))
  }, [place])
  useEffect(() => {
    load()
    const timer = setInterval(load, 5 * 60_000)
    return () => clearInterval(timer)
  }, [load])
  // O servidor também precisa dela, para a OLIVIA saber o tempo quando lho pedes.
  useEffect(() => {
    if (place !== state.settings.assistant.place) void api('place', 'PUT', { place }).catch(() => {})
  }, [place])

  const savePlace = (value: string) => {
    localStorage.setItem('place', value)
    setPlace(value)
    setEditingPlace(false)
  }

  const now = new Date()
  const h = now.getHours()
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const recent = state.conversations.filter((c) => !running.includes(c.id) && !c.private).slice(0, 3)
  const tasks = state.conversations.filter((c) => running.includes(c.id))
  const clock = `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  // Agenda, lembretes e rotinas numa só linha do tempo.
  const timeline = data
    ? [
        ...(data.events ?? []).map((e) => ({ time: e.time, text: e.title, note: e.place, kind: 'evento', past: e.past })),
        ...data.reminders.map((r) => ({ time: r.time, text: r.text, note: '', kind: 'lembrete', past: false })),
        ...data.routines.map((r) => ({ time: r.time, text: r.text, note: '', kind: 'rotina', past: r.time < clock })),
      ].sort((a, b) => (a.time === 'Dia inteiro' ? -1 : b.time === 'Dia inteiro' ? 1 : a.time.localeCompare(b.time)))
    : []
  // Onde vai o «agora»: antes da primeira coisa que ainda não passou.
  const at = timeline.findIndex((t) => t.time !== 'Dia inteiro' && t.time >= clock)
  const nowAt = at < 0 ? timeline.length : at
  const nowLine = (
    <li key="agora" className="now">
      <time>{clock}</time>
      <span>Agora</span>
    </li>
  )
  const w = data?.weather
  const look = w && sky(w.code, h >= 20 || h < 7)
  const summary = data ? summarize(data, h) : ''

  return (
    <>
      <header className="bar">
        <strong>Hoje</strong>
      </header>
      <div className="panel wide today2">
        <section className="t-hero">
          <div>
            <h2>{greeting}.</h2>
            <p className="t-date">{now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          </div>
          {data ? <p className="t-summary">{summary || 'Não há nada marcado para hoje.'}</p> : <p className="t-summary muted">A ver o teu dia…</p>}
        </section>

        {tasks.length > 0 && (
          <div className="t-tasks">
            {tasks.map((c) => (
              <button key={c.id} onClick={() => onChat(c.id)}>
                <i className="spin" /> {c.title}
              </button>
            ))}
          </div>
        )}

        <div className="t-columns">
          <section className="t-block">
            <h3>O teu dia</h3>
            {!data?.googleConnected && (
              <p className="t-hint">
                <button className="link" onClick={() => onSettings('contas')}>
                  Liga a conta Google
                </button>{' '}
                para veres aqui a agenda.
              </p>
            )}
            {timeline.length ? (
              <ul className="t-timeline">
                {timeline.map((t, i) => (
                  <Fragment key={i}>
                  {i === nowAt && nowLine}
                  <li className={t.past ? 'past' : ''}>
                    <time>{t.time}</time>
                    <span>
                      {t.text}
                      {t.note && <small>{t.note}</small>}
                    </span>
                    {t.kind !== 'evento' && <em>{t.kind}</em>}
                  </li>
                  </Fragment>
                ))}
                {nowAt === timeline.length && nowLine}
              </ul>
            ) : (
              data && <p className="t-empty">Nada marcado. Dia livre.</p>
            )}
            <button className="t-add" onClick={() => onSettings('assistente')}>
              <Icon name="plus" /> Marcar lembrete
            </button>
          </section>

          <div className="t-side">
            <section className="t-block t-weather">
              {place && !editingPlace ? (
                w && look ? (
                  <>
                    <div className="t-now">
                      <SkyIcon icon={look.icon} className="t-sky" />
                      <strong>{w.now}°</strong>
                      <div>
                        <span>{look.label}</span>
                        <button className="link" onClick={() => (setTyped(place), setEditingPlace(true))} title="Mudar localidade">
                          {w.place}
                        </button>
                      </div>
                    </div>
                    {w.days && (
                      <ul className="t-days">
                        {w.days.map((d) => (
                          <li key={d.label}>
                            <span>{d.label}</span>
                            <SkyIcon icon={sky(d.code, false).icon} className="t-sky small" />
                            <b>{d.max}°</b>
                            <small>{d.min}°</small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="t-empty">{data ? 'Sem previsão de momento.' : 'A ver o tempo…'}</p>
                )
              ) : (
                <form
                  className="t-place"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (typed.trim()) savePlace(typed.trim())
                  }}
                >
                  <h3>Tempo</h3>
                  <div className="row">
                    <input placeholder="Onde moras? (ex.: Porto)" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Localidade" autoFocus={editingPlace} />
                    <button>Guardar</button>
                  </div>
                </form>
              )}
            </section>

            {data?.googleConnected && data.unread !== null && (
              <section className="t-block t-mail">
                <h3>
                  E-mail <b>{data.unread}</b> por ler
                </h3>
                {data.mail?.length ? (
                  <ul>
                    {data.mail.map((m, i) => (
                      <li key={i}>
                        <b>{m.from}</b>
                        <span>{m.subject}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-empty">Caixa de entrada em dia.</p>
                )}
              </section>
            )}
          </div>
        </div>

        {recent.length > 0 && (
          <section className="t-continue">
            <h3>Continuar</h3>
            <div>
              {recent.map((c) => (
                <button key={c.id} onClick={() => onChat(c.id)} title={c.title}>
                  <span>{c.title}</span>
                  <small>{new Date(c.updatedAt).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}</small>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
