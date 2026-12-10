import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export interface Option {
  value: string
  label: string
  hint?: string
  group?: string
}

interface Props {
  value: string
  options: Option[]
  onChange: (value: string) => void
  title: string
  placeholder?: ReactNode
  /** Botão só com ícone. */
  bare?: boolean
  /** Para que lado o menu cresce. */
  align?: 'left' | 'right'
}

export function Dropdown({ value, options, onChange, title, placeholder, bare, align = 'right' }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    // Fase de captura: o Esc fecha o menu sem parar a resposta em curso.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])

  const selected = options.find((o) => o.value === value)
  return (
    <div className="dropdown" ref={root}>
      <button type="button" className="ghost" title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        {selected?.label ?? placeholder}
        {!bare && <Icon name="chevron" />}
      </button>
      {open && (
        <div className={`menu ${align}`} role="listbox" aria-label={title}>
          {options.map((o, i) => (
            <div key={o.value}>
              {o.group && o.group !== options[i - 1]?.group && <h5>{o.group}</h5>}
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
              >
                <span>
                  {o.label}
                  {o.hint && <small>{o.hint}</small>}
                </span>
                {o.value === value && <Icon name="check" />}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
