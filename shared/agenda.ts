/** A agenda da OLIVIA: o horário da escola, os testes e o que tem data marcada. */
import type { AgendaItem, Break, DayEvent, Lesson } from './types.ts'

export const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const KINDS = { teste: 'Teste', trabalho: 'Trabalho', evento: 'Outro' } as const

const two = (n: number) => String(n).padStart(2, '0')
export const keyOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
/** Ao meio-dia, para a mudança da hora nunca trocar o dia. */
export const dateOf = (key: string) => new Date(`${key}T12:00:00`)
export const addDays = (key: string, days: number) => {
  const d = dateOf(key)
  d.setDate(d.getDate() + days)
  return keyOf(d)
}
export const daysBetween = (from: string, to: string) => Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000)

/** Segunda-feira da semana de um dia. */
export const mondayOf = (key: string) => addDays(key, -((dateOf(key).getDay() + 6) % 7))

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** «segunda-feira», «2ª», «seg» → 1 */
export function readDay(value: unknown): number {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value <= 6 ? value : -1
  const text = fold(String(value ?? ''))
  const ordinal = /^([2-6])\s*[.ªa]*(\s*-?\s*feira)?$/.exec(text)
  if (ordinal) return Number(ordinal[1]) - 1
  return text.length < 3 ? -1 : DAYS.findIndex((d) => fold(d).slice(0, 3) === text.slice(0, 3))
}

/** «8h30», «8:30», «08.30» → «08:30»; vazio se não for uma hora. */
export function readTime(value: unknown): string {
  const found = /^\s*(\d{1,2})\s*(?:[:h.]\s*(\d{2})?)?\s*$/i.exec(String(value ?? ''))
  if (!found || Number(found[1]) > 23 || Number(found[2] ?? 0) > 59) return ''
  return `${two(Number(found[1]))}:${found[2] ?? '00'}`
}

