/** O resumo do dia que aparece no topo do ecrã quando o PC arranca. */
import type { Briefing } from '../shared/types.ts'
import { EVENING } from '../shared/daySummary.ts'
import { addDays, keyOf } from '../shared/agenda.ts'
import { pluginOn } from './actions.ts'
import { dayEvents, examsAhead, hasAgenda } from './agenda.ts'
import { reminders, routines } from './db.ts'
import * as google from './google.ts'
import { weatherToday } from './services.ts'
import { dayBounds } from './today.ts'

async function part<T>(wanted: boolean, load: () => Promise<T>): Promise<T | null> {
  if (!wanted) return null
  try {
    return await load()
  } catch {
    return null
  }
}

export async function briefing(place: string, now = new Date()): Promise<Briefing> {
  const { start, end } = dayBounds(now)
  const linked = google.connected()
  const mailOn = linked && pluginOn('gmail')
  const evening = now.getHours() >= EVENING
  const after = dayBounds(end)
  const calendar = linked && pluginOn('calendar')
  const [weather, events, unread, mail, later] = await Promise.all([
    part(Boolean(place.trim()) && pluginOn('meteorologia'), () => weatherToday(place)),
    part(calendar, () => google.eventItems(start, end)),
    part(mailOn, () => google.unreadCount()),
    part(mailOn, () => google.unreadItems(3)),
    part(evening && calendar, () => google.eventItems(after.start, after.end)),
  ])
  const hm = (at: number) => new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
  const remindersIn = (from: Date, to: Date, full = false) =>
    reminders
      .list()
      .filter((r) => r.at >= from.getTime() && r.at < to.getTime())
      .sort((a, b) => a.at - b.at)
      .map((r) => ({ time: hm(r.at), text: r.text, ...(full && { id: r.id, at: r.at, repeat: r.repeat }) }))
  const today = keyOf(now)
  return {
    googleConnected: linked,
    mail,
    weather,
    // Sem Google e sem horário não se sabe se o dia está livre: fica por dizer.
    events: events || hasAgenda() ? dayEvents(today, events ?? [], now) : null,
    exams: examsAhead(now),
    unread,
    reminders: remindersIn(start, end, true),
    // As rotinas repetem-se; de amanhã só interessa o que é próprio desse dia.
    ...(evening && {
      tomorrow: [...dayEvents(addDays(today, 1), later ?? [], now).map((e) => ({ time: e.time, text: e.title })), ...remindersIn(after.start, after.end)].sort((a, b) => a.time.localeCompare(b.time)),
    }),
    routines: routines
      .list()
      .filter((r) => r.enabled && r.days.includes(now.getDay()))
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((r) => ({ time: r.time, text: r.name })),
  }
}
