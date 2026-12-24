import { Fragment, useCallback, useEffect, useState } from 'react'
import type { AppState, Attachment, Briefing } from '../../shared/types.ts'
import { ALL_DAY, clockOf, nextOf, readReminder, timeline, until, weatherLine, type Moment } from '../../shared/daySummary.ts'
import { api } from '../api.ts'
import { sky, SkyIcon } from '../sky.tsx'
import { Agenda } from './Agenda.tsx'
import { Icon, type IconName } from './Icon.tsx'

interface Props {
  state: AppState
  running: string[]
  onChat: (id: string | null) => void
  /** Abre uma conversa nova com este pedido já escrito. */
  onAsk: (text: string) => void
  onSettings: (tab: 'contas' | 'assistente') => void
  /** Envia já um pedido, com ficheiros, numa conversa nova. */
  onSend: (text: string, files: Attachment[]) => void
  onError: (message: string) => void
}

/** Marca um lembrete sem sair do ecrã: a hora pode ir no texto («Ligar ao João às 18:30»). */
function NewReminder({ now, save }: { now: Date; save: (text: string, at: Date) => Promise<void> }) {
  const [text, setText] = useState('')
  const [time, setTime] = useState(() => `${String((new Date().getHours() + 1) % 24).padStart(2, '0')}:00`)
  const [message, setMessage] = useState('')
  const read = readReminder(text, time, now)
  const when = `${read.today ? 'hoje' : 'amanhã'} às ${clockOf(read.at)}`
  return (
    <form
      className="t-new"
      onSubmit={(e) => {
        e.preventDefault()
        if (!read.text) return setMessage('Escreve o que queres lembrar.')
        save(read.text, read.at).then(
          () => (setText(''), setMessage(`Lembrete marcado para ${when}.`)),
          (error) => setMessage(error.message),
        )
      }}
    >
      <div>
        <input value={text} onChange={(e) => (setText(e.target.value), setMessage(''))} placeholder="Lembrar de… (ex.: ligar ao João às 18:30)" aria-label="Novo lembrete" maxLength={300} />
        <input type="time" value={clockOf(read.at)} onChange={(e) => e.target.value && setTime(e.target.value)} aria-label="Hora do lembrete" />
        <button className="primary">Marcar</button>
      </div>
      {(message || read.text) && <p role="status">{message || `Fica marcado para ${when}.`}</p>}
    </form>
  )
}

