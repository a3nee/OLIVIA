import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, dateOf, dayEntries, dayOff, DAYS, daysBetween, inDays, keyOf, KINDS, mondayOf, upcoming, type Entry } from '../../shared/agenda.ts'
import { clockOf } from '../../shared/daySummary.ts'
import type { Agenda as Data, AgendaItem, Attachment, Lesson } from '../../shared/types.ts'
import { api } from '../api.ts'
import { readAttachment } from '../attach.ts'
import { Icon } from './Icon.tsx'

interface Props {
  /** Manda o horário para uma conversa nova, onde a OLIVIA o lê. */
  onSend: (text: string, files: Attachment[]) => void
  /** Abre uma conversa nova com este pedido já escrito. */
  onAsk: (text: string) => void
  /** Alguma coisa mudou: o dia, por cima, tem de se atualizar. */
  onChange: () => void
  onError: (message: string) => void
}

const SEND = 'Este é o meu horário da escola. Lê-o e guarda todas as aulas na minha agenda.'
const short = (key: string) => dateOf(key).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace('.', '')
const range = (e: { start: string; end: string }) => (e.end ? `${e.start}–${e.end}` : e.start)

type Edit = { type: 'item'; item: AgendaItem } | { type: 'lesson'; lesson: Lesson } | { type: 'new' } | { type: 'breaks' } | null

