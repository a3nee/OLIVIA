import { useCallback, useEffect, useState } from 'react'
import type { Health, LogEntry, WeekUsage } from '../../shared/types.ts'
import { api } from '../api.ts'

const SOURCES: Record<string, string> = { app: 'Tu', routine: 'Rotina', watch: 'Vigia', phone: 'Telemóvel', voice: 'Voz' }
const day = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Weeks({ weeks }: { weeks: WeekUsage[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.prompts))
  const W = 520
  const H = 140
  const gap = 10
  const bar = (W - gap * (weeks.length - 1)) / weeks.length
  const total = weeks.reduce((n, w) => n + w.prompts, 0)
  return (
    <figure className="weeks">
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={`Pedidos por semana nas últimas ${weeks.length} semanas: ${total} no total`}>
        {weeks.map((w, i) => {
          const h = Math.max(w.prompts ? 3 : 0, Math.round((w.prompts / max) * (H - 18)))
          const x = i * (bar + gap)
          return (
            <g key={w.start}>
              <rect x={x} y={H - h} width={bar} height={h} rx={4} className={i === weeks.length - 1 ? 'now' : ''}>
                <title>{`Semana de ${day.format(w.start)}: ${w.prompts} pedidos, ${w.actions} ações`}</title>
              </rect>
              {w.prompts > 0 && (
                <text x={x + bar / 2} y={H - h - 5} textAnchor="middle">
                  {w.prompts}
                </text>
              )}
              <text x={x + bar / 2} y={H + 15} textAnchor="middle" className="axis">
                {day.format(w.start)}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption>Pedidos que fizeste à OLIVIA em cada semana (início na segunda-feira).</figcaption>
    </figure>
  )
}

/** O que a OLIVIA tem feito: estado dos fornecedores, uso por semana e o registo das ações. */
export function ActivityCard({ onError }: { onError: (message: string) => void }) {
  const [health, setHealth] = useState<Health[] | null>(null)
  const [weeks, setWeeks] = useState<WeekUsage[] | null>(null)
  const [log, setLog] = useState<LogEntry[] | null>(null)
  const [reads, setReads] = useState(false)

  const check = useCallback(() => {
    setHealth(null)
    api<Health[]>('health').then(setHealth, (e) => onError(e.message))
  }, [onError])

  useEffect(() => {
    check()
    api<WeekUsage[]>('history').then(setWeeks, (e) => onError(e.message))
    api<LogEntry[]>('log').then(setLog, (e) => onError(e.message))
  }, [check, onError])

  const shown = (log ?? []).filter((e) => reads || !e.read)

  return (
    <>
      <h3>Fornecedores</h3>
      <section className="card">
        <small className="hint">Verde: pronto. Amarelo: funciona, mas repara. Vermelho: não vai funcionar.</small>
        {health === null && <p className="hint">A verificar…</p>}
        {health?.length === 0 && <p className="hint">Não há nenhum fornecedor ligado.</p>}
        {health?.map((h) => (
          <div key={h.id} className="setting">
            <span className="health">
              <i className={`dot ${h.state}`} aria-hidden="true" />
              <b>{h.name}</b>
              <small>{h.note}</small>
            </span>
          </div>
        ))}
        <div className="row">
          <button onClick={check}>Verificar outra vez</button>
        </div>
      </section>

      <h3>Uso por semana</h3>
      <section className="card">{weeks ? <Weeks weeks={weeks} /> : <p className="hint">A carregar…</p>}</section>

      <h3>O que a OLIVIA fez</h3>
      <section className="card">
        <label className="check">
          <input type="checkbox" checked={reads} onChange={(e) => setReads(e.target.checked)} />
          Mostrar também o que só leu ou consultou
        </label>
        {log === null && <p className="hint">A carregar…</p>}
        {log && !shown.length && <p className="hint">Ainda não fez nada que mude alguma coisa.</p>}
        <ul className="actionlog">
          {shown.slice(0, 60).map((e, i) => (
            <li key={`${e.at}-${i}`} className={e.ok ? '' : 'failed'}>
              <time>{time.format(e.at)}</time>
              <b>{e.name}</b>
              <small>
                {SOURCES[e.source] ?? e.source}
                {e.ok ? '' : ' · não correu'}
              </small>
              <code>{e.detail === '{}' ? '' : e.detail}</code>
            </li>
          ))}
        </ul>
        {log && log.length > 0 && (
          <div className="row">
            <button
              onClick={() =>
                api('log', 'DELETE').then(
                  () => setLog([]),
                  (e) => onError(e.message),
                )
              }
            >
              Limpar o registo
            </button>
          </div>
        )}
      </section>
    </>
  )
}
