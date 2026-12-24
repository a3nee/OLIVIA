import { inDays } from './agenda.ts'
import type { Briefing as Data, DayEvent } from './types.ts'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const two = (n: number) => String(n).padStart(2, '0')
export const ALL_DAY = 'Dia inteiro'
/** A partir desta hora o resumo também fala de amanhã. */
export const EVENING = 18

export interface Moment {
  time: string
  text: string
  note: string
  kind: 'evento' | 'lembrete' | 'rotina'
  /** Nos eventos da agenda da OLIVIA: aula, teste, trabalho. */
  tag?: DayEvent['kind']
  past: boolean
  /** Só nos lembretes que se podem dar por feitos aqui. */
  id?: string
  at?: number
}

export const clockOf = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`

/** Agenda, lembretes e rotinas numa só linha do tempo; o que dura o dia inteiro vem primeiro. */
export function timeline(data: Data, clock: string): Moment[] {
  return [
    ...(data.events ?? []).map((e): Moment => ({ time: e.time, text: e.title, note: e.place, kind: 'evento', tag: e.kind, past: e.past || (e.time !== ALL_DAY && e.time < clock) })),
    ...data.reminders.map((r): Moment => ({ time: r.time, text: r.text, note: '', kind: 'lembrete', past: false, ...(!r.repeat && { id: r.id, at: r.at }) })),
    ...data.routines.map((r): Moment => ({ time: r.time, text: r.text, note: '', kind: 'rotina', past: r.time < clock })),
  ].sort((a, b) => (a.time === ALL_DAY ? 0 : 1) - (b.time === ALL_DAY ? 0 : 1) || a.time.localeCompare(b.time))
}

/** O que vem a seguir, com hora marcada. */
export const nextOf = (list: Moment[]) => list.find((m) => !m.past && m.time !== ALL_DAY)

/** «daqui a 1 h 20» */
export function until(time: string, clock: string) {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const left = minutes(time) - minutes(clock)
  if (left <= 0) return 'agora'
  const h = Math.floor(left / 60)
  const m = left % 60
  return `daqui a ${!h ? `${m} min` : m ? `${h} h ${two(m)}` : `${h} h`}`
}

/** O tempo numa frase, com o conselho que fizer falta. À noite interessa o de amanhã. */
export function weatherLine(w: NonNullable<Data['weather']>, hour: number) {
  const tomorrow = hour >= 20 ? w.days?.[1] : undefined
  const { min, max, rain } = tomorrow ?? w
  let line = tomorrow ? `Amanhã, máxima de ${max}° e mínima de ${min}°` : hour < 15 ? `Máxima de ${max}° e mínima de ${min}°` : `Agora estão ${w.now}°`
  if (rain >= 60) line += `, e vai chover (${rain}%): leva guarda-chuva`
  else if (rain >= 30) line += `, com ${rain}% de hipótese de chuva`
  else if (max >= 30) line += ': vai estar calor, bebe água'
  else if (min <= 5) line += ': vai estar frio, agasalha-te'
  return `${line}.`
}

/** Uma ou duas frases que dizem como vai ser o dia. */
export function summarize(data: Data, hour: number, minute = 0) {
  const parts: string[] = []
  if (data.events) {
    const next = data.events.find((e) => !e.past && e.time !== ALL_DAY)
    const left = data.events.filter((e) => !e.past).length
    const lessons = data.events.filter((e) => !e.past && e.kind === 'aula').length
    // Um teste diz-se sempre pelo nome, antes de tudo o resto.
    for (const e of data.events) if (!e.past && (e.kind === 'teste' || e.kind === 'trabalho')) parts.push(`Hoje tens ${e.title.replace(/^Teste/, 'teste').replace(/^Trabalho/, 'trabalho')}${e.time === ALL_DAY ? '' : ` às ${e.time}`}.`)
    if (!data.events.length) parts.push('Tens a agenda livre hoje.')
    else if (!left) parts.push(data.events.every((e) => e.kind === 'aula') ? 'As aulas de hoje já acabaram.' : 'Os compromissos de hoje já passaram.')
    else if (lessons === left) parts.push(`Tens ${plural(lessons, 'aula', 'aulas')} hoje, ${lessons === 1 ? '' : 'a próxima '}às ${next!.time}: ${next!.title}.`)
    else parts.push(`Tens ${plural(left, 'compromisso', 'compromissos')} hoje${next ? `, o próximo às ${next.time}: ${next.title}` : ''}.`)
  }
  // Uma rotina cuja hora já passou não está por fazer.
  const todo = timeline(data, `${two(hour)}:${two(minute)}`).filter((m) => m.kind !== 'evento' && !m.past).length
  if (todo) parts.push(`Há ${plural(todo, 'coisa', 'coisas')} para fazer.`)
  for (const e of (data.exams ?? []).filter((e) => e.days <= 3)) parts.push(`${e.title} é ${inDays(e.days)}.`)
  const first = data.tomorrow?.find((t) => t.time !== ALL_DAY)
  if (first) parts.push(`Amanhã começas às ${first.time}: ${first.text}.`)
  if (data.weather) parts.push(weatherLine(data.weather, hour))
  if (data.unread) parts.push(`Tens ${plural(data.unread, 'e-mail', 'e-mails')} por ler.`)
  return parts.join(' ')
}

/**
 * Tira a hora de «Ligar ao João amanhã às 18:30». Sem hora no texto usa a que estiver escolhida.
 * Uma hora que já passou é para amanhã.
 */
export function readReminder(input: string, fallback: string, now: Date) {
  let text = input
  let time = /^\d{1,2}:\d{2}$/.test(fallback) ? fallback : '09:00'
  const said = /(?:^|\s)(?:às\s+(?=\d)|as\s+(?=\d{1,2}\s*[:h]))(\d{1,2})(?:\s*[:h]\s*(\d{2})|\s*h)?(?=$|[\s,.])/i.exec(text)
  if (said && Number(said[1]) < 24 && Number(said[2] ?? 0) < 60) {
    time = `${said[1]}:${said[2] ?? '00'}`
    text = text.replace(said[0], '')
  }
  const tomorrow = /(?:^|\s)amanhã(?=$|[\s,.])/i.exec(text)
  if (tomorrow) text = text.replace(tomorrow[0], '')
  const [h, m] = time.split(':').map(Number)
  const at = new Date(now)
  at.setHours(h, m, 0, 0)
  if (tomorrow || at <= now) at.setDate(at.getDate() + 1)
  return { text: text.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, ''), at, today: at.toDateString() === now.toDateString() }
}
