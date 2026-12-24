/** Guarda o horário, os testes e as férias, e junta-lhes o Google Calendar quando está ligado. */
import { randomUUID } from 'node:crypto'
import type { Agenda, AgendaItem, Break, DayEvent, GoogleEvent, Lesson, Notice } from '../shared/types.ts'
import { addDays, dateOf, dayEntries, dayOff, daysBetween, findItems, keyOf, KINDS, readDate, readItem, readLesson, readLessons, toEvent, upcoming, warningFor } from '../shared/agenda.ts'
import { ALL_DAY, clockOf } from '../shared/daySummary.ts'
import { agendaItems, breaks, lessons, projects } from './db.ts'
import * as google from './google.ts'

const newId = () => randomUUID().slice(0, 8)
const own = () => ({ lessons: lessons.list(), items: agendaItems.list(), breaks: breaks.list() })
/** Nomes que a pessoa diz muitas vezes e que o reconhecimento de voz erra. */
export const knownWords = () => [...new Set([...lessons.list().map((l) => l.subject), ...projects.list().map((p) => p.name)])].slice(0, 40)
export const hasAgenda = () => lessons.list().length + agendaItems.list().length > 0

export function saveTimetable(raw: unknown) {
  const next = readLessons(raw).map((l) => ({ id: newId(), ...l }))
  lessons.replace(next)
  return next
}

export function addItem(raw: any, now = new Date()): AgendaItem {
  const read = readItem(raw, lessons.list())
  if (read.date < keyOf(now)) throw new Error('Essa data já passou.')
  const item: AgendaItem = { id: newId(), ...read }
  // Quem acabou de o marcar não precisa de um aviso logo a seguir.
  item.warned = warningFor(item, now)
  // O mesmo dito outra vez, ou um «Teste» desse dia a que faltava a disciplina, não fica a dobrar.
  const same = agendaItems.list().find((i) => i.date === item.date && i.kind === item.kind && (i.title.toLowerCase() === item.title.toLowerCase() || (i.kind !== 'evento' && i.title === KINDS[i.kind])))
  if (same) item.id = same.id
  agendaItems.save(item)
  return item
}

/** Muda só o que vier em `raw`. Com outro dia, a hora volta a sair do horário. */
export function changeItem(id: string, raw: any, now = new Date()): AgendaItem {
  const old = agendaItems.list().find((i) => i.id === id)
  if (!old) throw new Error('Isso já não está na agenda.')
  const moved = raw.dia !== undefined && readDate(raw.dia) !== old.date
  const keep = moved ? {} : { inicio: old.start, fim: old.end, local: old.place }
  // «Teste» sem disciplina passa a «Teste de Matemática» quando ela a disser.
  const title = raw.disciplina && old.title === (old.subject ? `${KINDS[old.kind]} de ${old.subject}` : KINDS[old.kind]) ? '' : old.title
  const read = readItem({ tipo: old.kind, titulo: title, disciplina: old.subject, dia: old.date, ...keep, ...raw }, lessons.list())
  const item: AgendaItem = { id, ...read, ...(!moved && { warned: old.warned }) }
  if (moved) item.warned = warningFor(item, now)
  agendaItems.save(item)
  return item
}

export function addBreak(raw: any): Break {
  const from = readDate(raw?.de)
  const to = readDate(raw?.ate) || from
  if (!from || to < from || daysBetween(from, to) > 200) throw new Error('As datas não estão certas.')
  const name = typeof raw.nome === 'string' ? raw.nome.trim().slice(0, 60) : ''
  const made = { id: newId(), from, to, name: name || 'Sem aulas' }
  breaks.save(made)
  return made
}

/** Um só item que corresponda ao que a pessoa disse. */
export function oneItem(about: string, date: string, now = new Date()): AgendaItem {
  const found = findItems(agendaItems.list().filter((i) => i.date >= keyOf(now)), about, readDate(date))
  if (!found.length) throw new Error('Não encontrei isso na agenda.')
  if (found.length > 1) throw new Error(`Há mais do que um: ${found.map((i) => `${i.title} (${dayText(i.date)})`).join('; ')}. Diz qual.`)
  return found[0]
}

export const dayText = (key: string) => dateOf(key).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })
export const itemText = (i: AgendaItem) => `${i.title}, ${dayText(i.date)}${i.start ? ` às ${i.start}` : ''}${i.place ? ` (${i.place})` : ''}`

