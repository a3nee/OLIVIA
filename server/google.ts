/**
 * E-mail (Gmail) e calendário. A pessoa cria um cliente OAuth «aplicação para
 * computador» na Google Cloud e cola o ID e o segredo nas Definições.
 */
import { keyOf } from '../shared/agenda.ts'
import type { GoogleEvent } from '../shared/types.ts'
import { createHash, randomBytes } from 'node:crypto'
import { getKey, getSettings, setKey } from './config.ts'

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ')

let login: { state: string; verifier: string; redirect: string } | undefined
let access: { token: string; until: number } | undefined

export const connected = () => Boolean(getKey('google_refresh'))

export function disconnect() {
  setKey('google_refresh', '')
  access = undefined
}

function client() {
  const id = getSettings().assistant.googleClientId.trim()
  const secret = getKey('google_secret')
  if (!id || !secret) throw new Error('Falta o ID e o segredo do cliente Google (Definições → Assistente).')
  return { id, secret }
}

/** Endereço onde a pessoa autoriza a OLIVIA. */
export function authUrl(redirect: string) {
  const { id } = client()
  login = { state: randomBytes(16).toString('hex'), verifier: randomBytes(32).toString('base64url'), redirect }
  const challenge = createHash('sha256').update(login.verifier).digest('base64url')
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state: login.state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })}`
}

async function token(params: Record<string, string>) {
  const { id, secret } = client()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
    signal: AbortSignal.timeout(15_000),
  })
  const data: any = await res.json()
  if (!res.ok) throw new Error(`A Google recusou o acesso (${data.error ?? res.status}). Volta a ligar a conta nas Definições.`)
  access = { token: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }
  return data
}

export async function finishLogin(code: string, state: string) {
  if (!login || state !== login.state) throw new Error('Pedido de ligação inválido ou antigo.')
  const { verifier, redirect } = login
  login = undefined
  const data = await token({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier })
  setKey('google_refresh', data.refresh_token)
}

/** Um pedido autorizado à Google. */
export async function googleFetch(url: string, init?: { method: string; body: unknown }): Promise<Response> {
  if (!connected()) throw new Error('A conta Google não está ligada.')
  if (!access || access.until < Date.now()) await token({ grant_type: 'refresh_token', refresh_token: getKey('google_refresh') })
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: { Authorization: `Bearer ${access!.token}`, ...(init && { 'Content-Type': 'application/json' }) },
    body: init && JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}))
    throw new Error(`A Google respondeu ${res.status}: ${data.error?.message ?? 'erro'}`)
  }
  return res
}

const call = async (url: string, init?: { method: string; body: unknown }): Promise<any> =>
  (await googleFetch(url, init)).json()

const MAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const header = (message: any, name: string) => message.payload.headers.find((h: any) => h.name.toLowerCase() === name)?.value ?? ''

export async function listMail(query = 'in:inbox') {
  const { messages = [] } = await call(`${MAIL}?${new URLSearchParams({ q: query, maxResults: '10' })}`)
  const fields = '&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
  const full = await Promise.all(messages.map((m: any) => call(`${MAIL}/${m.id}?format=metadata${fields}`)))
  if (!full.length) return 'Não há e-mails para essa pesquisa.'
  return full
    .map(
      (m: any) =>
        `id=${m.id}${m.labelIds?.includes('UNREAD') ? ' (por ler)' : ''}\nDe: ${header(m, 'from')}\nAssunto: ${header(m, 'subject')}\nData: ${header(m, 'date')}\n${m.snippet}`,
    )
    .join('\n\n')
}

/** Nomes, endereços ou domínios, sem nada que altere a pesquisa. */
export const senderList = (text: string) =>
  text
    .split(/[,;\n]/)
    .map((s) => s.replace(/[(){}":]/g, '').trim())
    .filter((s) => s.length > 2)

/** E-mails por ler, de hoje e de ontem, vindos destas pessoas. */
export async function unreadFrom(senders: string[]) {
  const from = senders.map((s) => (s.includes(' ') ? `"${s}"` : s)).join(' OR ')
  const { messages = [] } = await call(`${MAIL}?${new URLSearchParams({ q: `is:unread newer_than:2d from:(${from})`, maxResults: '10' })}`)
  return messages.map((m: any) => m.id as string)
}

export async function mailSummary(id: string) {
  const m = await call(`${MAIL}/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
  return { from: header(m, 'from').replace(/\s*<.*>$/, '').replace(/"/g, ''), subject: header(m, 'subject') }
}

/** O texto de uma mensagem, em texto simples se houver. */
export function mailText(part: any): string {
  if (part.body?.data && part.mimeType === 'text/plain') return Buffer.from(part.body.data, 'base64url').toString('utf8')
  for (const child of part.parts ?? []) {
    const text = mailText(child)
    if (text) return text
  }
  if (part.body?.data && part.mimeType === 'text/html')
    return Buffer.from(part.body.data, 'base64url')
      .toString('utf8')
      .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
  return ''
}

export async function readMail(id: string) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Identificador de e-mail inválido.')
  const m = await call(`${MAIL}/${id}?format=full`)
  return `De: ${header(m, 'from')}\nPara: ${header(m, 'to')}\nAssunto: ${header(m, 'subject')}\nData: ${header(m, 'date')}\n\n${mailText(m.payload).slice(0, 8000)}`
}

