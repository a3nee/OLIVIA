/**
 * A ilha da OLIVIA: o único sítio, no topo do ecrã, onde ela aparece por cima dos outros
 * programas. O logótipo (a ouvir, a pensar, a falar) transforma-se no que houver para mostrar:
 * confirmações, tempo, agenda, temporizadores, notas, avisos, autorizações, imagens e o resumo do dia.
 * Sem nada para mostrar descansa numa cápsula com as horas, que abre o centro (islandCenter.tsx).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../shared/types.ts'
import { BriefingContent } from './Briefing.tsx'
import { advance, start, type Activity } from './activity.ts'
import { Icon } from './components/Icon.tsx'
import { ActivityView } from './islandActivity.tsx'
import { Center, Rest, useDay, type Tab } from './islandCenter.tsx'
import { DURATION, getIslandConfig, useIslandConfig, ZOOM } from './islandConfig.ts'
import { Agenda, Alert, chime, clock, Close, Done, LIFETIME, Note, Permission, Picture, RINGING_FOR, Timer, Weather, type Item } from './islandParts.tsx'

const STATUS: Record<string, string> = { awake: 'Estou a ouvir…', thinking: 'A pensar…', speaking: 'A falar' }
/** Largura da ilha para cada coisa que mostra. */
const WIDTH: Partial<Record<Card['kind'], number>> = { done: 320, timer: 380, briefing: 560, weather: 360, agenda: 380 }
const MAX_ITEMS = 6
let nextId = 1

type View = { key: string; kind: 'voice' } | { key: string; kind: 'item'; item: Item } | { key: string; kind: 'chip' | 'center' | 'activity' | 'rest' }
/** O que está ligado além dos cartões. */
interface Around {
  voice: string
  chosen: number | null
  center: boolean
  activity: boolean
  rest: boolean
}

