import { addReminder, notify } from './schedule.ts'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve, sep } from 'node:path'
import { EFFORTS, type Conversation, type Project, type Settings, MODES } from '../shared/types.ts'
import { artifactsFrom } from './artifacts.ts'
import { assistantApi, startAssistant } from './assistant.ts'
import { textFrom } from './documents.ts'
import { grade } from './study.ts'
import { host } from './host.ts'
import { IMAGES } from './images.ts'
import { connected, finishLogin } from './google.ts'
import { syncPhone } from './phone.ts'
import { answerPermission, send } from './chat.ts'
import { addSuggestedModels, ensureCopies, getKey, getSettings, recovered, saveSettings, setKey } from './config.ts'
import { actionLog, backupDaily, conversations, messages, projects, weeklyUsage } from './db.ts'
import { health } from './health.ts'
import { createProjectFolder, exportConversation, listNotes, projectFolder, saveNote } from './memory.ts'
import { mediaKey, openFolder } from './pc.ts'
import { pxpipeStatus } from './pxpipe.ts'
import { usage } from './usage.ts'
import { followups, opinion, transform } from './aside.ts'
import { previewUrl } from './preview.ts'
import { runningTasks, startTask } from './tasks.ts'
import { today } from './today.ts'
import { agendaApi } from './agenda.ts'
import { pluginOn } from './actions.ts'
import { briefing } from './briefing.ts'
import { encodeSounds, SOUNDS_HEADER } from '../shared/sounds.ts'
import { azureSpeech, synthesize, type VoiceOptions, isCloud, localVoice } from './tts.ts'
import { findCli } from './providers/process.ts'
import { listRemoteModels } from './providers/openai.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const HOSTS = new Set(['localhost:5173', '127.0.0.1:5173'])
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * O servidor pode ler e alterar ficheiros, por isso só aceita pedidos da própria
 * app: bloqueia outros sites abertos no browser (CSRF e DNS rebinding).
 */
