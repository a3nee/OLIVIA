/** O centro da ilha: o que se abre ao carregar nela em repouso. Início, relógio, notas e aspeto. */
import { useEffect, useRef, useState } from 'react'
import type { Briefing, Card } from '../shared/types.ts'
import { clockOf, nextOf, timeline, until } from '../shared/daySummary.ts'
import { api } from './api.ts'
import { ACCENTS, getAccent, setAccent } from './accent.ts'
import type { Activity } from './activity.ts'
import { Icon, type IconName } from './components/Icon.tsx'
import { ISLAND_OPTIONS, type IslandConfig } from './islandConfig.ts'
import { sky, SkyIcon } from './sky.tsx'

export type Tab = 'inicio' | 'relogio' | 'notas' | 'aspeto'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'inicio', label: 'Início', icon: 'shapes' },
  { id: 'relogio', label: 'Relógio', icon: 'clock' },
  { id: 'notas', label: 'Notas', icon: 'edit' },
  { id: 'aspeto', label: 'Aspeto', icon: 'sun' },
]

/** O dia, para a cápsula em repouso e o Início. Só pede quando faz falta e o que tem já é velho. */
export function useDay(wanted: boolean) {
  const [day, setDay] = useState<Briefing | null>(null)
  const at = useRef(0)
  useEffect(() => {
    if (!wanted) return
    const load = () => {
      if (Date.now() - at.current < 5 * 60_000) return
      at.current = Date.now()
      api<Briefing>(`briefing?${new URLSearchParams({ local: localStorage.getItem('place') ?? '' })}`).then(setDay, () => (at.current = 0))
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => clearInterval(timer)
  }, [wanted])
  return day
}

const nextToday = (day: Briefing | null, now: number) => {
  const clock = clockOf(new Date(now))
  // O que se pediu há minutos pode já ter passado.
  return day ? nextOf(timeline(day, clock).filter((m) => m.time >= clock)) : undefined
}

/** A cápsula em repouso: as horas, o tempo e o que vem a seguir. */
export function Rest({ day, now, open }: { day: Briefing | null; now: number; open: () => void }) {
  const clock = clockOf(new Date(now))
  const next = nextToday(day, now)
  const h = new Date(now).getHours()
  const minutes = next && (Number(next.time.slice(0, 2)) - h) * 60 + Number(next.time.slice(3, 5)) - new Date(now).getMinutes()
  const soon = minutes !== undefined && minutes <= 15
  return (
    <button className={`isle-rest ${soon ? 'soon' : ''}`} onClick={open} aria-label="Abrir a ilha">
      <img src="/logo.png" alt="" draggable={false} />
      <b>{clock}</b>
      {day?.weather && (
        <span className="isle-rest-sky">
          <SkyIcon icon={sky(day.weather.code, h >= 20 || h < 7).icon} className="card-sky small" />
          {day.weather.now}°
        </span>
      )}
      {next && (
        <span className="isle-rest-next">
          {soon ? until(next.time, clock) : next.time} <i>{next.text}</i>
        </span>
      )}
    </button>
  )
}

/** Música e volume: as teclas de som do Windows. */
function Media() {
  const [on, setOn] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api<{ available: boolean }>('media').then((r) => setOn(r.available), () => setOn(false))
  }, [])
  if (!on) return null
  const press = (command: string) => () => api('media', 'POST', { command }).then(() => setError(''), (e) => setError(e.message))
  const key = (command: string, label: string, path: string) => (
    <button onClick={press(command)} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  )
  return (
    <div className="isle-media" role="group" aria-label="Música e volume">
      {key('anterior', 'Anterior', 'M18 6v12l-9-6zM6 6v12')}
      {key('pausa', 'Tocar ou pausar', 'M5 6v12l8-6zM16 6v12M20 6v12')}
      {key('seguinte', 'Seguinte', 'M6 6v12l9-6zM18 6v12')}
      <hr />
      {key('descer', 'Baixar o som', 'M4 9v6h4l5 4V5L8 9zM17 12h4')}
      {key('subir', 'Subir o som', 'M4 9v6h4l5 4V5L8 9zM17 12h4M19 10v4')}
      {key('silenciar', 'Tirar o som', 'M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4')}
      {error && <small role="alert">{error}</small>}
    </div>
  )
}