export function mimeMessage(to: string, subject: string, text: string) {
  // Uma mudança de linha nos cabeçalhos deixaria acrescentar destinatários escondidos.
  if (/[\r\n]/.test(to) || !to.includes('@')) throw new Error('Destinatário inválido.')
  return [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject.replace(/[\r\n]+/g, ' ')).toString('base64')}?=`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text).toString('base64'),
  ].join('\r\n')
}

export async function sendMail(to: string, subject: string, text: string) {
  await call(`${MAIL}/send`, { method: 'POST', body: { raw: Buffer.from(mimeMessage(to, subject, text)).toString('base64url') } })
  return `E-mail enviado para ${to}.`
}

const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

export async function listEvents(from: Date, to: Date) {
  const query = new URLSearchParams({
    timeMin: from.toISOString(),
    timeMax: to.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '30',
  })
  const { items = [] } = await call(`${EVENTS}?${query}`)
  if (!items.length) return 'Não há eventos nesse período.'
  const when = (t: any) =>
    t.dateTime ? new Date(t.dateTime).toLocaleString('pt-PT', { dateStyle: 'full', timeStyle: 'short' }) : `${t.date} (dia inteiro)`
  return items.map((e: any) => `${when(e.start)} — ${e.summary ?? '(sem título)'}${e.location ? ` (${e.location})` : ''}`).join('\n')
}

/** Os eventos de um período, em partes, para o resumo do dia. */
export async function eventItems(from: Date, to: Date, max = 20): Promise<GoogleEvent[]> {
  const query = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: String(max) })
  const { items = [] } = await call(`${EVENTS}?${query}`)
  return (items as any[]).map((e) => ({
    start: e.start?.dateTime ? new Date(e.start.dateTime).getTime() : null,
    date: e.start?.dateTime ? keyOf(new Date(e.start.dateTime)) : String(e.start?.date ?? ''),
    title: String(e.summary ?? '(sem título)'),
    place: String(e.location ?? ''),
  }))
}

/** Os e-mails por ler mais recentes, só com quem enviou e o assunto (para o ecrã Hoje). */
export async function unreadItems(count = 3) {
  const { messages = [] } = await call(`${MAIL}?${new URLSearchParams({ q: 'in:inbox is:unread', maxResults: String(count) })}`)
  const fields = '&metadataHeaders=From&metadataHeaders=Subject'
  const full = await Promise.all(messages.map((m: any) => call(`${MAIL}/${m.id}?format=metadata${fields}`)))
  return full.map((m: any) => {
    const from = header(m, 'from')
    // «Google <no-reply@accounts.google.com>» → «Google»
    const name = from.replace(/\s*<[^>]*>\s*$/, '').replace(/^"|"$/g, '').trim() || from.replace(/[<>]/g, '')
    return { from: name, subject: header(m, 'subject') || '(sem assunto)' }
  })
}

/** Quantos e-mails por ler há na caixa de entrada. */
export async function unreadCount() {
  const { resultSizeEstimate = 0 } = await call(`${MAIL}?${new URLSearchParams({ q: 'in:inbox is:unread', maxResults: '1' })}`)
  return Number(resultSizeEstimate)
}

export async function createEvent(title: string, start: Date, end: Date, place = '') {
  await call(EVENTS, {
    method: 'POST',
    body: { summary: title, location: place, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } },
  })
  return `Evento «${title}» criado.`
}
