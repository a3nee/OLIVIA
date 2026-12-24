/** O resumo do dia que aparece no topo do ecrã quando o PC arranca. */
import type { Briefing } from '../shared/types.ts'
import { pluginOn } from './actions.ts'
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
  const [weather, events, unread, mail] = await Promise.all([
    part(Boolean(place.trim()) && pluginOn('meteorologia'), () => weatherToday(place)),
    part(linked && pluginOn('calendar'), () => google.eventItems(start, end)),
    part(mailOn, () => google.unreadCount()),
    part(mailOn, () => google.unreadItems(3)),
  ])
  const hm = (at: number) => new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
  return {
    googleConnected: linked,
    mail,
    weather,
    events: events?.map((e) => ({ time: e.start === null ? 'Dia inteiro' : hm(e.start), title: e.title, place: e.place, past: e.start !== null && e.start < now.getTime() })) ?? null,
    unread,
    reminders: reminders
      .list()
      .filter((r) => r.at >= start.getTime() && r.at < end.getTime())
      .sort((a, b) => a.at - b.at)
      .map((r) => ({ time: hm(r.at), text: r.text })),
    routines: routines
      .list()
      .filter((r) => r.enabled && r.days.includes(now.getDay()))
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((r) => ({ time: r.time, text: r.name })),
  }
}
