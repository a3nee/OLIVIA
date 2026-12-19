import { useState } from 'react'
import { comboOf, resolveShortcuts, SHORTCUTS, validCombo } from '../../shared/shortcuts.ts'
import type { Settings } from '../../shared/types.ts'

/** Os atalhos, com a hipótese de mudar cada um: carrega-se em «Mudar» e depois nas teclas novas. */
export function ShortcutsCard({ settings, save }: { settings: Settings; save: (next: Settings) => void }) {
  const [waiting, setWaiting] = useState('')
  const [problem, setProblem] = useState('')
  const keys = resolveShortcuts(settings.shortcuts)

  const set = (id: string, combo: string | null) => {
    const next = { ...(settings.shortcuts ?? {}) }
    if (combo === null) delete next[id]
    else next[id] = combo
    save({ ...settings, shortcuts: next })
  }

  const listen = (id: string, e: React.KeyboardEvent) => {
    e.preventDefault()
    if (e.key === 'Escape') return setWaiting('')
    const combo = comboOf(e)
    if (!combo) return
    if (!validCombo(combo)) return setProblem('Usa Ctrl ou Alt com uma letra, número ou tecla F.')
    const clash = SHORTCUTS.find((s) => s.id !== id && keys[s.id] === combo)
    if (clash) return setProblem(`${combo} já é «${clash.label}».`)
    setProblem('')
    setWaiting('')
    set(id, combo)
  }

  return (
    <section className="card shortcuts editable">
      {SHORTCUTS.map((s) => (
        <div key={s.id} className="shortcut">
          <button
            className={waiting === s.id ? 'ghost on' : 'ghost'}
            aria-label={`Mudar o atalho de ${s.label}`}
            onClick={() => (setProblem(''), setWaiting(waiting === s.id ? '' : s.id))}
            onKeyDown={waiting === s.id ? (e) => listen(s.id, e) : undefined}
            onBlur={() => waiting === s.id && setWaiting('')}
          >
            <kbd>{waiting === s.id ? 'Carrega nas teclas…' : keys[s.id]}</kbd>
          </button>
          <span>
            {s.label}
            {s.global && <small> · em qualquer programa</small>}
          </span>
          {settings.shortcuts?.[s.id] && (
            <button className="link" onClick={() => set(s.id, null)}>
              repor {s.keys}
            </button>
          )}
        </div>
      ))}
      <div className="shortcut">
        <kbd>Esc</kbd>
        <span>Parar a resposta</span>
      </div>
      {problem && <p className="hint" role="alert">{problem}</p>}
    </section>
  )
}
