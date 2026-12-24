/** O resumo do dia que aparece na ilha do topo quando o PC arranca ou quando se pede. */
import { useCallback, useEffect, useState } from 'react'
import type { Briefing as Data } from '../shared/types.ts'
import { api } from './api.ts'
import { summarize } from '../shared/daySummary.ts'
import { sky, SkyIcon } from './sky.tsx'

/** O resumo do dia dentro da ilha da OLIVIA: tempo, agenda, o que há para fazer e e-mails. */
export function BriefingContent({ onOpenToday }: { onOpenToday: () => void }) {
  const [data, setData] = useState<Data | null>(null)
  const place = localStorage.getItem('place') ?? ''

  const load = useCallback(() => api<Data>(`briefing?${new URLSearchParams({ local: place })}`).then(setData, () => {}), [place])

  useEffect(() => {
    void load()
    // Ao arrancar o Windows a rede pode ainda não estar pronta.
    const retries = [6_000, 20_000].map((ms) => setTimeout(load, ms))
    return () => retries.forEach(clearTimeout)
  }, [load])

  const now = new Date()
  const h = now.getHours()
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const w = data?.weather
  const look = w && sky(w.code, h >= 20 || h < 7)
  const todo = data ? [...data.reminders, ...data.routines].sort((a, b) => a.time.localeCompare(b.time)) : []
  const nothingLinked = data && !data.events && data.unread === null

  return (
    <div className="brief">
      <header className="brief-head">
        <div className="brief-title">
          <h1>{greeting}.</h1>
          <p>{now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {w && look ? (
          <div className="brief-weather" title={w.place}>
            <SkyIcon icon={look.icon} />
            <strong>{w.now}°</strong>
            <div>
              <span>{look.label}</span>
              <small>
                {w.min}° / {w.max}° · chuva {w.rain}% · {w.place}
              </small>
            </div>
          </div>
        ) : (
          !place && <small className="brief-hint">Escolhe a tua localidade no ecrã Hoje para veres o tempo.</small>
        )}
      </header>

      {!data ? (
        <p className="brief-summary muted">A preparar o teu dia…</p>
      ) : (
        <>
          <p className="brief-summary">{summarize(data, h) || 'Não há nada marcado para hoje.'}</p>
          <div className="brief-grid">
            {data.events && (
              <section>
                <h2>Agenda</h2>
                {data.events.length ? (
                  <ul>
                    {data.events.slice(0, 4).map((e, i) => (
                      <li key={i} className={e.past ? 'past' : ''}>
                        <time>{e.time}</time>
                        <span>{e.title}</span>
                      </li>
                    ))}
                    {data.events.length > 4 && <li className="more">+ {data.events.length - 4}</li>}
                  </ul>
                ) : (
                  <p className="empty">Livre</p>
                )}
              </section>
            )}
            <section>
              <h2>Para fazer</h2>
              {todo.length ? (
                <ul>
                  {todo.slice(0, 4).map((t, i) => (
                    <li key={i}>
                      <time>{t.time}</time>
                      <span>{t.text}</span>
                    </li>
                  ))}
                  {todo.length > 4 && <li className="more">+ {todo.length - 4}</li>}
                </ul>
              ) : (
                <p className="empty">Nada marcado</p>
              )}
            </section>
            {data.unread !== null && (
              <section className="brief-mail">
                <h2>E-mail</h2>
                <strong>{data.unread}</strong>
                <p className="empty">por ler</p>
              </section>
            )}
          </div>
          {nothingLinked && <small className="brief-hint">Liga a conta Google nas Definições para veres aqui a agenda e o e-mail.</small>}
        </>
      )}

      <footer className="brief-foot">
        <button onClick={onOpenToday}>Abrir o Hoje</button>
      </footer>
    </div>
  )
}
