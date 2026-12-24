/** O resumo do dia que desce do topo do ecrã quando o PC arranca. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Briefing as Data } from '../shared/types.ts'
import { api } from './api.ts'
import { summarize } from './daySummary.ts'

/** Quanto tempo fica à vista sem o rato por cima. */
const SHOW_FOR = 30_000

type Sky = 'sun' | 'moon' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'

/** Códigos WMO do Open-Meteo. */
function sky(code: number, night: boolean): { icon: Sky; label: string } {
  if (code === 0) return { icon: night ? 'moon' : 'sun', label: 'Céu limpo' }
  if (code <= 2) return { icon: night ? 'moon' : 'partly', label: 'Pouco nublado' }
  if (code === 3) return { icon: 'cloud', label: 'Nublado' }
  if (code <= 48) return { icon: 'fog', label: 'Nevoeiro' }
  if (code <= 57) return { icon: 'drizzle', label: 'Chuvisco' }
  if (code <= 67) return { icon: 'rain', label: 'Chuva' }
  if (code <= 77) return { icon: 'snow', label: 'Neve' }
  if (code <= 82) return { icon: 'rain', label: 'Aguaceiros' }
  if (code <= 86) return { icon: 'snow', label: 'Aguaceiros de neve' }
  return { icon: 'storm', label: 'Trovoada' }
}

const SKY_PATHS: Record<Sky, string> = {
  sun: 'M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  partly: 'M9 3v1.5M3.5 9H5M4.9 4.9l1 1M13.1 4.9l-1 1M6.3 11.2a3.5 3.5 0 015.9-3.4M8 20h9.5a3.5 3.5 0 00.4-7 5 5 0 00-9.6 1.1A3 3 0 008 20z',
  cloud: 'M7 19h10.5a4 4 0 00.5-8 6 6 0 00-11.6 1.5A3.3 3.3 0 007 19z',
  fog: 'M4 9h16M6 13h12M4 17h16M8 5h8',
  drizzle: 'M7 15h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 15zM9 18l-.5 1.5M13 18l-.5 1.5M17 18l-.5 1.5',
  rain: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM8.5 17l-1.5 4M12.5 17l-1.5 4M16.5 17l-1.5 4',
  snow: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM8 18h.01M12 20h.01M16 18h.01M10 21.5h.01M14 21.5h.01',
  storm: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM12.5 14l-2 4h3l-2 4',
}

function SkyIcon({ icon }: { icon: Sky }) {
  return (
    <svg className="brief-sky" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={SKY_PATHS[icon]} />
    </svg>
  )
}

export function Briefing() {
  const [data, setData] = useState<Data | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [run, setRun] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const place = localStorage.getItem('place') ?? ''

  const load = useCallback(() => api<Data>(`briefing?${new URLSearchParams({ local: place })}`).then(setData, () => {}), [place])

  useEffect(() => {
    document.documentElement.classList.add('overlay')
    void load()
    // Ao arrancar o Windows a rede pode ainda não estar pronta.
    const retries = [6_000, 20_000].map((ms) => setTimeout(load, ms))
    const off = window.olivia?.overlay?.onReload(() => {
      setLeaving(false)
      setRun((n) => n + 1)
      void load()
    })
    return () => {
      retries.forEach(clearTimeout)
      off?.()
    }
  }, [load])

  // A janela acompanha a altura do painel.
  useEffect(() => {
    const el = panel.current
    if (!el) return
    const observer = new ResizeObserver(() => window.olivia?.overlay?.size(el.offsetHeight + 28))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const close = () => {
    setLeaving(true)
    setTimeout(() => window.olivia?.overlay?.closeBriefing(), 380)
  }

  const now = new Date()
  const h = now.getHours()
  const greeting = h < 6 || h >= 20 ? 'Boa noite' : h < 13 ? 'Bom dia' : 'Boa tarde'
  const w = data?.weather
  const look = w && sky(w.code, h >= 20 || h < 7)
  const todo = data ? [...data.reminders, ...data.routines].sort((a, b) => a.time.localeCompare(b.time)) : []
  const nothingLinked = data && !data.events && data.unread === null

  return (
    <div className={`brief ${leaving ? 'out' : 'in'}`} ref={panel}>
      <header className="brief-head">
        <img className="brief-logo" src="/logo.png" alt="" draggable={false} />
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
        <button className="brief-close" onClick={close} title="Fechar" aria-label="Fechar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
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
        <button onClick={() => window.olivia?.overlay?.openToday()}>Abrir o Hoje</button>
        <span key={run} className="brief-timer" style={{ animationDuration: `${SHOW_FOR}ms` }} onAnimationEnd={close} />
      </footer>
    </div>
  )
}
