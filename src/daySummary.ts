import type { Briefing as Data } from '../shared/types.ts'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Uma ou duas frases que dizem como vai ser o dia. */
export function summarize(data: Data, hour: number) {
  const parts: string[] = []
  if (data.events) {
    const next = data.events.find((e) => !e.past && e.time !== 'Dia inteiro')
    const left = data.events.filter((e) => !e.past).length
    if (!data.events.length) parts.push('Tens a agenda livre hoje.')
    else if (!left) parts.push('Os compromissos de hoje já passaram.')
    else parts.push(`Tens ${plural(left, 'compromisso', 'compromissos')} hoje${next ? `, o próximo às ${next.time}: ${next.title}` : ''}.`)
  }
  const todo = data.reminders.length + data.routines.length
  if (todo) parts.push(`Há ${plural(todo, 'coisa', 'coisas')} para fazer.`)
  const w = data.weather
  if (w) {
    let line = hour < 15 ? `Máxima de ${w.max}° e mínima de ${w.min}°` : `Agora estão ${w.now}°`
    if (w.rain >= 60) line += `, e vai chover (${w.rain}%): leva guarda-chuva`
    else if (w.rain >= 30) line += `, com ${w.rain}% de hipótese de chuva`
    else if (w.max >= 30) line += ': vai estar calor, bebe água'
    else if (w.min <= 5) line += ': vai estar frio, agasalha-te'
    parts.push(`${line}.`)
  }
  if (data.unread) parts.push(`Tens ${plural(data.unread, 'e-mail', 'e-mails')} por ler.`)
  return parts.join(' ')
}