/** Escolhe os minutos com a roda do rato, a arrastar ou nos botões. */
function Dial({ minutes, set }: { minutes: number; set: (m: number) => void }) {
  const drag = useRef<{ y: number; from: number } | null>(null)
  const clamp = (m: number) => set(Math.min(180, Math.max(1, m)))
  return (
    <div className="isle-dial">
      <button onClick={() => clamp(minutes - 1)} aria-label="Menos um minuto">
        −
      </button>
      <div
        role="spinbutton"
        aria-label="Minutos"
        aria-valuenow={minutes}
        aria-valuemin={1}
        aria-valuemax={180}
        tabIndex={0}
        title="Usa a roda do rato ou arrasta"
        onWheel={(e) => {
          e.stopPropagation()
          clamp(minutes + (e.deltaY < 0 ? 1 : -1))
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') clamp(minutes + 1)
          if (e.key === 'ArrowDown') clamp(minutes - 1)
        }}
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { y: e.clientY, from: minutes }
        }}
        onPointerMove={(e) => drag.current && clamp(drag.current.from + Math.round((drag.current.y - e.clientY) / 6))}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <strong>{minutes}</strong>
        <small>min</small>
      </div>
      <button onClick={() => clamp(minutes + 1)} aria-label="Mais um minuto">
        +
      </button>
    </div>
  )
}

interface NoteItem {
  id: number
  text: string
  done: boolean
}
const readNotes = (): NoteItem[] => {
  try {
    const list = JSON.parse(localStorage.getItem('ilha-notas') ?? '[]')
    return Array.isArray(list) ? list.filter((n) => typeof n?.text === 'string') : []
  } catch {
    return []
  }
}

