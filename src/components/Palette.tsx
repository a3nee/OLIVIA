import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon.tsx'

export interface PaletteItem {
  label: string
  hint?: string
  group?: string
  icon?: IconName
  run: () => void
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** A paleta de comandos: escreve-se uns pedaços do que se quer e Enter faz. */
export function Palette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  const shown = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean)
    return items.filter((i) => words.every((w) => plain(`${i.group ?? ''} ${i.label} ${i.hint ?? ''}`).includes(w))).slice(0, 40)
  }, [items, query])

  useEffect(() => {
    setAt(0)
  }, [query])
  useEffect(() => {
    list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const go = (item: PaletteItem | undefined) => {
    if (!item) return
    onClose()
    item.run()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Paleta de comandos" onMouseDown={(e) => e.stopPropagation()}>
        <label>
          <Icon name="search" />
        <input
          autoFocus
          placeholder="O que queres fazer?"
          aria-label="Procurar um comando"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            else if (e.key === 'ArrowDown') (e.preventDefault(), setAt((i) => Math.min(i + 1, shown.length - 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)))
            else if (e.key === 'Enter') (e.preventDefault(), go(shown[at]))
          }}
        />
        </label>
        <ul ref={list} role="listbox">
          {shown.map((item, i) => (
            <Fragment key={`${item.label}-${i}`}>
              {item.group !== shown[i - 1]?.group && <li className="head" role="presentation">{item.group}</li>}
            <li role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => go(item)}>
              {item.icon && <Icon name={item.icon} />}
              <span>{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
            </li>
            </Fragment>
          ))}
          {!shown.length && <li className="none">Nada com isso.</li>}
        </ul>
        <footer aria-hidden="true">
          <kbd>↑</kbd> <kbd>↓</kbd> escolher <kbd>Enter</kbd> abrir <kbd>Esc</kbd> fechar
        </footer>
      </div>
    </div>
  )
}
