/** Cartões no canto superior direito do ecrã: tempo, agenda, temporizadores, notas e confirmações. */
import { useEffect, useRef, useState } from 'react'
import type { Card } from '../shared/types.ts'
import { sky, SkyIcon } from './sky.tsx'

/** Quanto tempo cada cartão fica à vista (sem o rato por cima). Os temporizadores ficam até acabarem. */
const LIFETIME: Record<Card['kind'], number> = { weather: 20_000, agenda: 25_000, note: 45_000, done: 6_000, timer: Infinity, 'timers-cancel': 0 }
/** Depois de tocar, o temporizador fica à vista este tempo se ninguém lhe carregar. */
const RINGING_FOR = 60_000
const MAX = 4
const LEAVE_MS = 320

interface Item {
  id: number
  card: Card
  /** Tempo que falta até sair; para enquanto o rato está por cima. */
  left: number
  leaving: boolean
}

let nextId = 1

function chime() {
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

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function Close({ onClick }: { onClick: () => void }) {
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

function Weather({ card }: { card: Extract<Card, { kind: 'weather' }> }) {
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

function Agenda({ card }: { card: Extract<Card, { kind: 'agenda' }> }) {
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

function Timer({ card, now }: { card: Extract<Card, { kind: 'timer' }>; now: number }) {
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

function Note({ card }: { card: Extract<Card, { kind: 'note' }> }) {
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

function Done({ card }: { card: Extract<Card, { kind: 'done' }> }) {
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

export function Cards() {
  const [items, setItems] = useState<Item[]>([])
  const [now, setNow] = useState(Date.now())
  const hovered = useRef(false)
  const stack = useRef<HTMLDivElement>(null)
  const rung = useRef(new Set<number>())

  const leave = (id: number) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, leaving: true } : i)))
    setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), LEAVE_MS)
  }

  useEffect(() => {
    document.documentElement.classList.add('overlay')
    return window.olivia?.overlay?.onCard?.((card) => {
      if (card.kind === 'timers-cancel') {
        setItems((list) => {
          list.filter((i) => i.card.kind === 'timer').forEach((i) => setTimeout(() => leave(i.id), 0))
          return list
        })
        return
      }
      setItems((list) => {
        // Um cartão do mesmo tipo (menos temporizadores) substitui o anterior.
        const kept = list.filter((i) => i.leaving || card.kind === 'timer' || card.kind === 'done' || i.card.kind !== card.kind)
        const next = [...kept, { id: nextId++, card, left: LIFETIME[card.kind], leaving: false }]
        // Demasiados: sai o mais antigo que não seja um temporizador a contar.
        while (next.filter((i) => !i.leaving).length > MAX) {
          const old = next.findIndex((i) => !i.leaving && i.card.kind !== 'timer')
          next.splice(old === -1 ? 0 : old, 1)
        }
        return next
      })
    })
  }, [])

  // Relógio: conta os temporizadores e o tempo de vida de cada cartão.
  useEffect(() => {
    if (!items.length) return
    let last = Date.now()
    const timer = setInterval(() => {
      const t = Date.now()
      const step = t - last
      last = t
      setNow(t)
      setItems((list) =>
        list.map((i) => {
          if (i.leaving) return i
          if (i.card.kind === 'timer' && i.card.endsAt <= t && !rung.current.has(i.id)) {
            rung.current.add(i.id)
            return { ...i, left: RINGING_FOR }
          }
          return hovered.current ? i : { ...i, left: i.left - step }
        }),
      )
    }, 250)
    return () => clearInterval(timer)
  }, [items.length > 0])

  // Os que chegaram ao fim saem; os temporizadores que acabaram tocam.
  useEffect(() => {
    for (const i of items) if (!i.leaving && i.left <= 0) leave(i.id)
  }, [items])
  const ringing = items.filter((i) => !i.leaving && i.card.kind === 'timer' && rung.current.has(i.id)).length
  useEffect(() => {
    if (!ringing) return
    chime()
    const timer = setInterval(chime, 2500)
    return () => clearInterval(timer)
  }, [ringing])

  // A janela tem a altura da pilha; vazia, esconde-se.
  useEffect(() => {
    const el = stack.current
    if (!el) return
    const report = () => window.olivia?.overlay?.cardsSize?.(items.length ? el.offsetHeight + 28 : 0)
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [items.length])

  return (
    <div
      className="cards"
      ref={stack}
      onMouseEnter={() => (hovered.current = true)}
      onMouseLeave={() => (hovered.current = false)}
    >
      {items.map((i) => (
        <div
          key={i.id}
          className={`card-shell ${i.leaving ? 'out' : 'in'}`}
        >
          <div className="card-clip">
          <article
            className={`ocard ${i.card.kind} ${i.card.kind === 'timer' && rung.current.has(i.id) ? 'ringing' : ''}`}
            onClick={() => (i.card.kind === 'timer' && rung.current.has(i.id) ? leave(i.id) : i.card.kind === 'done' ? window.olivia?.overlay?.openMain?.() : undefined)}
          >
            {i.card.kind === 'weather' && <Weather card={i.card} />}
            {i.card.kind === 'agenda' && <Agenda card={i.card} />}
            {i.card.kind === 'timer' && <Timer card={i.card} now={now} />}
            {i.card.kind === 'note' && <Note card={i.card} />}
            {i.card.kind === 'done' && <Done card={i.card} />}
            <Close onClick={() => leave(i.id)} />
            {Number.isFinite(i.left) && i.card.kind !== 'timer' && (
              <span className="card-life" style={{ transform: `scaleX(${Math.max(0, i.left / LIFETIME[i.card.kind])})` }} />
            )}
          </article>
          </div>
        </div>
      ))}
    </div>
  )
}