/** Só datas que existem mesmo: «2027-02-30» não passa. */
export function readDate(value: unknown): string {
  const key = String(value ?? '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return ''
  const d = dateOf(key)
  return !Number.isNaN(d.getTime()) && keyOf(d) === key ? key : ''
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Lê uma aula; o erro diz qual e porquê, para se corrigir. */
export function readLesson(raw: any): Omit<Lesson, 'id'> {
  const subject = clean(raw?.disciplina, 80)
  if (!subject) throw new Error('Há uma aula sem disciplina.')
  const day = readDay(raw.dia)
  if (day < 0) throw new Error(`${subject}: falta o dia da semana.`)
  const start = readTime(raw.inicio)
  const end = readTime(raw.fim)
  if (!start || !end || end <= start) throw new Error(`${subject}, ${DAYS[day].toLowerCase()}: as horas não estão certas.`)
  return { day, start, end, subject, place: clean(raw.sala, 60) }
}

export function readLessons(raw: unknown): Omit<Lesson, 'id'>[] {
  if (!Array.isArray(raw) || !raw.length) throw new Error('O horário não tem aulas.')
  if (raw.length > 120) throw new Error('São aulas a mais para um horário.')
  const seen = new Set<string>()
  return raw
    .map(readLesson)
    .filter((l) => {
      const key = JSON.stringify(l)
      return !seen.has(key) && seen.add(key)
    })
    .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
}

/** O horário por dias, para a pessoa confirmar antes de guardar. */
export const lessonsText = (list: Omit<Lesson, 'id'>[]) =>
  [1, 2, 3, 4, 5, 6, 0]
    .map((day) => ({ day, of: list.filter((l) => l.day === day) }))
    .filter(({ of }) => of.length)
    .map(({ day, of }) => `${DAYS[day]}\n${of.map((l) => `${l.start}–${l.end} ${l.subject}${l.place ? ` (${l.place})` : ''}`).join('\n')}`)
    .join('\n\n')

/** «Matemática» e «Matemática A» são a mesma disciplina. */
export function sameSubject(a: string, b: string) {
  const [x, y] = [fold(a), fold(b)]
  return Boolean(x && y) && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `))
}

/** Lê um teste, trabalho ou evento. Sem hora, um teste fica à hora da aula dessa disciplina. */
export function readItem(raw: any, lessons: Lesson[]): Omit<AgendaItem, 'id' | 'warned'> {
  const kind: AgendaItem['kind'] = raw?.tipo === 'teste' || raw?.tipo === 'trabalho' ? raw.tipo : 'evento'
  const subject = clean(raw?.disciplina, 80)
  const title = clean(raw?.titulo, 120) || (kind === 'evento' ? subject : subject ? `${KINDS[kind]} de ${subject}` : KINDS[kind])
  if (!title) throw new Error('Falta dizer o que é.')
  const date = readDate(raw.dia)
  if (!date) throw new Error('A data não está certa.')
  let start = readTime(raw.inicio)
  let end = readTime(raw.fim)
  let place = clean(raw.local, 80)
  if (kind === 'teste' && !start) {
    const lesson = lessons.filter((l) => l.day === dateOf(date).getDay() && sameSubject(l.subject, subject)).sort((a, b) => a.start.localeCompare(b.start))[0]
    if (lesson) ({ start, end } = lesson), (place ||= lesson.place)
  }
  if (!start || end <= start) end = ''
  return { kind, title, subject, date, start, end, place }
}

/** Domingo de Páscoa. */
function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return `${year}-${two(Math.floor(n / 31))}-${two((n % 31) + 1)}`
}

const FIXED: Record<string, string> = {
  '01-01': 'Ano Novo',
  '04-25': 'Dia da Liberdade',
  '05-01': 'Dia do Trabalhador',
  '06-10': 'Dia de Portugal',
  '08-15': 'Assunção de Nossa Senhora',
  '10-05': 'Implantação da República',
  '11-01': 'Todos os Santos',
  '12-01': 'Restauração da Independência',
  '12-08': 'Imaculada Conceição',
  '12-25': 'Natal',
}

/** O feriado nacional desse dia, ou vazio. */
export function holiday(key: string): string {
  const after = daysBetween(easter(Number(key.slice(0, 4))), key)
  return FIXED[key.slice(5)] ?? { [-2]: 'Sexta-feira Santa', 0: 'Páscoa', 60: 'Corpo de Deus' }[after] ?? ''
}

export interface Entry {
  id: string
  kind: 'aula' | AgendaItem['kind']
  start: string
  end: string
  title: string
  place: string
}

interface Own {
  lessons: Lesson[]
  items: AgendaItem[]
  breaks: Break[]
}

/** Porque é que nesse dia não há aulas, ou vazio. */
export const dayOff = (own: Pick<Own, 'breaks'>, key: string) => holiday(key) || (own.breaks.find((b) => b.from <= key && key <= b.to)?.name ?? '')

/** O que há num dia. Um teste ocupa o lugar da aula em que se faz; férias e feriados não têm aulas. */
export function dayEntries(own: Own, key: string): Entry[] {
  const items = own.items.filter((i) => i.date === key)
  const lessons = dayOff(own, key)
    ? []
    : own.lessons.filter((l) => l.day === dateOf(key).getDay() && !items.some((i) => i.kind === 'teste' && i.start && i.start < l.end && (i.end || i.start) >= l.start && sameSubject(i.subject, l.subject)))
  return [
    ...items.map(({ id, kind, start, end, title, place }): Entry => ({ id, kind, start, end, title, place })),
    ...lessons.map((l): Entry => ({ id: l.id, kind: 'aula', start: l.start, end: l.end, title: l.subject, place: l.place })),
  ].sort((a, b) => a.start.localeCompare(b.start))
}

export const toEvent = (e: Entry, past: boolean): DayEvent => ({ time: e.start || 'Dia inteiro', title: e.title, place: e.place, past, kind: e.kind })

/** Testes e trabalhos que ainda estão para vir, do mais próximo para o mais distante. */
export const upcoming = (items: AgendaItem[], today: string) =>
  items.filter((i) => i.kind !== 'evento' && i.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))

/** «hoje», «amanhã», «daqui a 3 dias» */
export const inDays = (days: number) => (days <= 0 ? 'hoje' : days === 1 ? 'amanhã' : `daqui a ${days} dias`)

/** A partir desta hora avisa-se do que há no dia seguinte. */
const EVE = 18
const MORNING = 7

/** O aviso que se deve dar agora: na véspera ao fim da tarde e na manhã do próprio dia. */
export function warningFor(item: AgendaItem, now: Date): AgendaItem['warned'] | undefined {
  if (item.kind === 'evento') return
  const days = daysBetween(keyOf(now), item.date)
  if (days === 1 && now.getHours() >= EVE && !item.warned) return 'vespera'
  const clock = `${two(now.getHours())}:${two(now.getMinutes())}`
  if (days === 0 && now.getHours() >= MORNING && item.warned !== 'dia' && clock < (item.start || '12:00')) return 'dia'
}

/** Procura por palavras do título ou da disciplina, e pelo dia se for dado. */
export function findItems(items: AgendaItem[], about: string, date = ''): AgendaItem[] {
  const words = fold(about).split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  if (!words.length && !date) return []
  return items.filter((i) => (!date || i.date === date) && words.every((w) => fold(`${i.kind} ${i.title} ${i.subject}`).includes(w)))
}