/** O que se vê agora: autorizações primeiro, depois um temporizador a tocar, o centro, o escolhido nos pontos, o mais recente, a voz, a atividade; por fim o repouso. */
function pick(items: Item[], ringing: Set<number>, { voice, chosen, center, activity, rest }: Around): View | null {
  const alive = items.filter((i) => !i.leaving)
  const choose = (item: Item | undefined): View | null => (item ? { key: `item-${item.id}`, kind: 'item', item } : null)
  return (
    choose(alive.find((i) => i.card.kind === 'permission')) ??
    choose(alive.find((i) => i.card.kind === 'timer' && ringing.has(i.id))) ??
    (center ? { key: 'center', kind: 'center' } : null) ??
    choose(alive.find((i) => i.id === chosen)) ??
    choose([...alive].reverse().find((i) => i.card.kind !== 'timer')) ??
    (voice !== 'off' ? { key: 'voice', kind: 'voice' } : null) ??
    (activity ? { key: 'activity', kind: 'activity' } : null) ??
    (alive.some((i) => i.card.kind === 'timer') ? { key: 'chip', kind: 'chip' } : null) ??
    (rest ? { key: 'rest', kind: 'rest' } : null)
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

/** A janela da ilha não tem o teclado, e o navigator.clipboard exige-o. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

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
  const [config, setConfig] = useIslandConfig()
  const [center, setCenter] = useState(false)
  const [tab, setTab] = useState<Tab>('inicio')
  const [draft, setDraft] = useState('')
  const [activity, setActivity] = useState<Activity | null>(null)
  /** O rato encostou ao topo: mostra o repouso até ele se afastar. */
  const [peek, setPeek] = useState(false)
  const [restWidth, setRestWidth] = useState(120)
  const [pinned, setPinned] = useState<number[]>([])
  const [copied, setCopied] = useState(false)
  const swipe = useRef<number | null>(null)
  const turned = useRef(0)
  const pinned$ = useRef(pinned)
  pinned$.current = pinned
  const center$ = useRef(center)
  center$.current = center
  const draft$ = useRef(draft)
  draft$.current = draft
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

  const closeCenter = () => {
    setCenter(false)
    window.olivia?.overlay?.focus?.(false)
  }
  const begin = (kind: Activity['kind'], minutes: number) => {
    setActivity(start(kind, Date.now(), minutes))
    setNow(Date.now())
    closeCenter()
  }

  /** Um cartão novo, vindo da OLIVIA ou dos botões da própria ilha. */
  const receive = (card: Card) => {
    if (card.kind === 'dismiss') {
      for (const i of items$.current) if (i.card.kind === 'permission' && i.card.id === card.id) leave(i.id)
      return
    }
    if (card.kind === 'timers-cancel') {
      for (const i of items$.current) if (i.card.kind === 'timer') leave(i.id)
      return
    }
    if (card.kind === 'center') {
      if (center$.current) closeCenter()
      else setCenter(true)
      return
    }
    if (card.kind === 'activity') {
      if (card.activity === 'parar') setActivity(null)
      else begin(card.activity, card.minutes)
      return
    }
    if (card.kind === 'alert' || card.kind === 'permission') chime()
    // O que acabou de chegar passa à frente, menos de quem está a meio de escrever uma nota.
    setChosen(null)
    if (!draft$.current.trim()) closeCenter()
    setNow(Date.now())
    setItems((list) => {
      // O mesmo tipo substitui o anterior, menos os que se juntam (temporizadores, avisos, autorizações).
      const stacks = ['timer', 'alert', 'permission'].includes(card.kind)
      const left = LIFETIME[card.kind] * DURATION[getIslandConfig().duracao]
      const next = [...list.filter((i) => i.leaving || stacks || i.card.kind !== card.kind), { id: nextId++, card, left, leaving: false }]
      while (next.filter((i) => !i.leaving).length > MAX_ITEMS) {
        const old = next.findIndex((i) => !i.leaving && i.card.kind !== 'timer' && i.card.kind !== 'permission')
        next.splice(old === -1 ? 0 : old, 1)
      }
      return next
    })
  }
  const receive$ = useRef(receive)
  receive$.current = receive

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
      o?.onCard?.((card) => receive$.current(card)),
    ]
    return () => offs.forEach((off) => off?.())
  }, [])

  // O relógio: conta os temporizadores e o tempo de cada coisa (parado com o rato por cima).
  const counting = items.length > 0 || activity !== null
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
          return hovered.current || center$.current || pinned$.current.includes(i.id) ? i : { ...i, left: i.left - step }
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

  // A atividade passa de fase sozinha; o fim de cada fase toca.
  useEffect(() => {
    if (!activity) return
    const next = advance(activity, now)
    if (next === activity) return
    chime()
    setActivity(next)
  }, [now, activity])

  // Em repouso ou no centro basta acertar as horas de vez em quando.
  const rest = config.repouso === 'sempre' || peek
  useEffect(() => {
    if (!rest && !center) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [rest, center])
  const day = useDay(rest || center)

  useEffect(() => window.olivia?.overlay?.onPeek?.(() => setPeek(true)), [])
  useEffect(() => {
    if (!peek || over) return
    const timer = setTimeout(() => setPeek(false), 1200)
    return () => clearTimeout(timer)
  }, [peek, over])
  // O centro fecha-se quando o rato se afasta, a não ser que haja texto por guardar.
  const typing = Boolean(draft.trim())
  useEffect(() => {
    if (!center || over || typing) return
    const timer = setTimeout(closeCenter, 5000)
    return () => clearTimeout(timer)
  }, [center, over, typing])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeCenter()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const { dataset } = document.documentElement
    dataset.fundo = config.fundo
    dataset.forma = config.forma
    dataset.posicao = config.posicao
    window.olivia?.overlay?.setup?.({ position: config.posicao, edge: config.repouso === 'topo' })
  }, [config])

  const view = pick(items, ringing.current, { voice: voice.state, chosen, center, activity: activity !== null, rest })
  // Ao sair continua a mostrar o que tinha, enquanto sobe.
  const shown = useRef<View | null>(null)
  if (view) shown.current = view
  const current = view ?? shown.current
  const visible = Boolean(view)

  const resting = view?.kind === 'rest'
  useEffect(() => window.olivia?.overlay?.visible?.(visible, resting), [visible, resting])
  // O rato entrou ou saiu da ilha.
  useEffect(
    () =>
      window.olivia?.overlay?.onOver?.((inside) => {
        hovered.current = inside
        setOver(inside)
      }),
    [],
  )
  // Diz onde está sempre que muda de tamanho, de sítio, ou acaba de entrar.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const tell = () => {
      const { x, y, width, height } = el.getBoundingClientRect()
      window.olivia?.overlay?.area?.({ x, y, width, height })
    }
    tell()
    const observer = new ResizeObserver(tell)
    observer.observe(el)
    el.addEventListener('animationend', tell)
    return () => {
      observer.disconnect()
      el.removeEventListener('animationend', tell)
    }
  }, [visible, config])

  // A altura acompanha o conteúdo, com transição.
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const measure = () => {
      setHeight(el.offsetHeight)
      const pill = el.querySelector<HTMLElement>('.isle-rest')
      if (pill) setRestWidth(pill.offsetWidth + 18)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    // A cápsula em repouso alarga quando chega o tempo ou a agenda, sem mudar a altura.
    const pill = el.querySelector('.isle-rest')
    if (pill) observer.observe(pill)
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
        : current?.kind === 'rest'
          ? restWidth
          : current?.kind === 'center'
            ? 480
            : current?.kind === 'activity'
              ? activity?.kind === 'respirar'
                ? 260
                : over
                  ? 460
                  : 260
              : (WIDTH[item?.card.kind ?? 'note'] ?? 420)
  // Os cartões à espera, para os pontos do cabeçalho.
  const waiting = items.filter((i) => !i.leaving && i.card.kind !== 'timer' && i.card.kind !== 'done')
  const isPinned = item !== undefined && pinned.includes(item.id)
  const life = item && !isPinned && Number.isFinite(item.left) && item.card.kind !== 'timer' ? Math.max(0, item.left / (LIFETIME[item.card.kind] * DURATION[config.duracao])) : null

  /** A roda do rato: muda de cartão, ou acerta o temporizador. */
  const wheel = (e: React.WheelEvent) => {
    const up = e.deltaY < 0
    if (current?.kind === 'chip' && up && timers.length === 1) return extend(timers[0].id)
    if (!item || item.card.kind === 'permission' || waiting.length < 2 || (e.target as Element).closest('.card-note, .card-alert-text')) return
    if (Date.now() - turned.current < 250) return
    turned.current = Date.now()
    const at = waiting.findIndex((w) => w.id === item.id)
    setChosen(waiting[(at + (up ? -1 : 1) + waiting.length) % waiting.length].id)
  }
  /** Uma autorização tem de ser respondida, e o que está a contar não se perde com um gesto. */
  const flick = () => {
    if (center) closeCenter()
    else if (item && item.card.kind !== 'permission' && item.card.kind !== 'timer') leave(item.id)
    else if (resting) setPeek(false)
  }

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
    if (current.kind === 'rest') return <Rest day={day} now={now} open={() => setCenter(true)} />
    if (current.kind === 'activity') return activity && <ActivityView activity={activity} now={now} set={(next) => (setNow(Date.now()), setActivity(next))} />
    if (current.kind === 'center')
      return (
        <>
          <Center tab={tab} setTab={setTab} day={day} now={now} config={config} setConfig={setConfig} begin={begin} show={receive} close={closeCenter} draft={draft} setDraft={setDraft} />
          <span className="isle-center-close">
            <Close onClick={closeCenter} life={null} />
          </span>
        </>
      )
    if (current.kind === 'chip')
      return timers.map((t) => t.card.kind === 'timer' && <Timer key={t.id} card={t.card} now={now} extend={() => extend(t.id)} stop={() => leave(t.id)} />)
    if (current.kind !== 'item') return null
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
          {card.kind === 'note' && (
            <button
              className="isle-tool"
              aria-label="Copiar"
              title="Copiar"
              onClick={() =>
                void copyText(card.text).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                })
              }
            >
              <Icon name={copied ? 'check' : 'copy'} />
            </button>
          )}
          {Number.isFinite(LIFETIME[card.kind]) && (
            <button
              className="isle-tool"
              aria-label="Fixar"
              title={isPinned ? 'Deixar de fixar' : 'Fixar: não desaparece sozinho'}
              aria-pressed={isPinned}
              onClick={(e) => {
                e.stopPropagation()
                setPinned((list) => (isPinned ? list.filter((x) => x !== id) : [...list, id]))
              }}
            >
              <Icon name="pin" />
            </button>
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
      className={`island ${visible ? 'in' : 'out'} ${silent ? 'silent' : ''} ${voice.state} ${item && item.card.kind !== 'done' && item.card.kind !== 'timer' ? 'open' : ''} ${current?.kind === 'center' ? 'open' : ''} ${current?.kind === 'rest' ? 'rest' : ''}`}
      style={{ width, height: height || undefined, zoom: ZOOM[config.tamanho] }}
      onWheel={wheel}
      onPointerDown={(e) => (swipe.current = (e.target as Element).closest('input, .card-note, .card-detail, ul') ? null : e.clientY)}
      onPointerMove={(e) => {
        // Arrastar para cima manda-a embora.
        if (swipe.current === null || e.buttons === 0) return
        const moved = e.clientY - swipe.current
        // Só a partir daqui é um gesto; antes, os botões recebem o clique.
        if (moved < -5) root.current!.setPointerCapture(e.pointerId)
        root.current!.style.translate = `0 ${Math.min(0, moved)}px`
      }}
      onPointerUp={(e) => {
        const gone = swipe.current !== null && e.clientY - swipe.current < -16
        swipe.current = null
        root.current!.style.translate = ''
        if (gone) flick()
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