function guard(req: IncomingMessage) {
  if (!HOSTS.has(req.headers.host ?? '')) throw new HttpError(403, 'Host não permitido')
  const origin = req.headers.origin
  if (origin && !HOSTS.has(origin.replace(/^http:\/\//, ''))) throw new HttpError(403, 'Origem não permitida')
  // O som vai em binário: outro site também não o consegue mandar sem autorização.
  const allowed = req.url === '/api/hear' ? 'application/octet-stream' : 'application/json'
  if (req.method !== 'GET' && !req.headers['content-type']?.startsWith(allowed)) {
    throw new HttpError(415, 'Só são aceites pedidos JSON')
  }
}

async function raw(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 30_000_000) throw new HttpError(413, 'Pedido demasiado grande')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

const body = async (req: IncomingMessage): Promise<any> => JSON.parse((await raw(req)).toString('utf8') || '{}')

function json(res: ServerResponse, value: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(value))
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)

/** Corre algo que vai escrevendo a resposta e manda-a em direto. Um erro vai como último evento. */
async function live(res: ServerResponse, run: (emit: (event: unknown) => void, signal: AbortSignal) => Promise<void>) {
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  const emit = (event: unknown) => void (res.destroyed || res.write(`data: ${JSON.stringify(event)}\n\n`))
  try {
    await run(emit, abort.signal)
  } catch (e) {
    emit({ type: 'error', message: (e as Error).message })
  }
  res.end()
}

function conversationFrom(input: any, current: Conversation): Conversation {
  const projectId = input.projectId === undefined ? current.projectId : input.projectId
  const next: Conversation = {
    ...current,
    title: str(input.title, current.title).slice(0, 120) || current.title,
    projectId: typeof projectId === 'string' && projects.get(projectId) ? projectId : null,
    modelId: str(input.modelId, current.modelId),
    effort: EFFORTS.includes(input.effort) ? input.effort : current.effort,
    mode: MODES.includes(input.mode) ? input.mode : current.mode,
    useMemory: typeof input.useMemory === 'boolean' ? input.useMemory : current.useMemory,
    web: typeof input.web === 'boolean' ? input.web : current.web,
    pinned: typeof input.pinned === 'boolean' ? input.pinned : current.pinned,
    private: current.private ?? (input.private === true || undefined),
  }
  // Mudar de projeto muda a pasta: o acesso tem de ser escolhido outra vez.
  if (next.projectId !== current.projectId && input.mode === undefined) next.mode = 'chat'
  return next
}

function projectFrom(input: any, current: Project): Project {
  return {
    ...current,
    name: str(input.name, current.name).trim().slice(0, 80) || current.name,
    instructions: str(input.instructions, current.instructions),
    workdir: str(input.workdir, current.workdir).trim(),
  }
}

const fromPcm = (sound: Buffer) => Float32Array.from({ length: sound.length >> 1 }, (_, i) => sound.readInt16LE(i * 2) / 32768)

/** A voz escolhida; as do Azure só servem com chave. */
function voiceOptions(): VoiceOptions {
  const { voice, voiceSpeed, azureRegion } = getSettings()
  const key = getKey('azure')
  const wanted = voice ?? (key ? 'raquel' : 'f07')
  const chosen = isCloud(wanted) && !key ? 'f07' : wanted
  const speed = Math.min(1.4, Math.max(0.7, Number(voiceSpeed) || 1))
  return { voice: chosen, speed, azure: { key, region: azureRegion ?? 'westeurope', voice: chosen === 'fernanda' ? 'fernanda' : 'raquel', speed } }
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const [resource, id, action] = path.split('/').slice(2).map(decodeURIComponent)
  const method = req.method

  if (resource === 'state' && method === 'GET') {
    return json(res, { settings: getSettings(), projects: projects.list(), conversations: conversations.list() })
  }

  if (resource === 'speak' && method === 'POST') {
    const text = str((await body(req)).text).trim().slice(0, 5000)
    if (!text) throw new HttpError(400, 'Nada para ler')
    const { audio, type, sounds } = await synthesize(text, voiceOptions())
    const timed = encodeSounds(sounds)
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': audio.length, ...(timed && { [SOUNDS_HEADER]: timed }) })
    return res.end(audio)
  }

  // Ouvir: recebe o som (mono, 16 kHz, 16 bits) e devolve o texto. Sem som, só prepara o modelo.
  if (resource === 'hear') {
    const ears = await import('./parakeet.ts')
    if (method === 'GET') return json(res, ears.earsStatus())
    if (method === 'POST') {
      const sound = await raw(req)
      if (!sound.length) return await ears.prepareEars(), json(res, { text: '' })
      return json(res, { text: await ears.transcribe(fromPcm(sound)) })
    }
  }

  // «Adiar 10 min» no aviso de um lembrete.
  if (resource === 'reminders' && id === 'snooze' && method === 'POST') {
    const input = await body(req)
    const minutes = Math.min(24 * 60, Math.max(1, Number(input.minutes) || 10))
    addReminder(str(input.text).slice(0, 500) || 'Lembrete', new Date(Date.now() + minutes * 60_000), '')
    return json(res, {})
  }

  if (resource === 'permissions' && id && method === 'POST') {
    answerPermission(id, (await body(req)).allow === true)
    return json(res, {})
  }

  if (resource === 'voice') {
    if (id === 'key' && method === 'PUT') {
      setKey('azure', str((await body(req)).key).trim())
      return json(res, getSettings())
    }
    // Ao ligar o modo de voz: descarrega e carrega a voz sem fazer esperar.
    if (id === 'prepare' && method === 'POST') {
      void localVoice(voiceOptions().voice).then((v) => v.prepare()).catch((e) => console.warn('Voz local indisponível:', e.message))
      return json(res, {})
    }
    // Testa a chave: aqui um erro não passa para a voz de reserva.
    if (id === 'test' && method === 'POST') {
      const { voice, azure } = voiceOptions()
      if (isCloud(voice)) await azureSpeech('Olá.', azure)
      // A voz local: espera que esteja pronta.
      else await (await localVoice(voice)).prepare()
      return json(res, {})
    }
  }

  if (resource === 'log') {
    if (method === 'GET') return json(res, actionLog.list())
    if (method === 'DELETE') return actionLog.clear(), json(res, {})
  }
  if (resource === 'history' && method === 'GET') return json(res, weeklyUsage())
  if (resource === 'health' && method === 'GET') return json(res, await health())
  if (resource === 'usage' && method === 'GET') return json(res, await usage(id === 'fresh'))

  if (resource === 'today' && method === 'GET') {
    return json(res, await today((new URL(req.url!, 'http://localhost').searchParams.get('local') ?? '').slice(0, 100)))
  }

  // A localidade é escolhida no ecrã Hoje; as ações do tempo precisam dela.
  if (resource === 'place' && method === 'PUT') {
    const settings = getSettings()
    saveSettings({ ...settings, assistant: { ...settings.assistant, place: str((await body(req)).place).trim().slice(0, 100) } })
    return json(res, {})
  }

  // As teclas de música e volume, para os botões da ilha.
  if (resource === 'media') {
    const available = process.platform === 'win32' && getSettings().assistant.pcControl
    if (method === 'GET') return json(res, { available })
    if (method === 'POST') {
      if (!available) throw new HttpError(403, 'O controlo do computador está desligado nas Definições.')
      await mediaKey(str((await body(req)).command))
      return json(res, {})
    }
  }

  if (resource === 'briefing' && method === 'GET') {
    return json(res, await briefing((new URL(req.url!, 'http://localhost').searchParams.get('local') ?? '').slice(0, 100)))
  }

  if (resource === 'agenda') {
    const input = method === 'GET' ? {} : await body(req)
    const result = await agendaApi(method!, id ?? '', action ?? '', input, new URL(req.url!, 'http://localhost').searchParams, connected() && pluginOn('calendar'))
    if (result) return json(res, result)
  }

  if (resource === 'tasks') {
    if (method === 'GET') return json(res, runningTasks())
    if (method === 'POST') {
      const input = await body(req)
      return json(res, startTask(str(input.content), { modelId: str(input.modelId), effort: input.effort, projectId: str(input.projectId) || undefined }), 201)
    }
  }

  if (resource === 'transform' && method === 'POST') {
    const input = await body(req)
    return live(res, (emit, signal) => transform(str(input.text), str(input.instruction), emit, signal))
  }

  if (resource === 'artifacts' && method === 'GET') {
    const all = conversations.list().flatMap((c) => artifactsFrom(c, messages.list(c.id)))
    return json(res, all.sort((a, b) => b.createdAt - a.createdAt).slice(0, 200))
  }

  if (resource === 'study' && id === 'grade' && method === 'POST') return json(res, await grade((await body(req)).items))

  // Um PDF ou Word anexado: o modelo recebe só o texto.
  if (resource === 'extract' && method === 'POST') {
    const input = await body(req)
    const name = str(input.name)
    if (!/\.(pdf|docx)$/i.test(name)) throw new HttpError(400, 'Só leio PDF e Word (.docx).')
    const text = await textFrom(name, Buffer.from(str(input.data), 'base64')).catch(() => {
      throw new HttpError(400, `Não consegui ler ${name}. Pode estar protegido ou estragado.`)
    })
    return json(res, { text: text.trim() })
  }

  if (resource === 'images' && method === 'GET') {
    const file = join(IMAGES, id ?? '')
    if (!/^[\w-]+\.(jpg|png)$/.test(id ?? '') || !existsSync(file)) throw new HttpError(404, 'Imagem não encontrada')
    res.writeHead(200, { 'Content-Type': id!.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=31536000' })
    return createReadStream(file).pipe(res)
  }

  if (resource === 'assistant') {
    // A Google devolve aqui a pessoa depois de ela autorizar.
    if (id === 'callback' && method === 'GET') {
      const query = new URL(req.url!, 'http://localhost').searchParams
      let message = 'Conta Google ligada. Podes fechar esta página.'
      try {
        await finishLogin(query.get('code') ?? '', query.get('state') ?? '')
      } catch (e) {
        message = (e as Error).message
      }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(message)
    }
    const input = method === 'GET' ? {} : await body(req)
    const result = await assistantApi(method!, id, action, input, req.headers.host!)
    if (result !== undefined) return json(res, result)
  }

  if (resource === 'search' && method === 'POST') {
    const term = str((await body(req)).term).trim()
    return json(res, term ? messages.search(term) : [])
  }

  if (resource === 'memory') {
    if (method === 'GET') return json(res, await listNotes(getSettings(), projects.list()))
    if (method === 'PUT') {
      const input = await body(req)
      await saveNote(getSettings(), { name: str(input.name), content: str(input.content) })
      return json(res, {})
    }
  }

  if (resource === 'pxpipe' && method === 'GET') return json(res, await pxpipeStatus(getSettings().pxpipe))

  if (resource === 'settings' && method === 'PUT') {
    const input = (await body(req)) as Settings
    if (!Array.isArray(input.providers) || !Array.isArray(input.models)) throw new HttpError(400, 'Definições inválidas')
    saveSettings({ ...getSettings(), ...input })
    syncPhone()
    host.setStartup?.(getSettings().assistant.startup)
    host.setShortcuts?.(getSettings().shortcuts)
    return json(res, getSettings())
  }

  if (resource === 'providers' && id) {
    const provider = getSettings().providers.find((p) => p.id === id)
    if (!provider) throw new HttpError(404, 'Fornecedor desconhecido')
    if (action === 'key' && method === 'PUT') {
      const key = str((await body(req)).key).trim()
      setKey(id, key)
      if (key) addSuggestedModels(id)
      return json(res, getSettings())
    }
    if (action === 'models' && method === 'GET') {
      if (provider.kind === 'openai') return json(res, await listRemoteModels(provider))
      return json(res, [])
    }
    if (action === 'status' && method === 'GET') {
      const cli = { 'claude-cli': 'claude', 'codex-cli': 'codex', 'antigravity-cli': 'agy', openai: '' }[provider.kind]
      return json(res, { installed: provider.kind === 'openai' || Boolean(findCli(cli)) })
    }
  }

  if (resource === 'projects') {
    if (!id && method === 'POST') {
      const empty: Project = { id: randomUUID(), name: 'Novo projeto', instructions: '', vaultFolder: '', workdir: '', createdAt: Date.now() }
      const project = projectFrom(await body(req), empty)
      // A pasta na vault é sempre automática, a partir do nome.
      project.vaultFolder = projectFolder(getSettings(), project)
      await createProjectFolder(getSettings(), project)
      projects.save(project)
      return json(res, project, 201)
    }
    const current = id ? projects.get(id) : undefined
    if (!current) throw new HttpError(404, 'Projeto não encontrado')
    if (action === 'open' && method === 'POST') {
      // Só abre uma pasta: um caminho para um programa seria executado pelo Explorador.
      if (!current.workdir || !existsSync(current.workdir) || !statSync(current.workdir).isDirectory()) throw new HttpError(404, 'A pasta deste projeto já não existe.')
      openFolder(current.workdir)
      return json(res, {})
    }
    if (action === 'preview' && method === 'GET') return json(res, { url: await previewUrl(current.workdir) })
    if (method === 'PATCH') {
      const project = projectFrom(await body(req), current)
      projects.save(project)
      return json(res, project)
    }
    if (method === 'DELETE') {
      projects.remove(current.id)
      return json(res, {})
    }
  }

  if (resource === 'conversations') {
    if (!id && method === 'POST') {
      const input = await body(req)
      const now = Date.now()
      const empty: Conversation = {
        id: randomUUID(), title: 'Nova conversa', projectId: null, modelId: '', effort: 'medium',
        mode: 'chat', useMemory: true, web: false, pinned: false, createdAt: now, updatedAt: now,
      }
      const conversation = conversationFrom({ ...input, mode: input.mode ?? 'chat' }, empty)
      conversations.save(conversation)
      return json(res, conversation, 201)
    }
    const current = id ? conversations.get(id) : undefined
    if (!current) throw new HttpError(404, 'Conversa não encontrada')

    if (!action && method === 'GET') return json(res, messages.list(current.id))
    if (!action && method === 'DELETE') {
      conversations.remove(current.id)
      return json(res, {})
    }
    if (!action && method === 'PATCH') {
      const next = conversationFrom(await body(req), current)
      conversations.save(next)
      return json(res, next)
    }
    if (action === 'export' && method === 'POST') {
      return json(res, { path: await exportConversation(getSettings(), current, messages.list(current.id)) })
    }
    if (action === 'followups' && method === 'POST') return json(res, { questions: await followups(current) })
    if (action === 'opinion' && method === 'POST') {
      const input = await body(req)
      return live(res, (emit, signal) => opinion(current, str(input.messageId), str(input.modelId), emit, signal))
    }
    if (action === 'send' && method === 'POST') {
      const input = await body(req)
      const attachments = (Array.isArray(input.attachments) ? input.attachments : []).map((a: any) => ({
        name: str(a.name, 'ficheiro'),
        text: str(a.text),
        ...(str(a.image).startsWith('data:image/') ? { image: a.image as string } : {}),
      }))
      const content = str(input.content)
      if (!content.trim() && !attachments.length) throw new HttpError(400, 'Mensagem vazia')

      const abort = new AbortController()
      res.on('close', () => abort.abort())
      const emit = (event: unknown) => {
        if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
        if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`)
      }
      const options = { replaceFrom: str(input.replaceFrom) || undefined, modelId: str(input.modelId) || undefined, voice: input.voice === true }
      await send(current, { content, attachments, ...options }, emit, abort.signal)
      return res.end()
    }
  }

  throw new HttpError(404, 'Rota desconhecida')
}

function serveStatic(res: ServerResponse, path: string) {
  let file = resolve(DIST, '.' + path)
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html')
  if (!existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Interface não construída. Corre: npm run build')
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}

const copyNow = () => void backupDaily().catch((e) => console.warn('Não consegui copiar as conversas:', e.message))

/** Arranca o servidor só neste PC e devolve a porta usada (0 = uma livre). */
export function startServer(port: number): Promise<number> {
  const server = createServer(async (req, res) => {
    try {
      guard(req)
      const path = new URL(req.url ?? '/', 'http://localhost').pathname
      if (path.startsWith('/api/')) await api(req, res, path)
      else serveStatic(res, path)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (res.headersSent) res.end()
      else json(res, { error: (e as Error).message }, status)
      if (status === 500) console.error(e)
    }
  })
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, '127.0.0.1', () => {
      const actual = (server.address() as AddressInfo).port
      HOSTS.add(`127.0.0.1:${actual}`).add(`localhost:${actual}`)
      // As conversas privadas não sobrevivem ao fecho da app.
      for (const c of conversations.list()) if (c.private) conversations.remove(c.id)
      startAssistant()
      ensureCopies()
      for (const text of recovered.splice(0)) notify({ title: 'Dados recuperados', text })
      copyNow()
      // De hora a hora, porque a app pode ficar semanas aberta; só há uma cópia por dia.
      setInterval(copyNow, 3_600_000).unref()
      done(actual)
    })
  })
}
