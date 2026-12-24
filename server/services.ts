/** Serviços de fora: meteorologia, Wikipédia, GitHub e Notion. */
import type { ForecastHour } from '../shared/types.ts'
import { getKey } from './config.ts'

async function get(url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`${new URL(url).hostname} respondeu ${res.status}.`)
  return res.json()
}

/** As próximas horas, a contar da hora atual do sítio (as horas vêm na hora local de lá). */
export function nextHours(hourly: any, current: string, count = 12): ForecastHour[] {
  const at = (hourly?.time as string[] | undefined)?.findIndex((t) => t.slice(0, 13) === current.slice(0, 13)) ?? -1
  if (at < 0) return []
  return (hourly.time as string[]).slice(at, at + count).map((t, i) => ({
    time: t.slice(11, 16),
    temp: Math.round(hourly.temperature_2m[at + i]),
    rain: Number(hourly.precipitation_probability[at + i] ?? 0),
    code: Number(hourly.weather_code[at + i]),
  }))
}

/** O tempo de hoje, em números, para o resumo do dia. */
export async function weatherToday(place: string) {
  const geo = await get(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: place, count: '1', language: 'pt' })}`)
  const found = geo.results?.[0]
  if (!found) throw new Error(`Não encontrei «${place}».`)
  const query = new URLSearchParams({
    latitude: String(found.latitude),
    longitude: String(found.longitude),
    current: 'temperature_2m,apparent_temperature,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    timezone: 'auto',
    forecast_days: '4',
  })
  const data = await get(`https://api.open-meteo.com/v1/forecast?${query}`)
  const d = data.daily
  return {
    place: String(found.name),
    now: Math.round(data.current.temperature_2m),
    feels: Math.round(data.current.apparent_temperature),
    code: Number(data.current.weather_code),
    min: Math.round(data.daily.temperature_2m_min[0]),
    max: Math.round(data.daily.temperature_2m_max[0]),
    rain: Number(data.daily.precipitation_probability_max[0] ?? 0),
    hours: nextHours(data.hourly, String(data.current.time)),
    days: (d.time as string[]).map((day, i) => ({
      label: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(`${day}T12:00`).toLocaleDateString('pt-PT', { weekday: 'long' }).replace(/-feira$/, ''),
      code: Number(d.weather_code[i]),
      min: Math.round(d.temperature_2m_min[i]),
      max: Math.round(d.temperature_2m_max[i]),
      rain: Number(d.precipitation_probability_max[i] ?? 0),
    })),
  }
}

/** Open-Meteo: gratuito e sem chave. */
export async function weather(place: string) {
  if (!place.trim()) throw new Error('Falta o nome da localidade.')
  const geo = await get(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: place, count: '1', language: 'pt' })}`)
  const found = geo.results?.[0]
  if (!found) throw new Error(`Não encontrei «${place}».`)
  const query = new URLSearchParams({
    latitude: String(found.latitude),
    longitude: String(found.longitude),
    current: 'temperature_2m,apparent_temperature,precipitation,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '4',
  })
  const data = await get(`https://api.open-meteo.com/v1/forecast?${query}`)
  const now = data.current
  const days = data.daily.time.map(
    (day: string, i: number) =>
      `${day}: ${data.daily.temperature_2m_min[i]} a ${data.daily.temperature_2m_max[i]} °C, chuva ${data.daily.precipitation_probability_max[i]}%`,
  )
  return `${found.name}, ${found.country}\nAgora: ${now.temperature_2m} °C (sente-se ${now.apparent_temperature}), precipitação ${now.precipitation} mm, vento ${now.wind_speed_10m} km/h\n${days.join('\n')}`
}

export async function wikipedia(query: string) {
  const search = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: query, gsrlimit: '2', prop: 'extracts', exintro: '1', explaintext: '1' })
  const data = await get(`https://pt.wikipedia.org/w/api.php?${search}`, { headers: { 'User-Agent': 'OLIVIA' } })
  const pages = (Object.values(data.query?.pages ?? {}) as any[]).sort((a, b) => a.index - b.index)
  if (!pages.length) return 'Nada encontrado na Wikipédia.'
  return pages.map((p) => `${p.title}\n${p.extract.slice(0, 2000)}`).join('\n\n')
}

function token(name: 'github' | 'notion') {
  const value = getKey(name)
  if (!value) throw new Error('Falta guardar o código de acesso na página Plugins.')
  return value
}

const github = (path: string) =>
  get(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${token('github')}`, Accept: 'application/vnd.github+json', 'User-Agent': 'OLIVIA' },
  })

export async function githubNotifications() {
  const list = await github('/notifications?per_page=15')
  return list.map((n: any) => `${n.repository.full_name} · ${n.subject.type}: ${n.subject.title} (${n.reason})`).join('\n') || 'Sem notificações.'
}

export async function githubSearch(query: string) {
  const { items } = await github(`/search/issues?${new URLSearchParams({ q: query || 'is:open involves:@me', per_page: '10' })}`)
  return items.map((i: any) => `#${i.number} ${i.title} [${i.state}] ${i.html_url}`).join('\n') || 'Nada encontrado.'
}

const notion = (path: string, body?: object) =>
  get(`https://api.notion.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token('notion')}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })

const plainText = (rich: any[] = []) => rich.map((t) => t.plain_text).join('')

export async function notionSearch(query: string) {
  const { results } = await notion('/search', { query, page_size: 8, filter: { property: 'object', value: 'page' } })
  const title = (page: any) => plainText((Object.values(page.properties) as any[]).find((p) => p.type === 'title')?.title) || '(sem título)'
  return results.map((p: any) => `id=${p.id} ${title(p)}`).join('\n') || 'Nada encontrado no Notion.'
}

export async function notionRead(id: string) {
  if (!/^[0-9a-f-]{32,36}$/i.test(id)) throw new Error('Identificador de página inválido.')
  const { results } = await notion(`/blocks/${id}/children?page_size=100`)
  return results.map((b: any) => plainText(b[b.type]?.rich_text)).filter(Boolean).join('\n').slice(0, 12_000) || 'Página sem texto.'
}
