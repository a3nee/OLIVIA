/**
 * A ilha da OLIVIA: o único sítio, no topo do ecrã, onde ela aparece por cima dos outros
 * programas. O logótipo (a ouvir, a pensar, a falar) transforma-se no que houver para mostrar:
 * confirmações, tempo, agenda, temporizadores, notas, avisos, autorizações, imagens e o resumo do dia.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../shared/types.ts'
import { BriefingContent } from './Briefing.tsx'
import { Agenda, Alert, chime, clock, Close, Done, LIFETIME, Note, Permission, Picture, RINGING_FOR, Timer, Weather, type Item } from './islandParts.tsx'

const STATUS: Record<string, string> = { awake: 'Estou a ouvir…', thinking: 'A pensar…', speaking: 'A falar' }
/** Largura da ilha para cada coisa que mostra. */
const WIDTH: Partial<Record<Card['kind'], number>> = { done: 320, timer: 380, briefing: 560, weather: 360, agenda: 380 }
const MAX_ITEMS = 6
let nextId = 1

type View = { key: string; kind: 'voice' } | { key: string; kind: 'item'; item: Item } | { key: string; kind: 'chip' }

/** O que se vê agora: autorizações primeiro, depois um temporizador a tocar, o escolhido nos pontos, o mais recente, a voz. */
function pick(items: Item[], ringing: Set<number>, voice: string, chosen: number | null): View | null {
  const alive = items.filter((i) => !i.leaving)
  const choose = (item: Item | undefined): View | null => (item ? { key: `item-${item.id}`, kind: 'item', item } : null)
  return (
    choose(alive.find((i) => i.card.kind === 'permission')) ??
    choose(alive.find((i) => i.card.kind === 'timer' && ringing.has(i.id))) ??
    choose(alive.find((i) => i.id === chosen)) ??
    choose([...alive].reverse().find((i) => i.card.kind !== 'timer')) ??
    (voice !== 'off' ? { key: 'voice', kind: 'voice' } : null) ??
    (alive.some((i) => i.card.kind === 'timer') ? { key: 'chip', kind: 'chip' } : null)
  )
}

/** O que diz o cabeçalho de cada cartão. */
function heading(card: Card) {
  if (card.kind === 'weather') return card.place
  if (card.kind === 'permission') return 'Preciso da tua autorização'
  if (card.kind === 'briefing') return new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })
  return 'title' in card ? card.title : ''
}

function Logo({ state }: { state: string }) {
  return (
    <div className={`island-logo ${state}`}>
      <span className="island-ring" />
      <img src="/logo.png" alt="" draggable={false} />
    </div>
  )
}

/** As barras da voz: seguem o volume (--level, na ilha). */
const Wave = () => (
  <span className="island-wave" aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
    <i />
  </span>
)