function Notes({ draft, setDraft }: { draft: string; setDraft: (text: string) => void }) {
  const [notes, setNotes] = useState(readNotes)
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const save = (next: NoteItem[]) => {
    localStorage.setItem('ilha-notas', JSON.stringify(next))
    setNotes(next)
  }
  const add = () => {
    if (!draft.trim()) return
    save([{ id: Date.now(), text: draft.trim().slice(0, 300), done: false }, ...notes].slice(0, 50))
    setDraft('')
    setMessage('')
  }
  const remind = (at: Date, when: string) => () => {
    if (!draft.trim()) {
      setMessage('Escreve primeiro o que queres lembrar.')
      return
    }
    api('assistant/reminders', 'POST', { text: draft, at: at.toISOString() }).then(
      () => (setDraft(''), setMessage(`Lembrete marcado para ${when}.`)),
      (e) => setMessage(e.message),
    )
  }
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)
  // A janela da ilha não recebe o teclado; só enquanto se escreve.
  const type = () => {
    window.olivia?.overlay?.focus?.(true)
    setTimeout(() => input.current?.focus(), 60)
  }
  return (
    <div className="isle-notes">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} onPointerDown={type} placeholder="Escreve uma nota ou um lembrete" aria-label="Nota ou lembrete" maxLength={300} />
        <button className="primary">Guardar</button>
      </form>
      <div className="isle-row">
        <span>Lembrar</span>
        <button onClick={remind(new Date(Date.now() + 10 * 60_000), 'daqui a 10 min')}>em 10 min</button>
        <button onClick={remind(new Date(Date.now() + 3_600_000), 'daqui a 1 hora')}>em 1 hora</button>
        <button onClick={remind(tomorrow, 'amanhã às 09:00')}>amanhã às 9</button>
      </div>
      {message && (
        <p className="isle-message" role="status">
          {message}
        </p>
      )}
      {notes.length > 0 ? (
        <ul>
          {notes.map((n) => (
            <li key={n.id} className={n.done ? 'done' : ''}>
              <button className="isle-tick" role="checkbox" aria-checked={n.done} aria-label={n.text} onClick={() => save(notes.map((x) => (x.id === n.id ? { ...x, done: !x.done } : x)))}>
                {n.done && <Icon name="check" />}
              </button>
              <span>{n.text}</span>
              <button className="isle-x" aria-label={`Apagar ${n.text}`} onClick={() => save(notes.filter((x) => x.id !== n.id))}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-empty">As notas que guardares ficam aqui.</p>
      )}
    </div>
  )
}

interface Props {
  tab: Tab
  setTab: (tab: Tab) => void
  day: Briefing | null
  now: number
  config: IslandConfig
  setConfig: (key: string, id: string) => void
  begin: (kind: Activity['kind'], minutes: number) => void
  show: (card: Card) => void
  close: () => void
  draft: string
  setDraft: (text: string) => void
}

export function Center({ tab, setTab, day, now, config, setConfig, begin, show, close, draft, setDraft }: Props) {
  const [minutes, setMinutes] = useState(() => Number(localStorage.getItem('ilha-minutos')) || 10)
  const [accent, pickAccent] = useState(getAccent)
  const o = window.olivia?.overlay
  const next = nextToday(day, now)
  const then = (run?: () => void) => () => {
    close()
    run?.()
  }
  const timer = () => {
    localStorage.setItem('ilha-minutos', String(minutes))
    show({ kind: 'timer', label: 'Temporizador', seconds: minutes * 60, endsAt: Date.now() + minutes * 60_000 })
  }
  return (
    <div className="isle-center">
      <nav aria-label="Secções da ilha">
        {TABS.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
      <div className="isle-tab" key={tab}>
        {tab === 'inicio' && (
          <>
            <div className="isle-now">
              <strong>{clockOf(new Date(now))}</strong>
              <p>
                {next ? (
                  <>
                    {next.text}
                    <small>
                      {next.time}, {until(next.time, clockOf(new Date(now)))}
                    </small>
                  </>
                ) : (
                  day && 'Nada marcado até ao fim do dia'
                )}
              </p>
            </div>
            <div className="isle-tiles">
              <button className="primary" onClick={then(o?.listen)}>
                <Icon name="mic" />
                Falar
              </button>
              <button onClick={then(o?.ask)}>
                <Icon name="chat" />
                Perguntar
              </button>
              <button onClick={() => show({ kind: 'briefing' })}>
                <Icon name="sun" />O meu dia
              </button>
              <button onClick={then(() => o?.open?.())}>
                <Icon name="columns" />
                Abrir app
              </button>
            </div>
            <Media />
          </>
        )}
        {tab === 'relogio' && (
          <>
            <Dial minutes={minutes} set={setMinutes} />
            <div className="isle-row middle">
              {[1, 5, 10, 25, 45].map((m) => (
                <button key={m} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
                  {m}
                </button>
              ))}
            </div>
            <div className="isle-tiles">
              <button className="primary" onClick={timer}>
                <Icon name="clock" />
                Temporizador
              </button>
              <button onClick={() => begin('foco', minutes)} title="Alterna trabalho e pausas">
                <Icon name="brain" />
                Foco
              </button>
              <button onClick={() => begin('cronometro', 0)}>
                <Icon name="refresh" />
                Cronómetro
              </button>
              <button onClick={() => begin('respirar', 1)} title="Um minuto a respirar devagar">
                <Icon name="voice" />
                Respirar
              </button>
            </div>
          </>
        )}
        {tab === 'notas' && <Notes draft={draft} setDraft={setDraft} />}
        {tab === 'aspeto' && (
          <div className="isle-look">
            {ISLAND_OPTIONS.filter((x) => x.key !== 'repouso').map((x) => (
              <div key={x.key} role="group" aria-label={x.label}>
                <span>{x.label}</span>
                <div>
                  {x.options.map((v) => (
                    <button key={v.id} aria-pressed={config[x.key] === v.id} onClick={() => setConfig(x.key, v.id)}>
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div role="group" aria-label="Cor">
              <span>Cor</span>
              <div>
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    className="isle-swatch"
                    data-cor={a.id}
                    aria-label={a.label}
                    title={a.label}
                    aria-pressed={accent === a.id}
                    onClick={() => {
                      setAccent(a.id)
                      pickAccent(a.id)
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
