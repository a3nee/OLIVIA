import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProviderUsage, UsageWindow } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Icon } from './Icon.tsx'

function resets(at: number): string {
  const minutes = Math.round((at - Date.now()) / 60_000)
  if (minutes <= 0) return 'A repor agora'
  const date = new Date(at)
  const time = date.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
  const today = new Date().toDateString() === date.toDateString()
  const day = today ? '' : ` ${date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'short' })}`
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  const left = d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`
  return `Repõe${day} às ${time} · faltam ${left}`
}

const level = (percent: number) => (percent >= 90 ? 'high' : percent >= 70 ? 'warn' : '')

function Ring({ percent }: { percent: number | null }) {
  const length = 2 * Math.PI * 9
  return (
    <svg className={`ring ${level(percent ?? 0)}`} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      {percent !== null && percent > 0 && (
        <circle className="used" cx="12" cy="12" r="9" strokeDasharray={`${(Math.min(percent, 100) / 100) * length} ${length}`} transform="rotate(-90 12 12)" />
      )}
    </svg>
  )
}

function Bar({ window: w }: { window: UsageWindow }) {
  return (
    <div className="limit">
      <div>
        <span>{w.label}</span>
        <b>{w.percent}%</b>
      </div>
      <div className="track" role="progressbar" aria-label={w.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={w.percent}>
        <i className={level(w.percent)} style={{ width: `${Math.min(w.percent, 100)}%` }} />
      </div>
      {w.resetsAt && <small>{resets(w.resetsAt)}</small>}
    </div>
  )
}

/** A rodinha do rodapé: enche com o uso semanal e, ao clicar, mostra todos os limites. */
export function UsageButton() {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<ProviderUsage[] | null>(null)
  const [loading, setLoading] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const load = useCallback((fresh = false) => {
    setLoading(true)
    api<ProviderUsage[]>(fresh ? 'usage/fresh' : 'usage')
      .then(setList, () => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(load, 5 * 60_000)
    return () => clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!open) return
    load()
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open, load])

  const windows = list?.flatMap((p) => p.windows) ?? []
  const main = windows.find((w) => w.weekly) ?? windows[0]
  const label = main ? `Utilização: ${main.percent}% (${main.label.toLowerCase()})` : 'Utilização das IAs'

  return (
    <div className="usage" ref={box}>
      <button className={open ? 'active' : ''} onClick={() => setOpen(!open)} title={label} aria-label={label} aria-expanded={open}>
        <Ring percent={main?.percent ?? null} />
      </button>
      {open && (
        <div className="usage-panel" role="dialog" aria-label="Utilização das IAs">
          <header>
            <strong>Utilização</strong>
            <button className={loading ? 'checking' : ''} onClick={() => load(true)} title="Atualizar" aria-label="Atualizar utilização">
              <Icon name="refresh" />
            </button>
          </header>
          {!list && <p className="hint">A perguntar ao Claude e ao ChatGPT…</p>}
          {list?.length === 0 && <p className="hint">Ativa o Claude ou o ChatGPT nas Definições para ver aqui os limites.</p>}
          {list?.map((p) => (
            <section key={p.id}>
              <h4>{p.name}</h4>
              {p.error && <p className="hint">{p.error}</p>}
              {p.windows.map((w) => (
                <Bar key={w.label} window={w} />
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
