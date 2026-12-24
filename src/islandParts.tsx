/** O que a ilha da OLIVIA sabe mostrar: tempo, agenda, temporizadores, notas, avisos, autorizações e imagens. */
import type { Card } from '../shared/types.ts'
import { useState } from 'react'
import { getIslandConfig } from './islandConfig.ts'
import { sky, SkyIcon } from './sky.tsx'

/** Quanto tempo cada cartão fica à vista (sem o rato por cima). Os temporizadores ficam até acabarem. */
export const LIFETIME: Record<Card['kind'], number> = {
  weather: 20_000,
  agenda: 25_000,
  note: 45_000,
  done: 4_000,
  image: 25_000,
  briefing: 30_000,
  activity: 0,
  center: 0,
  alert: 120_000,
  // Fica até ser respondida (aqui ou na janela da OLIVIA).
  permission: Infinity,
  timer: Infinity,
  'timers-cancel': 0,
  dismiss: 0,
}
/** Depois de tocar, o temporizador fica à vista este tempo se ninguém lhe carregar. */
export const RINGING_FOR = 60_000

export interface Item {
  id: number
  card: Card
  /** Tempo que falta até sair; para enquanto o rato está por cima. */
  left: number
  leaving: boolean
}

/** O som dos avisos: sino, suave (um só tom, mais baixo) ou nenhum. */
export function chime() {
  const sound = getIslandConfig().som
  if (sound === 'nenhum') return
  try {
    const context = new AudioContext()
    const soft = sound === 'suave'
    ;(soft ? [0] : [0, 0.18, 0.36]).forEach((at, i) => {
      const tone = context.createOscillator()
      const volume = context.createGain()
      tone.type = 'sine'
      tone.frequency.value = soft ? 523 : [784, 988, 1319][i]
      volume.gain.setValueAtTime(0.0001, context.currentTime + at)
      volume.gain.exponentialRampToValueAtTime(soft ? 0.06 : 0.12, context.currentTime + at + 0.02)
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

/** Fecha o cartão; o anel à volta é o tempo que ele ainda fica à vista. */
export function Close({ onClick, life }: { onClick: () => void; life: number | null }) {
  return (
    <button
      className="card-close"
      style={{ '--life': `${(life ?? 0) * 100}%` } as React.CSSProperties}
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
  // Cada barra vai da mínima à máxima do dia, na escala dos dias todos.
  const low = Math.min(...card.days.map((d) => d.min))
  const span = Math.max(1, Math.max(...card.days.map((d) => d.max)) - low)
  return (
    <>
      <div className="card-weather-now">
        <strong>{card.now}°</strong>
        <div>
          <span>{look.label}</span>
          <small>
            Sente-se {card.feels}° · chuva {card.rain}%
          </small>
        </div>
        <SkyIcon icon={look.icon} className="card-sky" />
      </div>
      <ul className="card-days">
        {card.days.map((d) => (
          <li key={d.label}>
            <span>{d.label}</span>
            <SkyIcon icon={sky(d.code, false).icon} className="card-sky small" />
            <em>{d.rain >= 10 ? `${d.rain}%` : ''}</em>
            <small>{d.min}°</small>
            <i>
              <b style={{ left: `${((d.min - low) / span) * 100}%`, right: `${(1 - (d.max - low) / span) * 100}%` }} />
            </i>
            <span>{d.max}°</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export function Agenda({ card }: { card: Extract<Card, { kind: 'agenda' }> }) {
  const next = card.events.findIndex((e) => !e.past)
  return (
    <>
      {card.events.length ? (
        <ul className="card-list">
          {card.events.slice(0, 8).map((e, i) => (
            <li key={i} className={e.past ? 'past' : i === next ? 'next' : ''}>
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

export function Timer({ card, now, extend, stop }: { card: Extract<Card, { kind: 'timer' }>; now: number; extend: () => void; stop: () => void }) {
  const left = card.endsAt - now
  const done = left <= 0
  const r = 26
  const length = 2 * Math.PI * r
  const progress = done ? 1 : Math.min(1, left / (card.seconds * 1000))
  return (
    <div className={`card-timer ${done ? 'done' : ''}`}>
      <svg viewBox="0 0 64 64" className="card-ring" aria-hidden="true">
        <circle cx="32" cy="32" r={r} className="track" />
        <circle cx="32" cy="32" r={r} className="bar" strokeDasharray={length} strokeDashoffset={length * (1 - progress)} />
      </svg>
      <span>{card.label}</span>
      <strong>{done ? 'Terminou' : clock(left)}</strong>
      <div className="card-timer-actions">
        <button onClick={extend} aria-label="Mais um minuto">
          +1 min
        </button>
        <button className={done ? 'primary' : ''} onClick={stop}>
          Parar
        </button>
      </div>
    </div>
  )
}

export function Note({ card }: { card: Extract<Card, { kind: 'note' }> }) {
  // Os pontos riscam-se com um clique: compras, passos de uma receita.
  const [ticked, setTicked] = useState<number[]>([])
  return (
    <>
      <div className="card-note">
        {card.text.split('\n').map((line, i) =>
          /^\s*[-•*]\s+/.test(line) ? (
            <button key={i} className="bullet" role="checkbox" aria-checked={ticked.includes(i)} onClick={() => setTicked((t) => (t.includes(i) ? t.filter((x) => x !== i) : [...t, i]))}>
              {line.replace(/^\s*[-•*]\s+/, '')}
            </button>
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
