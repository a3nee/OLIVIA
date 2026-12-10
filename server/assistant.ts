/** Rotas do assistente (lembretes, rotinas, Google) e o relógio que as faz correr. */
import { randomUUID } from 'node:crypto'
import { AUTO, type AssistantState, type Conversation, type Routine } from '../shared/types.ts'
import { send } from './chat.ts'
import { getKey, setKey } from './config.ts'
import { conversations, reminders, routines } from './db.ts'
import * as google from './google.ts'
import { phoneLinks, syncPhone } from './phone.ts'
import { addReminder, addRoutine, parseDate, REPEATS, takeNotices, tick } from './schedule.ts'

/** Corre o pedido de uma rotina numa conversa nova e devolve a resposta. */
async function runRoutine(routine: Routine) {
  const now = Date.now()
  const conversation: Conversation = {
    id: randomUUID(),
    title: `${routine.name} · ${new Date().toLocaleDateString('pt-PT')}`,
    projectId: null,
    modelId: AUTO,
    effort: 'medium',
    // Sem ninguém a ver, não mexe em ficheiros.
    mode: 'chat',
    useMemory: true,
    web: true,
    pinned: false,
    createdAt: now,
    updatedAt: now,
  }
  conversations.save(conversation)
  let answer = ''
  await send(
    conversation,
    { content: routine.prompt, attachments: [] },
    (event) => {
      if (event.type === 'done') answer = event.message.content || event.message.error
    },
    AbortSignal.timeout(5 * 60_000),
    'routine',
  )
  return answer
}

let clock: ReturnType<typeof setInterval> | undefined

export function startAssistant() {
  syncPhone()
  clock ??= setInterval(() => {
    try {
      tick(runRoutine)
    } catch (e) {
      console.error(e)
    }
  }, 15_000)
  // Não segura o processo aberto quando tudo o resto já fechou.
  clock.unref()
}

const state = (): AssistantState => ({
  reminders: reminders.list(),
  routines: routines.list(),
  googleConnected: google.connected(),
  hasGoogleSecret: Boolean(getKey('google_secret')),
  phoneLinks: phoneLinks(),
})

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Devolve o que responder, ou undefined se a rota não existe. */
export async function assistantApi(method: string, id: string, item: string, input: any, host: string): Promise<unknown> {
  if (!id && method === 'GET') return state()
  if (id === 'notices' && method === 'GET') return takeNotices()

  if (id === 'reminders') {
    if (method === 'POST') addReminder(str(input.text), parseDate(input.at), REPEATS.includes(input.repeat) ? input.repeat : '')
    else if (method === 'DELETE' && item) reminders.remove(item)
    else return
    return state()
  }

  if (id === 'routines') {
    const current = item ? routines.list().find((r) => r.id === item) : undefined
    if (method === 'POST' && !item) addRoutine(str(input.name), str(input.prompt), str(input.time), Array.isArray(input.days) ? input.days : [])
    else if (method === 'PATCH' && current) routines.save({ ...current, enabled: input.enabled === true })
    else if (method === 'DELETE' && item) routines.remove(item)
    else return
    return state()
  }

  if (id === 'google') {
    if (method === 'PUT') setKey('google_secret', str(input.secret).trim())
    else if (method === 'POST') return { url: google.authUrl(`http://${host}/api/assistant/callback`) }
    else if (method === 'DELETE') google.disconnect()
    else return
    return state()
  }
}
