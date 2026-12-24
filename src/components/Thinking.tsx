import { useEffect, useRef, useState } from 'react'
import { step, traceLabel, working, type Working as State } from '../../shared/chatText.ts'
import { Icon } from './Icon.tsx'
import { Markdown } from './Markdown.tsx'

/** Os passos, um por linha; o último fica a pulsar enquanto ela trabalha. */
function Steps({ list, live }: { list: string[]; live?: boolean }) {
  if (!list.length) return null
  // Enquanto trabalha bastam os últimos; na resposta acabada veem-se todos.
  const shown = live ? list.slice(-6) : list
  const before = list.length - shown.length
  return (
    <ul className="steps">
      {before > 0 && <li className="more">{before === 1 ? 'mais 1 passo antes' : `mais ${before} passos antes`}</li>}
      {shown.map((a, i) => (
        <li key={before + i} className={`${live && i === shown.length - 1 ? 'now' : 'done'} ${a.startsWith('✗') ? 'failed' : ''}`}>
          {step(a)}
        </li>
      ))}
    </ul>
  )
}

/** O que ela pensou e fez, numa linha que se abre. */
export function Trace({ thinking, thoughtMs, steps }: { thinking?: string; thoughtMs?: number; steps: string[] }) {
  const [open, setOpen] = useState(false)
  const label = traceLabel(thinking, thoughtMs, steps.length)
  if (!label) return null
  return (
    <div className={open ? 'trace open' : 'trace'}>
      <button className="trace-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        <Icon name="chevron" />
      </button>
      {open && (
        <div className="trace-body">
          {thinking && <Markdown text={thinking} />}
          <Steps list={steps} />
        </div>
      )}
    </div>
  )
}

/** «A pensar… 4 s», com o texto a brilhar, no lugar dos três pontos. */
export function Working({ since, thinking = '', steps = [], ...state }: Omit<State, 'seconds'> & { since: number; thinking?: string; steps?: string[] }) {
  const [, tick] = useState(0)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  // Fechado, só se veem as últimas linhas do que vai pensando.
  useEffect(() => {
    if (!open) box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [thinking, open])

  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000))
  const label = working({ seconds, ...state })
  const time = seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`
  return (
    <div className="working">
      <span className="sr-only" role="status">
        {state.waiting ? 'À espera da tua autorização' : 'A responder'}
      </span>
      <button className="working-head" aria-expanded={open} disabled={!thinking} onClick={() => setOpen(!open)} title={thinking ? 'Ver o que está a pensar' : undefined}>
        <span key={label} className="working-word">
          {label}…
        </span>
        {seconds > 1 && <small>{time}</small>}
        {thinking && <Icon name="chevron" />}
      </button>
      {thinking && (
        <div ref={box} className={open ? 'working-thought open' : 'working-thought'}>
          <Markdown text={thinking} />
        </div>
      )}
      <Steps list={steps} live />
    </div>
  )
}
