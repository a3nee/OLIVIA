import { useEffect, useRef, useState, type RefObject } from 'react'
import { occurrences } from '../../shared/chatText.ts'
import { Icon } from './Icon.tsx'

/** Procura dentro da conversa aberta, sem mexer no texto: só o pinta. */
export function Find({ root, version, onMove, onClose }: { root: RefObject<HTMLDivElement | null>; version: number; onMove: () => void; onClose: () => void }) {
  const [term, setTerm] = useState('')
  const [ranges, setRanges] = useState<Range[]>([])
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const found: Range[] = []
    for (const part of root.current?.querySelectorAll('.bubble, article.assistant > .answer') ?? []) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        for (const start of occurrences(node.data, term)) {
          const range = new Range()
          range.setStart(node, start)
          range.setEnd(node, start + term.trim().length)
          found.push(range)
        }
      }
    }
    setRanges(found)
    // Começa pelo fim: o que se procura costuma ser recente.
    setAt(Math.max(0, found.length - 1))
  }, [term, version, root])

  useEffect(() => {
    if (!('highlights' in CSS)) return
    CSS.highlights.set('find', new Highlight(...ranges))
    const now = ranges[at]
    if (now) {
      const current = new Highlight(now)
      current.priority = 1
      CSS.highlights.set('find-now', current)
      onMove()
      now.startContainer.parentElement?.scrollIntoView({ block: 'center' })
    }
    return () => {
      CSS.highlights.delete('find')
      CSS.highlights.delete('find-now')
    }
  }, [ranges, at])

  const move = (by: number) => ranges.length && setAt((at + by + ranges.length) % ranges.length)

  return (
    <div className="find" role="search" aria-label="Procurar nesta conversa">
      <Icon name="search" />
      <input
        ref={input}
        autoFocus
        value={term}
        placeholder="Procurar nesta conversa"
        aria-label="Procurar nesta conversa"
        onChange={(e) => setTerm(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') move(e.shiftKey ? 1 : -1)
          if (e.key === 'Escape') {
            // O Esc fecha a procura, não para a resposta em curso.
            e.nativeEvent.stopImmediatePropagation()
            onClose()
          }
        }}
      />
      <small aria-live="polite">{term.trim() ? (ranges.length ? `${at + 1} de ${ranges.length}` : 'Nada') : ''}</small>
      <button className="ghost flip" disabled={!ranges.length} onClick={() => move(-1)} title="Anterior (Enter)" aria-label="Anterior">
        <Icon name="chevron" />
      </button>
      <button className="ghost" disabled={!ranges.length} onClick={() => move(1)} title="Seguinte (Shift+Enter)" aria-label="Seguinte">
        <Icon name="chevron" />
      </button>
      <button className="ghost" onClick={onClose} title="Fechar (Esc)" aria-label="Fechar a procura">
        <Icon name="x" />
      </button>
    </div>
  )
}
