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

  return (
    <>
      <header className="bar">
        <strong>Memória</strong>
      </header>
      <div className="panel">
        <p className="hint">
          É isto que a OLIVIA sabe sobre ti. As notas vivem no teu Obsidian; o que apagares aqui deixa de ser enviado aos
          modelos.
        </p>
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
