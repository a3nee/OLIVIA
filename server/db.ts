import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import type { AgendaItem, Break, Conversation, Lesson, LogEntry, Message, Project, Reminder, Routine, Watch, WeekUsage } from '../shared/types.ts'
import { DATA_DIR, recovered, setAside } from './config.ts'

const FILE = join(DATA_DIR, 'olivia.db')
const COPIES = join(DATA_DIR, 'copias')
const KEEP_COPIES = 3

const copies = () => (existsSync(COPIES) ? readdirSync(COPIES).filter((f) => /^olivia-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort() : [])

const SCHEMA = `
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT UNIQUE NOT NULL,
    conversation_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS routines (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS agenda (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS breaks (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS actionlog (seq INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS summaries (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS messages_conv ON messages (conversation_id, seq);
`

function open() {
  const opened = new DatabaseSync(FILE)
  try {
    opened.exec(SCHEMA)
    return opened
  } catch (e) {
    opened.close()
    throw e
  }
}

/** Abre as conversas; se o ficheiro estiver estragado, põe-no de lado e usa a cópia mais recente. */
function openOrRestore() {
  try {
    return open()
  } catch (e) {
    // 11 e 26: ficheiro estragado. Outros erros (bloqueado, sem espaço) não se resolvem assim.
    if (![11, 26].includes((e as { errcode?: number }).errcode ?? 0)) throw e
  }
  for (const suffix of ['', '-journal', '-wal', '-shm']) setAside(FILE + suffix)
  const last = copies().at(-1)
  if (last) copyFileSync(join(COPIES, last), FILE)
  recovered.push(last ? `Conversas: o ficheiro estava estragado e foi reposta a cópia de ${last.slice(7, 17)}.` : 'Conversas: o ficheiro estava estragado e não havia cópia. Ficou guardado ao lado, na pasta de dados.')
  console.warn(recovered.at(-1))
  return open()
}

const db = openOrRestore()

/** Uma cópia por dia, sem conversas privadas. Devolve se fez uma cópia nova. */
export async function backupDaily(now = new Date()): Promise<boolean> {
  const name = `olivia-${now.toLocaleDateString('sv-SE')}.db`
  const hasPrivate = () => conversations.list().some((c) => c.private)
  // Com uma conversa privada aberta fica para depois.
  if (existsSync(join(COPIES, name)) || hasPrivate()) return false
  mkdirSync(COPIES, { recursive: true })
  const partial = join(COPIES, 'a-copiar.tmp')
  rmSync(partial, { force: true })
  try {
    await backup(db, partial)
    if (hasPrivate()) return false
    // Uma cópia estragada nunca toma o lugar das boas.
    const copy = new DatabaseSync(partial, { readOnly: true })
    try {
      if (copy.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw new Error('A cópia das conversas não passou na verificação.')
    } finally {
      copy.close()
    }
    renameSync(partial, join(COPIES, name))
  } finally {
    rmSync(partial, { force: true })
  }
  for (const old of copies().slice(0, -KEEP_COPIES)) rmSync(join(COPIES, old), { force: true })
  return true
}

type Table = 'lessons' | 'agenda' | 'breaks' | 'projects' | 'conversations' | 'reminders' | 'routines' | 'watches' | 'seen' | 'summaries'

function all<T>(table: Table): T[] {
  return db.prepare(`SELECT data FROM ${table}`).all().map((r) => JSON.parse(r.data as string) as T)
}

function get<T>(table: Table, id: string): T | undefined {
  const row = db.prepare(`SELECT data FROM ${table} WHERE id = ?`).get(id)
  return row ? (JSON.parse(row.data as string) as T) : undefined
}

function put(table: Table, value: { id: string }) {
  db.prepare(`INSERT OR REPLACE INTO ${table} (id, data) VALUES (?, ?)`).run(value.id, JSON.stringify(value))
}

export const projects = {
  list: () => all<Project>('projects').sort((a, b) => a.name.localeCompare(b.name)),
  get: (id: string) => get<Project>('projects', id),
  save: (p: Project) => put('projects', p),
  /** As conversas do projeto passam para "sem projeto". */
  remove(id: string) {
    for (const c of conversations.list().filter((c) => c.projectId === id)) {
      conversations.save({ ...c, projectId: null, mode: 'chat' })
    }
    db.prepare('DELETE FROM projects WHERE id = ?').run(id)
  },
}

/** Os antigos modos "ler" e "editar" passam a pedir autorização. */
const upgrade = (c: Conversation): Conversation => (['read', 'edit'].includes(c.mode) ? { ...c, mode: 'ask' } : c)

export const conversations = {
  list: () => all<Conversation>('conversations').map(upgrade).sort((a, b) => b.updatedAt - a.updatedAt),
  get: (id: string) => {
    const found = get<Conversation>('conversations', id)
    return found && upgrade(found)
  },
  save: (c: Conversation) => put('conversations', c),
  remove(id: string) {
    db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(id)
    summaries.remove(id)
    db.prepare('DELETE FROM conversations WHERE id = ?').run(id)
  },
}

const store = <T extends { id: string }>(table: Table) => ({
  list: () => all<T>(table),
  save: (value: T) => put(table, value),
  remove: (id: string) => void db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id),
})

export const reminders = {
  ...store<Reminder>('reminders'),
  list: () => all<Reminder>('reminders').sort((a, b) => a.at - b.at),
}
export const lessons = {
  ...store<Lesson>('lessons'),
  /** Troca o horário todo de uma vez: ou fica o novo inteiro, ou o antigo. */
  replace(next: Lesson[]) {
    db.exec('BEGIN')
    try {
      db.exec('DELETE FROM lessons')
      for (const lesson of next) put('lessons', lesson)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  },
}
export const agendaItems = store<AgendaItem>('agenda')
export const breaks = store<Break>('breaks')
export const routines = store<Routine>('routines')
export const watches = store<Watch>('watches')
/** O início resumido de cada conversa longa, até à mensagem `upTo` (inclusive). */
export const summaries = {
  ...store<{ id: string; upTo: string; text: string }>('summaries'),
  get: (id: string) => get<{ id: string; upTo: string; text: string }>('summaries', id),
}
/** E-mails de que já se avisou. */
export const seen = store<{ id: string }>('seen')

/** O que a OLIVIA fez no PC: fica guardado para a pessoa poder ver. */
export const actionLog = {
  add(entry: LogEntry) {
    db.prepare('INSERT INTO actionlog (data) VALUES (?)').run(JSON.stringify(entry))
    // Guarda só as últimas 2000.
    db.prepare('DELETE FROM actionlog WHERE seq <= (SELECT MAX(seq) FROM actionlog) - 2000').run()
  },
  list: (limit = 200) =>
    db
      .prepare('SELECT data FROM actionlog ORDER BY seq DESC LIMIT ?')
      .all(limit)
      .map((r) => JSON.parse(r.data as string) as LogEntry),
  clear: () => void db.exec('DELETE FROM actionlog'),
}

/** Segunda-feira, 00:00, da semana de uma data. */
export function weekStart(at: number): number {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** Pedidos e ações por semana, nas últimas `weeks` semanas (da mais antiga para a atual). */
export function weeklyUsage(weeks = 8, now = Date.now()): WeekUsage[] {
  const first = weekStart(now - (weeks - 1) * 7 * 86_400_000)
  const found = new Map<number, WeekUsage>()
  for (let i = 0; i < weeks; i++) {
    const d = new Date(first)
    d.setDate(d.getDate() + i * 7)
    found.set(d.getTime(), { start: d.getTime(), prompts: 0, actions: 0 })
  }
  for (const row of db.prepare('SELECT data FROM messages').iterate()) {
    const m = JSON.parse(row.data as string) as Message
    if (m.role !== 'user') continue
    const week = found.get(weekStart(m.createdAt))
    if (week) week.prompts++
  }
  for (const row of db.prepare('SELECT data FROM actionlog').iterate()) {
    const e = JSON.parse(row.data as string) as LogEntry
    const week = found.get(weekStart(e.at))
    if (week && !e.read) week.actions++
  }
  return [...found.values()]
}

export const messages = {
  list: (conversationId: string) =>
    db
      .prepare('SELECT data FROM messages WHERE conversation_id = ? ORDER BY seq')
      .all(conversationId)
      .map((r) => JSON.parse(r.data as string) as Message),
  /** Conversas cujo texto contém o termo. */
  search(term: string): string[] {
    const needle = term.toLocaleLowerCase('pt')
    const found = new Set<string>()
    for (const row of db.prepare('SELECT data FROM messages').iterate()) {
      const m = JSON.parse(row.data as string) as Message
      const text = [m.content, ...m.attachments.map((a) => a.name)].join(' ')
      if (text.toLocaleLowerCase('pt').includes(needle)) found.add(m.conversationId)
    }
    return [...found]
  },
  add(m: Omit<Message, 'id' | 'createdAt'>): Message {
    const full: Message = { ...m, id: randomUUID(), createdAt: Date.now() }
    db.prepare('INSERT INTO messages (id, conversation_id, data) VALUES (?, ?, ?)').run(
      full.id,
      full.conversationId,
      JSON.stringify(full),
    )
    return full
  },
  /** Apaga a mensagem indicada e todas as seguintes (editar / repetir). */
  truncateFrom(conversationId: string, messageId: string) {
    db.prepare(
      `DELETE FROM messages WHERE conversation_id = ?
       AND seq >= (SELECT seq FROM messages WHERE id = ? AND conversation_id = ?)`,
    ).run(conversationId, messageId, conversationId)
    // Um resumo que inclua mensagens apagadas vai com elas.
    const summary = summaries.get(conversationId)
    if (summary && !db.prepare('SELECT 1 FROM messages WHERE id = ?').get(summary.upTo)) summaries.remove(conversationId)
  },
}