/** Tudo o que há num dia: aulas, testes e, se vier, o que está no Google. */
export function dayEvents(key: string, fromGoogle: GoogleEvent[], now = new Date()): DayEvent[] {
  const today = keyOf(now)
  const clock = clockOf(now)
  const mine = dayEntries(own(), key).map((e) => toEvent(e, key < today || (key === today && Boolean(e.start) && e.start < clock)))
  const other = fromGoogle.map((e): DayEvent => ({ time: e.start === null ? ALL_DAY : clockOf(new Date(e.start)), title: e.title, place: e.place, past: e.start !== null && e.start < now.getTime() }))
  const order = (e: DayEvent) => (e.time === ALL_DAY ? '' : e.time)
  return [...mine, ...other].sort((a, b) => order(a).localeCompare(order(b)))
}

export const examsAhead = (now = new Date(), within = 14) => {
  const today = keyOf(now)
  return upcoming(agendaItems.list(), today)
    .map((i) => ({ title: i.title, days: daysBetween(today, i.date), time: i.start }))
    .filter((e) => e.days > 0 && e.days <= within)
}

const googleBetween = (from: string, to: string) => google.eventItems(new Date(`${from}T00:00:00`), new Date(`${addDays(to, 1)}T00:00:00`), 100)

/** A agenda de um período, em texto, para o modelo ler. */
export async function agendaText(from: string, to: string, withGoogle: boolean) {
  const last = daysBetween(from, to) > 31 ? addDays(from, 31) : to
  const state = own()
  const lines: string[] = []
  const extra = withGoogle ? await googleBetween(from, last) : []
  for (let key = from; key <= last; key = addDays(key, 1)) {
    const events = dayEvents(key, extra.filter((e) => e.date === key))
    const off = dayOff(state, key)
    if (events.length || off) lines.push(`${dayText(key)}${off ? ` [${off}: sem aulas]` : ''}: ${events.map((e) => `${e.time} ${e.title}${e.kind && e.kind !== 'evento' ? ` [${e.kind}]` : ''}${e.place ? ` (${e.place})` : ''}`).join('; ') || 'nada marcado'}`)
  }
  const later = upcoming(state.items, addDays(last, 1))
  if (later.length) lines.push(`Testes e trabalhos depois disso: ${later.slice(0, 20).map(itemText).join('; ')}`)
  if (!state.lessons.length) lines.push('Ainda não há horário da escola guardado.')
  return lines.join('\n') || 'Não há nada marcado nesse período.'
}

/** Avisa dos testes e trabalhos na véspera e na manhã do dia. */
export function warnAhead(notify: (notice: Notice) => void, now = new Date()) {
  for (const item of agendaItems.list()) {
    const warned = warningFor(item, now)
    if (!warned) continue
    agendaItems.save({ ...item, warned })
    const when = warned === 'dia' ? 'Hoje' : 'Amanhã'
    notify({ title: `${when} tens ${item.kind}`, text: `${item.title}${item.start ? `, às ${item.start}` : ''}${item.place ? ` (${item.place})` : ''}.` })
  }
}

/** Devolve o que responder, ou undefined se a rota não existe. */
export async function agendaApi(method: string, id: string, item: string, input: any, query: URLSearchParams, googleOn: boolean): Promise<Agenda | undefined> {
  if (method === 'GET' && !id) {
    const from = readDate(query.get('de'))
    const to = readDate(query.get('ate'))
    const load = googleOn && from && to >= from && daysBetween(from, to) <= 31
    const events = load ? await googleBetween(from, to).catch(() => null) : null
    return { ...own(), google: events }
  }
  if (id === 'items') {
    if (method === 'POST' && !item) addItem(input)
    else if (method === 'PATCH' && item) changeItem(item, input)
    else if (method === 'DELETE' && item) agendaItems.remove(item)
    else return
  } else if (id === 'lessons') {
    const current = lessons.list()
    if (method === 'POST' && !item) lessons.save({ id: newId(), ...readLesson(input) })
    else if (method === 'PATCH' && current.some((l: Lesson) => l.id === item)) lessons.save({ id: item, ...readLesson(input) })
    else if (method === 'DELETE') item ? lessons.remove(item) : lessons.replace([])
    else return
  } else if (id === 'breaks') {
    if (method === 'POST' && !item) addBreak(input)
    else if (method === 'DELETE' && item) breaks.remove(item)
    else return
  } else return
  return { ...own(), google: null }
}
