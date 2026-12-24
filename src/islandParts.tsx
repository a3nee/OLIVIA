/** O que a ilha da OLIVIA sabe mostrar: tempo, agenda, temporizadores, notas, avisos, autorizações e imagens. */
import type { Card } from '../shared/types.ts'
import { sky, SkyIcon } from './sky.tsx'

/** Quanto tempo cada cartão fica à vista (sem o rato por cima). Os temporizadores ficam até acabarem. */
export const LIFETIME: Record<Card['kind'], number> = {
  weather: 20_000,
  agenda: 25_000,
  note: 45_000,
  done: 4_000,
  image: 25_000,
  briefing: 30_000,
  alert: 120_000,
  // Fica até ser respondida (aqui ou na janela da OLIVIA).
  permission: Infinity,
  timer: Infinity,
  'timers-cancel': 0,
  dismiss: 0,
}
/** Depois de tocar, o temporizador fica à vista este tempo se ninguém lhe carregar. */
export const RINGING_FOR = 60_000
export const MAX = 4
export const LEAVE_MS = 320

export interface Item {
  id: number
  card: Card
  /** Tempo que falta até sair; para enquanto o rato está por cima. */
  left: number
  leaving: boolean
}



export function chime() {
  try {
    const context = new AudioContext()
    ;[0, 0.18, 0.36].forEach((at, i) => {
      const tone = context.createOscillator()
      const volume = context.createGain()
      tone.type = 'sine'
      tone.frequency.value = [784, 988, 1319][i]
      volume.gain.setValueAtTime(0.0001, context.currentTime + at)
      volume.gain.exponentialRampToValueAtTime(0.12, context.currentTime + at + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + at + 0.5)
      tone.connect(volume).connect(context.destination)
      tone.start(context.currentTime + at)
      tone.stop(context.currentTime + at + 0.55)
    })
    setTimeout(() => void context.close(), 1200)
  } catch {
    // Sem som, o cartão continua a piscar.
  }
}

export const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export function Close({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="card-close"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label="Fechar"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  )
}

export function Weather({ card }: { card: Extract<Card, { kind: 'weather' }> }) {
  const h = new Date().getHours()
  const look = sky(card.code, h >= 20 || h < 7)
  return (
    <>
      <p className="card-label">tempo · {card.place}</p>
      <div className="card-weather-now">
        <SkyIcon icon={look.icon} className="card-sky" />
        <strong>{card.now}°</strong>
        <div>
          <span>{look.label}</span>
          <small>Sente-se {card.feels}° · chuva {card.rain}%</small>
        </div>
      </div>
      <ul className="card-days">
        {card.days.map((d) => (
          <li key={d.label}>
            <span>{d.label}</span>
            <SkyIcon icon={sky(d.code, false).icon} className="card-sky small" />
            <b>{d.max}°</b>
            <small>{d.min}°</small>
            <em>{d.rain}%</em>
          </li>
        ))}
      </ul>
    </>
  )
}

export function Agenda({ card }: { card: Extract<Card, { kind: 'agenda' }> }) {
  return (
    <>
      <p className="card-label">{card.title.toLowerCase()}</p>
      {card.events.length ? (
        <ul className="card-list">
          {card.events.slice(0, 8).map((e, i) => (
            <li key={i} className={e.past ? 'past' : ''}>
              <time>{e.time}</time>
              <span>
                {e.title}
                {e.place && <small>{e.place}</small>}
              </span>
            </li>
          ))}
          {card.events.length > 8 && <li className="more">+ {card.events.length - 8}</li>}
        </ul>
      ) : (
        <p className="card-empty">Nada marcado. Dia livre.</p>
      )}
    </>
  )
}

export function Timer({ card, now }: { card: Extract<Card, { kind: 'timer' }>; now: number }) {
  const left = card.endsAt - now
  const done = left <= 0
  const r = 26
  const length = 2 * Math.PI * r
  const progress = done ? 0 : left / (card.seconds * 1000)
  return (
    <div className={`card-timer ${done ? 'done' : ''}`}>
      <svg viewBox="0 0 64 64" className="card-ring">
        <circle cx="32" cy="32" r={r} className="track" />
        <circle cx="32" cy="32" r={r} className="bar" strokeDasharray={length} strokeDashoffset={length * (1 - progress)} />
      </svg>
      <div>
        <p className="card-label">{card.label.toLowerCase()}</p>
        <strong>{done ? 'Terminou!' : clock(left)}</strong>
      </div>
    </div>
  )
}

export function Note({ card }: { card: Extract<Card, { kind: 'note' }> }) {
  return (
    <>
      <p className="card-title">{card.title}</p>
      <div className="card-note">
        {card.text.split('\n').map((line, i) =>
          /^\s*[-•*]\s+/.test(line) ? (
            <p key={i} className="bullet">
              {line.replace(/^\s*[-•*]\s+/, '')}
            </p>
          ) : line.trim() ? (
            <p key={i}>{line}</p>
          ) : (
            <br key={i} />
          ),
        )}
      </div>
    </>
  )
}

export function post(path: string, body: unknown) {
  return fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

export function Alert({ card, close }: { card: Extract<Card, { kind: 'alert' }>; close: () => void }) {
  const open = () => {
    window.olivia?.overlay?.open?.(card.conversationId)
    close()
  }
  return (
    <>
      <div className="card-alert-head">
        <span className="card-bell">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20.5a2 2 0 004 0" />
          </svg>
        </span>
        <p className="card-title">{card.title}</p>
      </div>
      <p className="card-alert-text">{card.text}</p>
      <div className="card-actions">
        {card.snooze !== undefined ? (
          <>
            <button
              onClick={() => {
                void post('reminders/snooze', { text: card.snooze, minutes: 10 })
                close()
              }}
            >
              Adiar 10 min
            </button>
            <button className="primary" onClick={close}>
              Feito
            </button>
          </>
        ) : (
          <>
            <button onClick={close}>Fechar</button>
            <button className="primary" onClick={open}>
              Abrir
            </button>
          </>
        )}
      </div>
    </>
  )
}

export function Permission({ card, close }: { card: Extract<Card, { kind: 'permission' }>; close: () => void }) {
  const answer = (allow: boolean) => {
    void post(`permissions/${card.id}`, { allow })
    close()
  }
  return (
    <>
      <p className="card-label">a olivia precisa da tua autorização</p>
      <p className="card-title">{card.title}</p>
      <pre className="card-detail">{card.detail}</pre>
      <div className="card-actions">
        <button onClick={() => answer(false)}>Recusar</button>
        <button className="primary" onClick={() => answer(true)}>
          Autorizar
        </button>
      </div>
    </>
  )
}

export function Picture({ card }: { card: Extract<Card, { kind: 'image' }> }) {
  return (
    <>
      <p className="card-label">{card.title.toLowerCase()}</p>
      <div className={`card-images n${Math.min(card.urls.length, 4)}`}>
        {card.urls.slice(0, 4).map((url) => (
          <img key={url} src={url} alt="" draggable={false} />
        ))}
      </div>
    </>
  )
}

export function Done({ card }: { card: Extract<Card, { kind: 'done' }> }) {
  return (
    <div className="card-done">
      <span className="card-check">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <div>
        <strong>{card.title}</strong>
        {card.text && <small>{card.text}</small>}
      </div>
    </div>
  )
}
