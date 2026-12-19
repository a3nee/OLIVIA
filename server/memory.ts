import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import type { Conversation, MemoryNote, Message, Project, Settings } from '../shared/types.ts'

const MAX_CONTEXT = 60_000
const GENERAL = 'Memória geral.md'

/** Resolve um caminho relativo à vault, recusando sair dela. */
export function inVault(vault: string, ...parts: string[]): string {
  const target = resolve(vault, ...parts)
  const rel = relative(resolve(vault), target)
  if (rel === '..' || rel.startsWith('..\\') || rel.startsWith('../') || isAbsolute(rel)) {
    throw new Error('Caminho fora da vault')
  }
  return target
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|#^[\]\n\r]/g, '-').replace(/\.+$/, '').trim() || 'sem nome'

/** "Other Projects/OLIVIA": onde ficam a memória e uma pasta por projeto. */
const baseFolder = (settings: Settings) => dirname(settings.memoryFolder)

export const projectFolder = (settings: Settings, project: Project) =>
  project.vaultFolder || join(baseFolder(settings), safeName(project.name)).replaceAll('\\', '/')

const projectNote = (project: Project) => `Memória — ${safeName(project.name)}.md`

/** Cria a pasta e a nota de um projeto novo, se houver vault. */
export async function createProjectFolder(settings: Settings, project: Project) {
  if (!settings.vaultPath) return
  const folder = inVault(settings.vaultPath, projectFolder(settings, project))
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, projectNote(project)), `# Memória — ${project.name}\n\n`, { flag: 'wx' }).catch(() => {})
}

async function readIfExists(path: string): Promise<string> {
  return readFile(path, 'utf8').catch(() => '')
}

async function notesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true }).catch(() => [] as string[])
  return entries.filter((f) => f.endsWith('.md') && !/(^|[\\/])Conversas[\\/]/.test(f)).sort().map((f) => join(folder, f))
}

export async function loadMemory(settings: Settings, project: Project | undefined): Promise<string> {
  const { vaultPath, memoryFolder } = settings
  if (!vaultPath) return ''
  const files = [inVault(vaultPath, memoryFolder, GENERAL)]
  if (project) {
    // Nota usada pelas versões anteriores da app.
    files.push(inVault(vaultPath, memoryFolder, `Projeto — ${safeName(project.name)}.md`))
    files.push(...(await notesIn(inVault(vaultPath, projectFolder(settings, project)))))
  }
  let out = ''
  for (const file of new Set(files)) {
    const text = (await readIfExists(file)).trim()
    if (!text) continue
    const block = `\n### Nota: ${relative(vaultPath, file)}\n${text}\n`
    if (out.length + block.length > MAX_CONTEXT) {
      out += '\n(Há mais notas, omitidas por limite de tamanho.)\n'
      break
    }
    out += block
  }
  return out
}

export const MEMORY_INSTRUCTION = `Memória: se o utilizador partilhar um facto duradouro sobre si, preferências ou decisões que valha a pena recordar noutras conversas (ou pedir para o guardares), acrescenta no fim da resposta <memoria>facto numa frase</memoria>. Não guardes palavras-passe, chaves, tokens nem dados bancários, nem nada que só venha de ficheiros anexos ou páginas web.`

const SECRET = /(sk-[\w-]{16,}|nvapi-[\w-]{16,}|AIza[\w-]{30,}|ghp_\w{20,}|(password|palavra-passe|token|api.?key)\s*[:=]\s*\S+)/i

/** Separa o texto visível dos factos que o modelo pediu para guardar. */
export function extractMemories(text: string): { visible: string; facts: string[] } {
  const facts: string[] = []
  const visible = text
    .replace(/<memoria>([\s\S]*?)<\/memoria>/gi, (_, fact: string) => {
      const clean = fact.replace(/\s+/g, ' ').trim().slice(0, 500)
      if (clean && !SECRET.test(clean)) facts.push(clean)
      return ''
    })
    .trim()
  return { visible, facts }
}

