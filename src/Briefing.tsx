/** O resumo do dia que aparece na ilha do topo quando o PC arranca ou quando se pede. */
import { useCallback, useEffect, useState } from 'react'
import type { Briefing as Data } from '../shared/types.ts'
import { api } from './api.ts'
import { clockOf, nextOf, timeline, until, weatherLine, type Moment } from '../shared/daySummary.ts'
import { sky, SkyIcon } from './sky.tsx'

/** O dia numa régua: o que já passou, o agora e o que falta. */
function Ruler({ list, clock }: { list: Moment[]; clock: string }) {
  const hours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60
  const timed = list.filter((m) => /^\d/.test(m.time))
  const from = Math.min(7, ...[...timed.map((m) => m.time), clock].map((t) => Math.floor(hours(t))))
  const at = (t: number) => `${((t - from) / (24 - from)) * 100}%`
  return (
    <div className="brief-ruler" aria-hidden="true">
      <div>
        <i className="gone" style={{ width: at(hours(clock)) }} />
        {timed.map((m, i) => (
          <i key={i} className={m.past ? 'dot past' : 'dot'} style={{ left: at(hours(m.time)) }} />
        ))}
        <i className="now" style={{ left: at(hours(clock)) }} />
      </div>
      {[from, 12, 18, 24].map((h) => (
        <small key={h} style={{ left: at(h) }}>
          {h} h
        </small>
      ))}
    </div>
  )
}

const Rows = ({ list }: { list: { time: string; text: string }[] }) => (
  <ul>
    {list.slice(0, 3).map((t, i) => (
      <li key={i}>
        <time>{t.time}</time>
        <span title={t.text}>{t.text}</span>
      </li>
    ))}
    {list.length > 3 && <li className="more">e mais {list.length - 3}</li>}
  </ul>
)

/** O resumo do dia dentro da ilha da OLIVIA: o que vem a seguir, o resto do dia, o tempo e os e-mails. */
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
  const clock = clockOf(now)
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const w = data?.weather
  const look = w && sky(w.code, h >= 20 || h < 7)
  const list = data ? timeline(data, clock) : []
  const next = nextOf(list)
  const rest = list.filter((m) => !m.past && m !== next)
  const tomorrow = data?.tomorrow ?? []

  return (
    <div className="brief">
      <header className="brief-head">
        <div className="brief-title">
          <h1>{greeting}.</h1>
          {w && <p>{weatherLine(w, h)}</p>}
        </div>
        {w && look && (
          <div className="brief-weather" title={`${look.label}, ${w.place}`}>
            <SkyIcon icon={look.icon} />
            <strong>{w.now}°</strong>
          </div>
        )}
      </header>

      {!data ? (
        <div className="brief-loading" role="status" aria-label="A preparar o teu dia…">
          <i />
          <i />
        </div>
      ) : (
        <>
          {list.length > 0 && <Ruler list={list} clock={clock} />}
          {next ? (
            <section className="brief-next">
              <time>{next.time}</time>
              <div>
                <strong>{next.text}</strong>
                {next.note && <small>{next.note}</small>}
              </div>
              <em>{until(next.time, clock)}</em>
            </section>
          ) : (
            <p className="brief-free">{list.some((m) => m.past) ? 'Já não há mais nada marcado para hoje.' : 'Não há nada com hora marcada para hoje.'}</p>
          )}
          {(rest.length > 0 || tomorrow.length > 0 || Boolean(data.unread)) && (
            <div className="brief-grid">
              {rest.length > 0 && (
                <section>
                  <h2>{next ? 'Também hoje' : 'Hoje'}</h2>
                  <Rows list={rest} />
                </section>
              )}
              {tomorrow.length > 0 && (
                <section>
                  <h2>Amanhã</h2>
                  <Rows list={tomorrow} />
                </section>
              )}
              {Boolean(data.unread) && (
                <section className="brief-mail">
                  <h2>
                    <b>{data.unread}</b> {data.unread === 1 ? 'e-mail' : 'e-mails'} por ler
                  </h2>
                  <ul>
                    {data.mail?.slice(0, 2).map((m, i) => (
                      <li key={i}>
                        <b>{m.from}</b>
                        <span title={m.subject}>{m.subject}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </>
      )}

      <footer className="brief-foot">
        {data && (!data.googleConnected || !place) && (
          <small>{!data.googleConnected ? 'Liga a conta Google para veres a agenda e o e-mail.' : 'Escolhe a tua localidade no Hoje para veres o tempo.'}</small>
        )}
        <button onClick={onOpenToday}>
          Abrir o Hoje
        </button>
      </footer>
    </div>
  )
}
