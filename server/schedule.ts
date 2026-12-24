/** Lembretes e rotinas: o que a OLIVIA faz à hora marcada. */
import { host } from './host.ts'
import { randomUUID } from 'node:crypto'
import type { Notice, Reminder, Repeat, Routine, Watch } from '../shared/types.ts'
import { reminders, routines, watches } from './db.ts'

export const REPEATS: readonly Repeat[] = ['', 'dia', 'semana', 'util']

export function parseDate(value: unknown): Date {
  const date = new Date(typeof value === 'string' ? value : NaN)
  if (Number.isNaN(date.getTime())) throw new Error('Data ou hora inválida.')
  return date
}

export function addReminder(text: string, at: Date, repeat: Repeat = ''): Reminder {
  if (!text.trim()) throw new Error('Falta dizer o que lembrar.')
  if (!repeat && at.getTime() < Date.now() - 60_000) throw new Error('Essa hora já passou.')
  const reminder = { id: randomUUID().slice(0, 8), text: text.trim().slice(0, 300), at: at.getTime(), repeat }
  reminders.save(reminder)
  return reminder
}

/** A vez seguinte de um lembrete repetido, sempre no futuro. */
export function nextTime(at: number, repeat: Repeat, now: number): number {
  const date = new Date(at)
  do date.setDate(date.getDate() + (repeat === 'semana' ? 7 : 1))
  while (date.getTime() <= now || (repeat === 'util' && [0, 6].includes(date.getDay())))
  return date.getTime()
}

export function addRoutine(name: string, prompt: string, time: string, days: number[], condition = ''): Routine {
  if (!name.trim() || !prompt.trim()) throw new Error('A rotina precisa de nome e de pedido.')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('A hora tem de ser HH:MM.')
  const valid = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
  const routine: Routine = {
    id: randomUUID().slice(0, 8),
    name: name.trim().slice(0, 80),
    prompt: prompt.trim(),
    time,
    days: valid.length ? valid : [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    last: '',
    ...(condition.trim() ? { condition: condition.trim().slice(0, 200) } : {}),
  }
  routines.save(routine)
  return routine
}

export function addWatch(what: string, hours: number): Watch {
  if (!what.trim()) throw new Error('Falta dizer o que vigiar.')
  // Cada verificação gasta um pedido ao modelo: no máximo uma por hora.
  const watch = { id: randomUUID().slice(0, 8), what: what.trim().slice(0, 500), hours: Math.max(1, Math.round(hours) || 6), enabled: true, last: 0 }
  watches.save(watch)
  return watch
}

export const watchDue = (watch: Watch, now: number) => watch.enabled && now - watch.last >= watch.hours * 3_600_000

/** A resposta de uma verificação, se a condição já se verifica. */
export const alertFrom = (answer: string) => /^[\s*_#>]*ALERTA\b[:*\s]*([\s\S]*)/i.exec(answer)?.[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#]/g, '').trim() ?? null

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** Está na hora? Só até uma hora depois: a rotina das 8h não corre a meio da tarde. */
export function isDue(routine: Routine, now: Date): boolean {
  const [hours, minutes] = routine.time.split(':').map(Number)
  const late = now.getHours() * 60 + now.getMinutes() - (hours * 60 + minutes)
  return routine.enabled && routine.last !== dayKey(now) && routine.days.includes(now.getDay()) && late >= 0 && late < 60
}

const queue: Notice[] = []
export const notify = (notice: Notice) => {
  queue.push(notice)
  // Na app de PC o aviso também aparece no canto do ecrã, sem tirar o foco a ninguém.
  host.showCard?.({ kind: 'alert', title: notice.title, text: notice.text.slice(0, 600), snooze: notice.reminder ? notice.text : undefined, conversationId: notice.conversationId })
}
export const takeNotices = () => queue.splice(0)

/** Uma rotina com condição responde «NADA» quando não há nada a dizer. */
export const nothingToSay = (answer: string) => /^[\s*_#>]*NADA\b[\s.*_]*$/i.test(answer)

export function tick(runRoutine: (routine: Routine) => Promise<string | null>, now = new Date()) {
  for (const reminder of reminders.list()) {
    if (reminder.at > now.getTime()) continue
    notify({ title: 'Lembrete', text: reminder.text, reminder: true })
    if (reminder.repeat) reminders.save({ ...reminder, at: nextTime(reminder.at, reminder.repeat, now.getTime()) })
    else reminders.remove(reminder.id)
  }
  for (const routine of routines.list()) {
    if (!isDue(routine, now)) continue
    routines.save({ ...routine, last: dayKey(now) })
    runRoutine(routine).then(
      (text) => text !== null && notify({ title: routine.name, text }),
      (e) => notify({ title: routine.name, text: `Não consegui fazer a rotina: ${e.message}` }),
    )
  }
}
