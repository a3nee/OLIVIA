/** Rotas do assistente (lembretes, rotinas, Google) e o relógio que as faz correr. */
import { cloudflareReady } from './images.ts'
import { randomUUID } from 'node:crypto'
import { AUTO, type AssistantState, type Conversation, type Routine, type Watch } from '../shared/types.ts'
import { pluginOn, type Source } from './actions.ts'
import { send } from './chat.ts'
import { getKey, getSettings, setKey } from './config.ts'
import { warnAhead } from './agenda.ts'
import { conversations, reminders, routines, seen, watches } from './db.ts'
import { candidatesFor } from './router.ts'
import * as google from './google.ts'
import { BUILTIN_SKILLS } from './skills.ts'
import { phoneLinks, syncPhone } from './phone.ts'
import { addReminder, addRoutine, addWatch, alertFrom, nothingToSay, notify, parseDate, REPEATS, takeNotices, tick, watchDue } from './schedule.ts'

/** Corre um pedido numa conversa nova e devolve a resposta. */
async function runPrompt(title: string, prompt: string, source: Source, extra: Partial<Conversation> = {}) {
  const now = Date.now()
  const conversation: Conversation = {
    id: randomUUID(),
    title,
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
    ...extra,
  }
  conversations.save(conversation)
  let answer = ''
  let failed = ''
  await send(
    conversation,
    { content: prompt, attachments: [] },
    (event) => {
      if (event.type !== 'done') return
      answer = event.message.content
      failed = event.message.error
    },
    AbortSignal.timeout(5 * 60_000),
    source,
  )
  return { id: conversation.id, answer, failed }
}

const today = () => new Date().toLocaleDateString('pt-PT')

async function runRoutine(routine: Routine) {
  const prompt = routine.condition
    ? `${routine.prompt}\n\nSó quero ser avisado se isto se verificar: ${routine.condition}. Se não se verificar, ou não tiveres a certeza, responde apenas «NADA».`
    : routine.prompt
  const { id, answer, failed } = await runPrompt(`${routine.name} · ${today()}`, prompt, 'routine')
  if (routine.condition && !failed && nothingToSay(answer)) {
    conversations.remove(id)
    return null
  }
  return answer || failed
}

/** Só fica conversa quando há novidades. */
async function checkWatch(watch: Watch) {
  // Precisa de um modelo com pesquisa na web.
  const candidates = candidatesFor(getSettings(), true)
  const model = (candidates.find((c) => /sonnet|terra/i.test(c.model.model)) ?? candidates[0])?.model
  if (!model) throw new Error('Vigiar precisa de um modelo Claude ou ChatGPT ativo.')
  const prompt = `Estou a vigiar isto: ${watch.what}\nPesquisa agora na web. Se já se verifica, responde começando por «ALERTA:» e diz em poucas frases o que encontraste, com a fonte. Se não se verifica, ou não tens a certeza, responde apenas «AINDA NÃO».`
  const { id, answer } = await runPrompt(`Vigia: ${watch.what.slice(0, 50)}`, prompt, 'watch', { modelId: model.id, useMemory: false })
  const alert = alertFrom(answer)
  if (alert === null) return conversations.remove(id)
  notify({ title: 'Aconteceu o que pediste para vigiar', text: alert })
  watches.save({ ...watch, enabled: false })
}

let watching = false

/** Uma de cada vez, para não gastar a subscrição em paralelo. */
async function checkWatches() {
  const watch = watches.list().find((w) => watchDue(w, Date.now()))
  if (watching || !watch || !pluginOn('vigiar')) return
  watching = true
  const checked = { ...watch, last: Date.now() }
  watches.save(checked)
  await checkWatch(checked)
    .catch((e) => console.warn('Não consegui vigiar:', e.message))
    .finally(() => (watching = false))
}

let mailChecked = 0

/** Avisa dos e-mails das pessoas escolhidas. Não passa por nenhum modelo. */
async function checkMail() {
  const senders = google.senderList(getSettings().assistant.importantSenders)
  if (!senders.length || !pluginOn('gmail') || !google.connected() || Date.now() - mailChecked < 2 * 60_000) return
  mailChecked = Date.now()
  const known = new Set(seen.list().map((m) => m.id))
  for (const id of await google.unreadFrom(senders)) {
    if (known.has(id)) continue
    const { from, subject } = await google.mailSummary(id)
    seen.save({ id })
    notify({ title: 'E-mail importante', text: `De ${from}: ${subject}` })
  }
}

let clock: ReturnType<typeof setInterval> | undefined

export function startAssistant() {
  syncPhone()
  clock ??= setInterval(() => {
    try {
      tick(runRoutine)
      warnAhead(notify)
    } catch (e) {
      console.error(e)
    }
    void checkWatches()
    checkMail().catch((e) => console.warn('Não consegui ver o e-mail:', e.message))
  }, 15_000)
  // Não segura o processo aberto quando tudo o resto já fechou.
  clock.unref()
}

const state = (): AssistantState => ({
  reminders: reminders.list(),
  routines: routines.list(),
  watches: watches.list(),
  googleConnected: google.connected(),
  hasGoogleSecret: Boolean(getKey('google_secret')),
  phoneLinks: phoneLinks(),
  builtinSkills: BUILTIN_SKILLS,
  tokens: { github: Boolean(getKey('github')), notion: Boolean(getKey('notion')), cloudflare: cloudflareReady() },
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
    if (method === 'POST' && !item) addRoutine(str(input.name), str(input.prompt), str(input.time), Array.isArray(input.days) ? input.days : [], str(input.condition))
    else if (method === 'PATCH' && current) routines.save({ ...current, enabled: input.enabled === true })
    else if (method === 'DELETE' && item) routines.remove(item)
    else return
    return state()
  }

  if (id === 'watches') {
    const current = item ? watches.list().find((w) => w.id === item) : undefined
    if (method === 'POST' && !item) addWatch(str(input.what), Number(input.hours))
    else if (method === 'PATCH' && current) watches.save({ ...current, enabled: input.enabled === true, last: 0 })
    else if (method === 'DELETE' && item) watches.remove(item)
    else return
    return state()
  }

  if (id === 'token' && method === 'PUT' && (item === 'github' || item === 'notion')) {
    setKey(item, str(input.token).trim())
    return state()
  }

  if (id === 'token' && method === 'PUT' && item === 'cloudflare') {
    const token = str(input.token).trim()
    const account = str(input.account).trim()
    // O Account ID vai no endereço do pedido: só aceita o formato certo.
    if (token && !/^[0-9a-f]{32}$/i.test(account)) throw new Error('O Account ID da Cloudflare tem 32 letras e números.')
    setKey('cloudflare', token)
    setKey('cloudflare-account', token ? account : '')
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
