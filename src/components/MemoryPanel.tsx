import { useEffect, useState } from 'react'
import type { MemoryNote } from '../../shared/types.ts'
import { api } from '../api.ts'

export function MemoryPanel({ onError }: { onError: (message: string) => void }) {
  const [notes, setNotes] = useState<MemoryNote[]>([])
  const [saved, setSaved] = useState('')

  useEffect(() => {
    api<MemoryNote[]>('memory').then(setNotes, (e) => onError(e.message))
  }, [])

  const save = async (note: MemoryNote) => {
    try {
      await api('memory', 'PUT', note)
      setSaved(note.name)
      setTimeout(() => setSaved(''), 2000)
    } catch (e) {
      onError((e as Error).message)
    }
  }

  const FACT = /^- (\d{4}-\d{2}-\d{2}) — (.+)$/
  const learned = notes
    .flatMap((n) => n.content.split(/\r?\n/).map((line) => ({ note: n.name, line, match: FACT.exec(line) })))
    .filter((f) => f.match)
    .sort((a, b) => b.match![1].localeCompare(a.match![1]))
    .slice(0, 12)

  const forget = async (note: string, line: string) => {
    const target = notes.find((n) => n.name === note)
    if (!target) return
    const next = { ...target, content: target.content.split(/\r?\n/).filter((l) => l !== line).join('\n') }
    await save(next)
    setNotes(notes.map((n) => (n.name === note ? next : n)))
  }

  return (
    <>
      <header className="bar">
        <strong>Memória</strong>
      </header>
      <div className="panel">
        <h2>Memória</h2>
        <p className="hint">
          É isto que a OLIVIA sabe sobre ti. As notas vivem no teu Obsidian; o que apagares aqui deixa de ser enviado aos
          modelos.
        </p>
        {learned.length > 0 && (
          <section className="card learned">
            <strong>O que aprendi recentemente</strong>
            {learned.map((f) => (
              <div key={`${f.note}-${f.line}`} className="setting">
                <span>
                  {f.match![2]}
                  <small>
                    {f.match![1]} · {f.note.replace(/\.md$/, '').split('/').at(-1)}
                  </small>
                </span>
                <button onClick={() => forget(f.note, f.line)}>Esquecer</button>
              </div>
            ))}
          </section>
        )}
        {notes.map((note, i) => (
          <section key={note.name} className="card">
            <strong>{note.name.replace(/\.md$/, '')}</strong>
            <textarea
              rows={Math.min(18, Math.max(4, note.content.split('\n').length + 1))}
              value={note.content}
              onChange={(e) => setNotes(notes.map((n, j) => (i === j ? { ...n, content: e.target.value } : n)))}
            />
            <div className="row">
              <button className="primary" onClick={() => save(note)}>
                Guardar
              </button>
              {saved === note.name && <span className="hint">Guardado.</span>}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
