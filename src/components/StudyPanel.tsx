import { useEffect, useRef, useState } from 'react'
import { studyPrompt, type StudyRequest } from '../../shared/study.ts'
import type { Attachment, StudySet } from '../../shared/types.ts'
import { api } from '../api.ts'
import { readAttachment } from '../attach.ts'
import { progressOf, Study } from '../study.ts'
import { Flashcards } from './Flashcards.tsx'
import { Icon } from './Icon.tsx'
import { Quiz } from './Quiz.tsx'

const LEVELS = ['fácil', 'média', 'difícil']

interface Props {
  /** Manda o pedido para uma conversa nova, ou para a do questionário. */
  onSend: (text: string, files: Attachment[], conversationId?: string) => void
  onOpen: (conversationId: string) => void
  onError: (message: string) => void
}

/** Estudar: diz-se a disciplina e a matéria, e faz-se um questionário ou cartões. */
export function StudyPanel({ onSend, onOpen, onError }: Props) {
  const [sets, setSets] = useState<StudySet[]>([])
  const [open, setOpen] = useState<StudySet | null>(null)
  const [kind, setKind] = useState<StudyRequest['kind']>('teste')
  const [subject, setSubject] = useState('')
  const [year, setYear] = useState(() => localStorage.getItem('ano') ?? '')
  const [matter, setMatter] = useState('')
  const [count, setCount] = useState(10)
  const [level, setLevel] = useState('média')
  const [written, setWritten] = useState(true)
  const [files, setFiles] = useState<Attachment[]>([])
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api<StudySet[]>('study').then(setSets, (e) => onError(e.message))
  }, [])

  const attach = async (list: File[]) => {
    onError('')
    setReading(true)
    for (const file of list) {
      try {
        const read = await readAttachment(file, onError)
        setFiles((f) => [...f, read])
      } catch (e) {
        onError((e as Error).message)
      }
    }
    setReading(false)
  }

  const ready = Boolean(subject.trim() || matter.trim() || files.length)
  const create = () => {
    localStorage.setItem('ano', year.trim())
    onSend(studyPrompt({ kind, subject, year, matter, count, level, written, files: files.length }), files)
  }

  if (open)
    return (
      <>
        <header className="bar">
          <button className="ghost" onClick={() => setOpen(null)}>
            <Icon name="back" /> Estudar
          </button>
          <strong>{open.title}</strong>
          <button className="ghost" onClick={() => onOpen(open.conversationId)}>
            Ver conversa
          </button>
        </header>
        <div className="panel study">
          <Study.Provider value={{ ask: (text) => onSend(text, [], open.conversationId), keep: true, live: false }}>
            {open.kind === 'teste' ? <Quiz source={open.source} /> : <Flashcards source={open.source} />}
          </Study.Provider>
        </div>
      </>
    )

  return (
    <>
      <header className="bar">
        <strong>Estudar</strong>
      </header>
      <div className="panel study" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), void attach([...e.dataTransfer.files]))}>
        <h2>O que vais estudar?</h2>
        <form
          className="study-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !reading) create()
          }}
        >
          <div className="segments" role="group" aria-label="O que fazer">
            <button type="button" aria-pressed={kind === 'teste'} onClick={() => setKind('teste')}>
              Questionário
            </button>
            <button type="button" aria-pressed={kind === 'cartoes'} onClick={() => setKind('cartoes')}>
              Cartões
            </button>
          </div>
          <div className="study-two">
            <label>
              Disciplina e tema
              <input autoFocus value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Biologia: fotossíntese" />
            </label>
            <label>
              Ano
              <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="10.º ano" />
            </label>
          </div>
          <label>
            Matéria
            <textarea rows={5} value={matter} onChange={(e) => setMatter(e.target.value)} placeholder="Cola aqui os apontamentos ou escreve o que vai sair no teste." />
          </label>
          <div className="study-files">
            <button type="button" onClick={() => input.current?.click()} disabled={reading}>
              <Icon name="clip" /> {reading ? 'A ler…' : 'Juntar ficheiros'}
            </button>
            {!files.length && <small>Fotografias do manual, PDF, Word ou texto.</small>}
            {files.map((f, i) => (
              <button type="button" key={i} className="chip" title="Remover" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                {f.image ? <img src={f.image} alt="" /> : <Icon name="clip" />} {f.name} <Icon name="x" />
              </button>
            ))}
            <input
              ref={input}
              type="file"
              multiple
              hidden
              accept="image/*,.pdf,.docx,.txt,.md,.csv"
              onChange={(e) => {
                if (e.target.files) void attach([...e.target.files])
                e.target.value = ''
              }}
            />
          </div>
          <div className="study-options">
            <Choice label={kind === 'teste' ? 'Perguntas' : 'Cartões'} options={[5, 10, 15, 20]} value={count} onChange={setCount} />
            <Choice label="Dificuldade" options={LEVELS} value={level} onChange={setLevel} />
            {kind === 'teste' && (
              <label className="check">
                <input type="checkbox" checked={written} onChange={(e) => setWritten(e.target.checked)} /> Com respostas escritas
              </label>
            )}
          </div>
          <div className="row">
            <button className="primary" disabled={!ready || reading}>
              {kind === 'teste' ? 'Criar questionário' : 'Criar cartões'}
            </button>
            {!ready && <small>Diz a disciplina ou junta a matéria.</small>}
          </div>
        </form>

        {sets.length > 0 && (
          <>
            <h3>Para voltar a estudar</h3>
            <ul className="study-list">
              {sets.map((s) => {
                const score = progressOf(s.source)?.score
                return (
                  <li key={s.id}>
                    <button onClick={() => setOpen(s)}>
                      <Icon name={s.kind === 'teste' ? 'check' : 'columns'} />
                      <span>
                        <b>{s.title}</b>
                        <small>
                          {s.count} {s.kind === 'teste' ? (s.count === 1 ? 'pergunta' : 'perguntas') : s.count === 1 ? 'cartão' : 'cartões'} · {new Date(s.createdAt).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}
                        </small>
                      </span>
                      <small className={score ? 'score' : undefined}>{score ? `${score[0]} de ${score[1]}` : 'Por fazer'}</small>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </>
  )
}

function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="study-choice">
      <span>{label}</span>
      <div className="segments" role="group" aria-label={label}>
        {options.map((o) => (
          <button type="button" key={o} aria-pressed={o === value} onClick={() => onChange(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}
