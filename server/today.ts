/** O ecrã "Hoje": agenda, e-mail, tempo e lembretes. Cada parte falha sozinha. */
import type { Today } from '../shared/types.ts'
import { pluginOn } from './actions.ts'
import { reminders, routines } from './db.ts'
import * as google from './google.ts'
import { weather } from './services.ts'

export function dayBounds(now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return { start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) }
}

async function part<T>(wanted: boolean, load: () => Promise<T>): Promise<{ data: T | null; error: string }> {
  if (!wanted) return { data: null, error: '' }
  try {
    return { data: await load(), error: '' }
  } catch (e) {
    return { data: null, error: (e as Error).message }
  }
}

export async function today(place: string, now = new Date()): Promise<Today> {
  const { start, end } = dayBounds(now)
  const linked = google.connected()
  const [events, mail, sky] = await Promise.all([
    part(linked && pluginOn('calendar'), () => google.listEvents(start, end)),
    part(linked && pluginOn('gmail'), () => google.listMail('in:inbox is:unread newer_than:3d')),
    part(Boolean(place) && pluginOn('meteorologia'), () => weather(place)),
  ])
  return {
    googleConnected: linked,
    events,
    mail,
    weather: sky,
    reminders: reminders.list().filter((r) => r.at < end.getTime()),
    routines: routines.list().filter((r) => r.enabled && r.days.includes(now.getDay())),
  }
}