/** A agenda, no ecrã Hoje: os próximos testes, a semana com as aulas, e o que é preciso para mudar isto tudo. */
export function Agenda({ onSend, onAsk, onChange, onError }: Props) {
  const [data, setData] = useState<Data | null>(null)
  const [now, setNow] = useState(() => new Date())
  const today = keyOf(now)
  // Ao sábado e ao domingo o que interessa é a semana que vem.
  const [monday, setMonday] = useState(() => mondayOf(addDays(today, [0, 6].includes(now.getDay()) ? 2 : 0)))
  const [edit, setEdit] = useState<Edit>(null)
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    api<Data>(`agenda?${new URLSearchParams({ de: monday, ate: addDays(monday, 6) })}`).then(setData, (e) => onError(e.message))
  }, [monday])
  useEffect(load, [load])
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const change = (path: string, method: string, body?: unknown) =>
    api(`agenda/${path}`, method, body).then(
      () => (onError(''), setEdit(null), load(), onChange(), true),
      (e) => (onError(e.message), false),
    )

  const send = async (files: File[]) => {
    if (!files.length) return
    onError('')
    setReading(true)
    try {
      onSend(SEND, await Promise.all(files.map((f) => readAttachment(f, onError))))
    } catch (e) {
      onError((e as Error).message)
      setReading(false)
    }
  }

  const exams = data ? upcoming(data.items, today) : []
  const google = (key: string): Entry[] =>
    (data?.google ?? []).filter((e) => e.date === key).map((e, i) => ({ id: `g${i}`, kind: 'evento', start: e.start === null ? '' : clockOf(new Date(e.start)), end: '', title: e.title, place: e.place }))
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((key) => ({
    key,
    off: data ? dayOff(data, key) : '',
    entries: data ? [...dayEntries(data, key), ...google(key)].sort((a, b) => a.start.localeCompare(b.start)) : [],
  }))
  // O fim de semana só aparece quando tem alguma coisa.
  const shown = week.filter((d, i) => i < 5 || d.entries.length)
  const clock = clockOf(now)

  const open = (e: Entry) => {
    const lesson = data?.lessons.find((l) => l.id === e.id)
    const item = data?.items.find((i) => i.id === e.id)
    setEdit(lesson ? { type: 'lesson', lesson } : item ? { type: 'item', item } : null)
  }

  return (
 <div className="agenda" aria-label="Agenda" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), void send([...e.dataTransfer.files]))}>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Ficheiro do horário"
          accept="image/*,.pdf,.docx,.txt,.csv"
          onChange={(e) => {
            void send([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        {data && !data.lessons.length && (
          <section className="ag-start">
            <div>
              <h3>Envia o teu horário</h3>
              <p>Basta a imagem. A OLIVIA lê as aulas, mostra-te a lista para confirmares e guarda-as aqui.</p>
            </div>
            <button className="primary" disabled={reading} onClick={() => input.current?.click()}>
              <Icon name="clip" /> {reading ? 'A ler…' : 'Escolher imagem'}
            </button>
          </section>
        )}

        {exams.length > 0 && (
          <section>
            <h3>Testes e trabalhos</h3>
            <ul className="ag-exams">
              {exams.map((i) => {
                const days = daysBetween(today, i.date)
                return (
                  <li key={i.id} className={days <= 1 ? 'soon' : ''}>
                    <button className="ag-exam" onClick={() => setEdit({ type: 'item', item: i })} title="Mudar">
                      <em>{inDays(days)}</em>
                      <b>{i.title}</b>
                      <small>
                        {dateOf(i.date).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}
                        {i.start && ` às ${i.start}`}
                        {i.place && ` · ${i.place}`}
                      </small>
                    </button>
                    {i.kind === 'teste' && (
                      <button className="ghost" onClick={() => onAsk(`Faz-me um questionário para o ${i.title.replace(/^Teste/, 'teste')} de dia ${short(i.date)}. A matéria é: `)}>
                        <Icon name="book" /> Estudar
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section>
          <div className="ag-head">
            <h3>
              {short(monday)} a {short(addDays(monday, 6))}
            </h3>
            {monday !== mondayOf(today) && (
              <button className="ghost" onClick={() => setMonday(mondayOf(today))}>
                Esta semana
              </button>
            )}
            <button className="ghost icon" aria-label="Semana anterior" title="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}>
              <Icon name="back" />
            </button>
            <button className="ghost icon next" aria-label="Semana seguinte" title="Semana seguinte" onClick={() => setMonday(addDays(monday, 7))}>
              <Icon name="back" />
            </button>
          </div>
          <div className="ag-week" style={{ '--days': shown.length } as React.CSSProperties}>
            {shown.map(({ key, off, entries }) => (
              <div key={key} className={key === today ? 'ag-day today' : 'ag-day'}>
                <h4>
                  {DAYS[dateOf(key).getDay()]} <span>{dateOf(key).getDate()}</span>
                </h4>
                {off && <p className="ag-off">{off}</p>}
                {entries.map((e) => {
                  const past = key < today || (key === today && Boolean(e.end || e.start) && (e.end || e.start) <= clock)
                  const live = key === today && Boolean(e.end) && e.start <= clock && clock < e.end
                  return (
                    <button key={e.id} className={`ag-entry ${e.kind}${past ? ' past' : ''}${live ? ' live' : ''}`} disabled={e.id.startsWith('g')} onClick={() => open(e)} title={e.id.startsWith('g') ? 'Do Google Calendar' : 'Mudar'}>
                      <time>{range(e) || 'Dia inteiro'}</time>
                      <b>{e.title}</b>
                      {e.place && <small>{e.place}</small>}
                    </button>
                  )
                })}
                {!off && !entries.length && data && <p className="ag-off">Livre</p>}
              </div>
            ))}
          </div>
        </section>

        <div className="ag-tools">
          <button aria-expanded={edit?.type === 'new'} onClick={() => setEdit(edit?.type === 'new' ? null : { type: 'new' })}>
            <Icon name="plus" /> Marcar teste
          </button>
          <button aria-expanded={edit?.type === 'breaks'} onClick={() => setEdit(edit?.type === 'breaks' ? null : { type: 'breaks' })}>
            Férias
          </button>
          {data && data.lessons.length > 0 && (
            <>
              <button onClick={() => setEdit({ type: 'lesson', lesson: { id: '', day: 1, start: '08:30', end: '09:20', subject: '', place: '' } })}>Juntar aula</button>
              <button onClick={() => input.current?.click()} disabled={reading}>
                {reading ? 'A ler…' : 'Trocar horário'}
              </button>
            </>
          )}
        </div>
        {edit?.type === 'new' && <NewItem today={today} add={(body) => change('items', 'POST', body)} />}
        {edit?.type === 'breaks' && <Breaks data={data} today={today} change={change} />}
        {(edit?.type === 'item' || edit?.type === 'lesson') && <Editor key={edit.type === 'item' ? edit.item.id : edit.lesson.id} edit={edit} change={change} close={() => setEdit(null)} />}
      </div>
  )
}

/** Muda ou apaga uma aula (todas as semanas) ou uma coisa com data. */
function Editor({ edit, change, close }: { edit: Extract<Edit, { type: 'item' | 'lesson' }>; change: (path: string, method: string, body?: unknown) => Promise<boolean>; close: () => void }) {
  const of = edit.type === 'item' ? edit.item : edit.lesson
  const isNew = !of.id
  const [title, setTitle] = useState(edit.type === 'item' ? edit.item.title : edit.lesson.subject)
  const [day, setDay] = useState(edit.type === 'item' ? edit.item.date : String(edit.lesson.day))
  const [start, setStart] = useState(of.start)
  const [end, setEnd] = useState(of.end)
  const [place, setPlace] = useState(of.place)
  const box = useRef<HTMLFormElement>(null)
  // Com chavetas: o que scrollIntoView devolve não serve de limpeza ao React.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const path = edit.type === 'item' ? 'items' : 'lessons'
  return (
    <form
      ref={box}
      className="ag-form ag-edit"
      onKeyDown={(e) => e.key === 'Escape' && close()}
      onSubmit={(e) => {
        e.preventDefault()
        const times = { inicio: start, fim: end }
        void change(isNew ? path : `${path}/${of.id}`, isNew ? 'POST' : 'PATCH', edit.type === 'item' ? { titulo: title, dia: day, local: place, ...times } : { disciplina: title, dia: Number(day), sala: place, ...times })
      }}
    >
      <h3>{edit.type === 'item' ? 'Mudar' : isNew ? 'Nova aula' : 'Mudar esta aula em todas as semanas'}</h3>
      <div className="ag-fields">
        <label className="grow">
          {edit.type === 'item' ? 'O que é' : 'Disciplina'}
          <input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </label>
        <label>
          Dia
          {edit.type === 'item' ? (
            <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
          ) : (
            <select value={day} onChange={(e) => setDay(e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  {DAYS[d]}
                </option>
              ))}
            </select>
          )}
        </label>
        <label>
          Início
          <input type="time" required={edit.type === 'lesson'} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Fim
          <input type="time" required={edit.type === 'lesson'} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>
          Sala
          <input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} />
        </label>
      </div>
      <div className="row">
        <button className="primary">Guardar</button>
        <button type="button" onClick={close}>
          Cancelar
        </button>
        {!isNew && (
          <button type="button" className="danger ag-delete" onClick={() => void change(`${path}/${of.id}`, 'DELETE')}>
            Apagar
          </button>
        )}
      </div>
    </form>
  )
}

/** Marca um teste, trabalho ou outra coisa sem passar pela conversa. */
function NewItem({ today, add }: { today: string; add: (body: unknown) => Promise<boolean> }) {
  const [kind, setKind] = useState<AgendaItem['kind']>('teste')
  const [what, setWhat] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  return (
    <form
      className="ag-form"
      onSubmit={(e) => {
        e.preventDefault()
        void add({ tipo: kind, dia: date, inicio: time, ...(kind === 'evento' ? { titulo: what } : { disciplina: what }) }).then((ok) => ok && (setWhat(''), setDate(''), setTime('')))
      }}
    >
      <h3>Marcar</h3>
      <div className="segments" role="group" aria-label="O que marcar">
        {(Object.keys(KINDS) as AgendaItem['kind'][]).map((k) => (
          <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>
            {KINDS[k]}
          </button>
        ))}
      </div>
      <div className="ag-fields">
        <label className="grow">
          {kind === 'evento' ? 'O que é' : 'Disciplina'}
          <input required value={what} onChange={(e) => setWhat(e.target.value)} placeholder={kind === 'evento' ? 'Dentista' : 'Matemática'} maxLength={80} />
        </label>
        <label>
          Dia
          <input type="date" required min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          Hora
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button className="primary">Guardar</button>
        {kind === 'teste' && <small>Sem hora, fica à hora da aula.</small>}
      </div>
    </form>
  )
}

/** Férias e outros dias sem aulas. */
function Breaks({ data, today, change }: { data: Data | null; today: string; change: (path: string, method: string, body?: unknown) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const list = (data?.breaks ?? []).filter((b) => b.to >= today).sort((a, b) => a.from.localeCompare(b.from))
  return (
    <form
      className="ag-form"
      onSubmit={(e) => {
        e.preventDefault()
        void change('breaks', 'POST', { nome: name, de: from, ate: to || from }).then((ok) => ok && (setName(''), setFrom(''), setTo('')))
      }}
    >
      <h3>Férias e dias sem aulas</h3>
      {list.map((b) => (
        <div key={b.id} className="ag-break">
          <span>
            {b.name} <small>{b.from === b.to ? short(b.from) : `${short(b.from)} a ${short(b.to)}`}</small>
          </span>
          <button type="button" className="ghost icon" aria-label={`Apagar ${b.name}`} title="Apagar" onClick={() => void change(`breaks/${b.id}`, 'DELETE')}>
            <Icon name="x" />
          </button>
        </div>
      ))}
      <div className="ag-fields">
        <label className="grow">
          Nome
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Férias do Natal" maxLength={60} />
        </label>
        <label>
          Primeiro dia
          <input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Último dia
          <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button>Juntar</button>
        <small>Os feriados nacionais já contam.</small>
      </div>
    </form>
  )
}