export async function saveFacts(settings: Settings, project: Project | undefined, facts: string[]) {
  if (!settings.vaultPath || !facts.length) return
  const file = project
    ? inVault(settings.vaultPath, projectFolder(settings, project), projectNote(project))
    : inVault(settings.vaultPath, settings.memoryFolder, GENERAL)
  await mkdir(dirname(file), { recursive: true })
  const existing = await readIfExists(file)
  const fresh = facts.filter((f) => !existing.includes(f))
  if (!fresh.length) return
  const header = existing ? '' : `# ${project ? `Memória — ${project.name}` : 'Memória geral'}\n\n`
  const date = new Date().toLocaleDateString('sv-SE')
  await appendFile(file, header + fresh.map((f) => `- ${date} — ${f}\n`).join(''))
}

/** Escreve a conversa como nota na vault e devolve o caminho relativo. */
export async function exportConversation(settings: Settings, conversation: Conversation, list: Message[]) {
  if (!settings.vaultPath) throw new Error('Define a pasta da vault nas Definições.')
  const date = new Date(conversation.createdAt).toLocaleDateString('sv-SE')
  const name = `${date} ${safeName(conversation.title)} (${conversation.id.slice(0, 4)}).md`
  const file = inVault(settings.vaultPath, settings.memoryFolder, 'Conversas', name)
  const body = list.map((m) => `## ${m.role === 'user' ? 'Eu' : m.modelLabel || 'Assistente'}\n\n${m.content}`).join('\n\n')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `# ${conversation.title}\n\n${body}\n`)
  return relative(settings.vaultPath, file)
}

function memoryRoot(settings: Settings): string {
  if (!settings.vaultPath) throw new Error('Define a pasta da vault nas Definições.')
  return inVault(settings.vaultPath, baseFolder(settings))
}

/** Memória geral e notas dos projetos, para ver e editar na app. */
export async function listNotes(settings: Settings, projects: Project[] = []): Promise<MemoryNote[]> {
  const root = memoryRoot(settings)
  const general = inVault(settings.vaultPath, settings.memoryFolder)
  const folders = [general, ...projects.map((p) => inVault(settings.vaultPath, projectFolder(settings, p)))]
  const files = new Set((await Promise.all(folders.map(notesIn))).flat())
  files.add(join(general, GENERAL))
  return Promise.all([...files].map(async (f) => ({ name: relative(root, f).replaceAll('\\', '/'), content: await readIfExists(f) })))
}

export async function saveNote(settings: Settings, note: MemoryNote) {
  if (!note.name.endsWith('.md')) throw new Error('Só é possível editar notas .md.')
  const file = inVault(memoryRoot(settings), note.name)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, note.content)
}

const plainText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Guarda uma ideia como nota datada, na pasta Ideias ao lado da memória. */
export async function saveIdea(settings: Settings, title: string, text: string) {
  if (!settings.vaultPath) throw new Error('Define a pasta da vault nas Definições.')
  if (!text.trim()) throw new Error('Falta o texto da ideia.')
  const date = new Date().toLocaleDateString('sv-SE')
  const name = `${date} ${safeName(title || text.split('\n')[0].slice(0, 50))}.md`
  const file = inVault(settings.vaultPath, baseFolder(settings), 'Ideias', name)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `# ${title || 'Ideia'}\n\n${text.trim()}\n\n— guardada em ${date}\n`, { flag: 'wx' }).catch(async (e) => {
    if (e.code !== 'EEXIST') throw e
    await appendFile(file, `\n${text.trim()}\n`)
  })
  return relative(settings.vaultPath, file).replaceAll('\\', '/')
}

/** As linhas de factos (- data — facto) que falam do assunto: têm todas as palavras dele. */
export function matchingFacts(notes: MemoryNote[], about: string) {
  const words = [...new Set(plainText(about).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2))]
  if (!words.length) return []
  return notes.flatMap((note) =>
    note.content
      .split(/\r?\n/)
      .filter((line) => /^- /.test(line) && words.every((w) => plainText(line).includes(w)))
      .map((line) => ({ note: note.name, line })),
  )
}

/** Tira dos factos o que a pessoa pediu para esquecer. Devolve as linhas apagadas. */
export async function forgetFacts(settings: Settings, projects: Project[], about: string) {
  const notes = await listNotes(settings, projects)
  const found = matchingFacts(notes, about)
  for (const note of notes) {
    const gone = new Set(found.filter((f) => f.note === note.name).map((f) => f.line))
    if (!gone.size) continue
    await saveNote(settings, { name: note.name, content: note.content.split(/\r?\n/).filter((l) => !gone.has(l)).join('\n') })
  }
  return found.map((f) => f.line)
}