/** O ecrã Hoje: o que vem a seguir, pedidos prontos, a linha do tempo, o tempo, o e-mail e onde ficaste. */
export function Today({ state, running, onChat, onAsk, onSettings, onSend, onError }: Props) {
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
  // As horas, o «agora» e o que falta andam com o relógio.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])
  // O servidor também precisa dela, para a OLIVIA saber o tempo quando lho pedes.
  useEffect(() => {
    if (place !== state.settings.assistant.place) void api('place', 'PUT', { place }).catch(() => {})
  }, [place])

  const savePlace = (value: string) => {
    localStorage.setItem('place', value)
    setPlace(value)
    setEditingPlace(false)
  }

  const [showPast, setShowPast] = useState(false)
  const [undo, setUndo] = useState<Moment | null>(null)
  const saveReminder = (text: string, at: Date) => api('assistant/reminders', 'POST', { text, at: at.toISOString() }).then(load)
  const finish = (m: Moment) => {
    api(`assistant/reminders/${m.id}`, 'DELETE').then(
      () => {
        setUndo(m)
        load()
      },
      (e) => onError(e.message),
    )
  }

  const h = now.getHours()
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const recent = state.conversations.filter((c) => !running.includes(c.id) && !c.private).slice(0, 3)
  const tasks = state.conversations.filter((c) => running.includes(c.id))
  const clock = clockOf(now)
  const list = data ? timeline(data, clock) : []
  const allDay = list.filter((m) => m.time === ALL_DAY)
  const timed = list.filter((m) => m.time !== ALL_DAY)
  const past = timed.filter((m) => m.past)
  const next = nextOf(list)
  // Muita coisa passada empurrava o resto para baixo: fica atrás de um botão.
  const folded = past.length > 1 && !showPast
  const day = folded ? timed.filter((m) => !m.past) : timed
  // Onde vai o «agora»: antes da primeira coisa que ainda não passou.
  const at = day.findIndex((t) => t.time >= clock)
  const nowAt = at < 0 ? day.length : at
  const nowLine = (
    <li key="agora" className="now">
      <time>{clock}</time>
      <span>Agora</span>
    </li>
  )
  const w = data?.weather
  const look = w && sky(w.code, h >= 20 || h < 7)
  // As barras dos dias, todas na mesma escala.
  const low = Math.min(...(w?.days ?? []).map((d) => d.min))
  const span = Math.max(1, Math.max(...(w?.days ?? []).map((d) => d.max)) - low)
  const left = timed.length - past.length
  const lines = [
    data && (left > 1 ? `Tens ${left} coisas até ao fim do dia.` : left === 1 ? 'Só falta uma coisa hoje.' : past.length ? 'Já não há mais nada marcado para hoje.' : 'Não há nada com hora marcada para hoje.'),
    w && weatherLine(w, h),
  ]
  const asks: [IconName, string, string][] = [
    ...(next?.kind === 'evento' ? [['bulb', `Preparar «${next.text.length > 26 ? `${next.text.slice(0, 25)}…` : next.text}»`, `Ajuda-me a preparar isto que tenho hoje às ${next.time}: ${next.text}${next.note ? ` (${next.note})` : ''}. O que devo levar, saber ou fazer antes?`] as [IconName, string, string]] : []),
    ...(data?.unread ? [['mail', 'Resumir os e-mails por ler', 'Lê os meus e-mails por ler e diz-me, em poucas linhas, quais são importantes e o que tenho de responder.'] as [IconName, string, string]] : []),
    h < 17
      ? ['check', 'Planear o meu dia', 'Vê a minha agenda e os meus lembretes de hoje e propõe-me um plano simples para o resto do dia. Pergunta-me primeiro o que quero mesmo acabar hoje.']
      : ['check', 'Preparar amanhã', 'Vê a minha agenda e os meus lembretes de amanhã e diz-me o que convém deixar pronto hoje.'],
  ]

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
          {data ? <p className="t-summary">{lines.filter(Boolean).join(' ')}</p> : <p className="t-summary muted">A ver o teu dia…</p>}
        </section>

        {!data && <div className="t-wait" />}
        {next && (
          <section className="t-next" aria-label="A seguir">
            <time>{next.time}</time>
            <div>
              <strong>{next.text}</strong>
              {next.note && <small>{next.note}</small>}
            </div>
            <em>{until(next.time, clock)}</em>
          </section>
        )}
        {data && (
          <div className="t-asks">
            {asks.map(([icon, label, text]) => (
              <button key={label} onClick={() => onAsk(text)}>
                <Icon name={icon} /> {label}
              </button>
            ))}
          </div>
        )}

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
            {!data && <div className="t-wait tall" />}
            {data && !data.googleConnected && !data.events && (
              <p className="t-hint">
                <button className="link" onClick={() => onSettings('contas')}>
                  Liga a conta Google
                </button>{' '}
                para veres aqui a agenda.
              </p>
            )}
            {allDay.length > 0 && (
              <div className="t-allday">
                {allDay.map((m, i) => (
                  <span key={i}>{m.text}</span>
                ))}
              </div>
            )}
            {past.length > 1 && (
              <button className="t-past" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
                <Icon name="chevron" /> {past.length} já passaram
              </button>
            )}
            {timed.length ? (
              <ul className="t-timeline">
                {day.map((t, i) => (
                  <Fragment key={i}>
                  {i === nowAt && nowLine}
                  <li className={t.past ? 'past' : ''}>
                    <time>{t.time}</time>
                    <span>
                      {t.text}
                      {t.note && <small>{t.note}</small>}
                    </span>
                    {t.id ? (
                      <button onClick={() => finish(t)} aria-label={`Dar por feito: ${t.text}`}>
                        Feito
                      </button>
                    ) : (
                      (t.kind !== 'evento' || t.tag === 'teste' || t.tag === 'trabalho') && <em className={t.tag}>{t.tag ?? t.kind}</em>
                    )}
                  </li>
                  </Fragment>
                ))}
                {nowAt === day.length && nowLine}
              </ul>
            ) : (
              data && <p className="t-empty">Nada com hora marcada. Escreve em baixo o que não queres esquecer.</p>
            )}
            {undo && (
              <p className="t-undo" role="status">
                «{undo.text}» está feito.
                <button
                  className="link"
                  onClick={() => {
                    // Se a hora entretanto passou, volta para daqui a um minuto.
                    saveReminder(undo.text, new Date(Math.max(undo.at ?? 0, Date.now() + 60_000))).then(() => setUndo(null), (e) => onError(e.message))
                  }}
                >
                  Anular
                </button>
              </p>
            )}
            {data && <NewReminder now={now} save={saveReminder} />}
            {data?.tomorrow && data.tomorrow.length > 0 && (
              <div className="t-tomorrow">
                <h3>Amanhã</h3>
                <ul>
                  {data.tomorrow.map((m, i) => (
                    <li key={i}>
                      <time>{m.time}</time>
                      <span>{m.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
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
                    {w.hours && w.hours.length > 1 && (
                      <ul className="t-hours" aria-label="Próximas horas">
                        {w.hours
                          .filter((_, i) => i % 2 === 0)
                          .slice(0, 6)
                          .map((x, i) => {
                            const hour = Number(x.time.slice(0, 2))
                            return (
                              <li key={x.time}>
                                <span>{i ? `${hour} h` : 'Agora'}</span>
                                <SkyIcon icon={sky(x.code, hour >= 20 || hour < 7).icon} className="t-sky small" />
                                <b>{x.temp}°</b>
                                <small>{x.rain >= 20 && `${x.rain}%`}</small>
                              </li>
                            )
                          })}
                      </ul>
                    )}
                    {w.days && (
                      <ul className="t-days">
                        {w.days.map((d) => (
                          <li key={d.label}>
                            <span>{d.label}</span>
                            <SkyIcon icon={sky(d.code, false).icon} className="t-sky small" />
                            <small>{d.min}°</small>
                            <i>
                              <u style={{ left: `${((d.min - low) / span) * 100}%`, right: `${(1 - (d.max - low) / span) * 100}%` }} />
                            </i>
                            <b>{d.max}°</b>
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
                  E-mail {data.unread > 0 && <><b>{data.unread}</b> por ler</>}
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

        <Agenda onSend={onSend} onAsk={onAsk} onChange={load} onError={onError} />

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