export function Island() {
  const [voice, setVoice] = useState({ state: 'off', heard: '' })
  const [caption, setCaption] = useState('')
  const [silent, setSilent] = useState(true)
  const [items, setItems] = useState<Item[]>([])
  const [now, setNow] = useState(Date.now())
  const [height, setHeight] = useState(0)
  const ringing = useRef(new Set<number>())
  const hovered = useRef(false)
  const inner = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [over, setOver] = useState(false)
  const items$ = useRef(items)
  items$.current = items

  const leave = (id: number) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, leaving: true } : i)))
    setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 400)
  }

  /** Mais um minuto, também depois de já ter tocado. */
  const extend = (id: number) => {
    ringing.current.delete(id)
    setItems((list) =>
      list.map((i) =>
        i.id === id && i.card.kind === 'timer'
          ? { ...i, left: LIFETIME.timer, card: { ...i.card, endsAt: Math.max(i.card.endsAt, Date.now()) + 60_000, seconds: Math.max(0, (i.card.endsAt - Date.now()) / 1000) + 60 } }
          : i,
      ),
    )
  }

  useEffect(() => {
    document.documentElement.classList.add('overlay')
    const o = window.olivia?.overlay
    let smooth = 0
    let lastLoud = 0
    const offs = [
      o?.onVoice?.((v) => setVoice((before) => ({ state: v.state, heard: v.state === 'off' ? before.heard : v.heard }))),
      o?.onCaption?.(setCaption),
      o?.onLevel?.((value) => {
        // Sobe depressa e desce devagar, como uma boca.
        smooth = value > smooth ? smooth * 0.35 + value * 0.65 : smooth * 0.8 + value * 0.2
        root.current?.style.setProperty('--level', smooth.toFixed(3))
        if (value > 0.02) lastLoud = Date.now()
        setSilent(Date.now() - lastLoud > 600)
      }),
      o?.onCard?.((card) => {
        if (card.kind === 'dismiss') {
          for (const i of items$.current) if (i.card.kind === 'permission' && i.card.id === card.id) leave(i.id)
          return
        }
        if (card.kind === 'timers-cancel') {
          for (const i of items$.current) if (i.card.kind === 'timer') leave(i.id)
          return
        }
        if (card.kind === 'alert' || card.kind === 'permission') chime()
        // O que acabou de chegar passa à frente.
        setChosen(null)
        setItems((list) => {
          // O mesmo tipo substitui o anterior, menos os que se juntam (temporizadores, avisos, autorizações).
          const stacks = ['timer', 'alert', 'permission'].includes(card.kind)
          const next = [...list.filter((i) => i.leaving || stacks || i.card.kind !== card.kind), { id: nextId++, card, left: LIFETIME[card.kind], leaving: false }]
          while (next.filter((i) => !i.leaving).length > MAX_ITEMS) {
            const old = next.findIndex((i) => !i.leaving && i.card.kind !== 'timer' && i.card.kind !== 'permission')
            next.splice(old === -1 ? 0 : old, 1)
          }
          return next
        })
      }),
    ]
    return () => offs.forEach((off) => off?.())
  }, [])

  // O relógio: conta os temporizadores e o tempo de cada coisa (parado com o rato por cima).
  const counting = items.length > 0
  useEffect(() => {
    if (!counting) return
    let last = Date.now()
    const timer = setInterval(() => {
      const t = Date.now()
      const step = t - last
      last = t
      setNow(t)
      setItems((list) =>
        list.map((i) => {
          if (i.leaving) return i
          if (i.card.kind === 'timer' && i.card.endsAt <= t && !ringing.current.has(i.id)) {
            ringing.current.add(i.id)
            return { ...i, left: RINGING_FOR }
          }
          return hovered.current ? i : { ...i, left: i.left - step }
        }),
      )
    }, 250)
    return () => clearInterval(timer)
  }, [counting])
  useEffect(() => {
    for (const i of items) if (!i.leaving && i.left <= 0) leave(i.id)
  }, [items])
  const anyRinging = items.some((i) => !i.leaving && ringing.current.has(i.id))
  useEffect(() => {
    if (!anyRinging) return
    chime()
    const timer = setInterval(chime, 2500)
    return () => clearInterval(timer)
  }, [anyRinging])

  const view = pick(items, ringing.current, voice.state, chosen)
  // Ao sair continua a mostrar o que tinha, enquanto sobe.
  const shown = useRef<View | null>(null)
  if (view) shown.current = view
  const current = view ?? shown.current
  const visible = Boolean(view)

  useEffect(() => window.olivia?.overlay?.visible?.(visible), [visible])
  // Escondida, deixa de apanhar o rato.
  useEffect(() => {
    if (!visible) {
      hovered.current = false
      setOver(false)
      window.olivia?.overlay?.mouse?.(false)
    }
  }, [visible])

  // A altura acompanha o conteúdo, com transição.
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const measure = () => setHeight(el.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [current?.key])

  const speaking = voice.state === 'speaking'
  const subtitles = speaking && caption.trim() ? caption : ''
  const item = current?.kind === 'item' ? current.item : undefined
  const timers = items.filter((i) => !i.leaving && i.card.kind === 'timer' && i.id !== item?.id)
  const width =
    current?.kind === 'voice'
      ? subtitles
        ? 480
        : voice.heard
          ? 380
          : 250
      : current?.kind === 'chip'
        ? over
          ? 330
          : 230
        : (WIDTH[item?.card.kind ?? 'note'] ?? 420)
  // Os cartões à espera, para os pontos do cabeçalho.
  const waiting = items.filter((i) => !i.leaving && i.card.kind !== 'timer' && i.card.kind !== 'done')
  const life = item && Number.isFinite(item.left) && item.card.kind !== 'timer' ? Math.max(0, item.left / LIFETIME[item.card.kind]) : null

  const body = () => {
    if (!current) return null
    if (current.kind === 'voice')
      return (
        <div className="island-voice" onClick={() => window.olivia?.overlay?.open?.()}>
          <Logo state={voice.state} />
          {subtitles ? (
            <p className="island-subtitles" key={subtitles}>
              {subtitles}
            </p>
          ) : (
            <div className="island-said">
              <p>{STATUS[voice.state]}</p>
              {voice.heard && <small>{voice.heard}</small>}
            </div>
          )}
          <Wave />
        </div>
      )
    if (current.kind === 'chip')
      return timers.map((t) => t.card.kind === 'timer' && <Timer key={t.id} card={t.card} now={now} extend={() => extend(t.id)} stop={() => leave(t.id)} />)
    const { card, id } = current.item
    const stop = () => leave(id)
    if (card.kind === 'timer') return <Timer card={card} now={now} extend={() => extend(id)} stop={stop} />
    if (card.kind === 'done')
      return (
        <div className="island-done" onClick={() => window.olivia?.overlay?.open?.()}>
          <Done card={card} />
        </div>
      )
    return (
      <div className={`island-card is-${card.kind}`} onClick={() => card.kind === 'image' && window.olivia?.overlay?.open?.()}>
        <header className="island-top">
          <Logo state={voice.state} />
          <p>{heading(card)}</p>
          {voice.state !== 'off' && <Wave />}
          {waiting.length > 1 && card.kind !== 'permission' && (
            <span className="island-dots">
              {waiting.map((w) => (
                <button
                  key={w.id}
                  aria-label={heading(w.card)}
                  title={heading(w.card)}
                  aria-current={w.id === id}
                  onClick={(e) => {
                    e.stopPropagation()
                    setChosen(w.id)
                  }}
                />
              ))}
            </span>
          )}
          {card.kind !== 'permission' && <Close onClick={stop} life={life} />}
        </header>
        {card.kind === 'weather' && <Weather card={card} />}
        {card.kind === 'agenda' && <Agenda card={card} />}
        {card.kind === 'note' && <Note card={card} />}
        {card.kind === 'alert' && <Alert card={card} close={stop} />}
        {card.kind === 'permission' && <Permission card={card} close={stop} />}
        {card.kind === 'image' && <Picture card={card} />}
        {card.kind === 'briefing' && (
          <BriefingContent
            onOpenToday={() => {
              window.olivia?.overlay?.openToday?.()
              stop()
            }}
          />
        )}
        {subtitles && <p className="island-subtitles small">{subtitles}</p>}
      </div>
    )
  }

  return (
    <div
      ref={root}
      className={`island ${visible ? 'in' : 'out'} ${silent ? 'silent' : ''} ${voice.state} ${item && item.card.kind !== 'done' && item.card.kind !== 'timer' ? 'open' : ''}`}
      style={{ width, height: height || undefined }}
      onMouseEnter={() => {
        hovered.current = true
        setOver(true)
        window.olivia?.overlay?.mouse?.(true)
      }}
      onMouseLeave={() => {
        hovered.current = false
        setOver(false)
        window.olivia?.overlay?.mouse?.(false)
      }}
    >
      <div className="island-inner" ref={inner}>
        <div className="island-view" key={current?.key ?? 'none'}>
          {body()}
        </div>
        {timers.length > 0 && current?.kind !== 'chip' && (
          <div className="island-chips">
            {timers.map((t) =>
              t.card.kind === 'timer' ? (
                <span key={t.id} className="island-chip">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M12 8v5l3 2M9 2h6M12 4a9 9 0 100 18 9 9 0 000-18z" />
                  </svg>
                  {t.card.label} <b>{clock(t.card.endsAt - now)}</b>
                  <button onClick={() => leave(t.id)} aria-label="Cancelar temporizador">
                    ×
                  </button>
                </span>
              ) : null,
            )}
          </div>
        )}
      </div>
    </div>
  )
}
