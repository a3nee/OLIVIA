/**
 * Quanto já se gastou dos limites das subscrições. São os próprios CLIs que o
 * dizem (`/usage` no Claude Code, `account/rateLimits/read` no Codex, `usage` no
 * Antigravity): a OLIVIA não toca nos logins e perguntar não gasta tokens.
 */
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import type { ProviderUsage, UsageWindow } from '../shared/types.ts'
import { DATA_DIR, getSettings } from './config.ts'
import { findCli, jsonLines } from './providers/process.ts'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "Dec 21, 11pm (Europe/Lisbon)" ou "2:20pm" → instante. null se o formato for outro. */
export function parseReset(text: string, now = new Date()): number | null {
  const found = /^(?:([A-Za-z]{3})[a-z]* (\d{1,2}),? (?:at )?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(text.trim())
  if (!found) return null
  const [, month, day, hour, minute, half] = found
  const at = new Date(now)
  if (month) {
    const index = MONTHS.indexOf(month.toLowerCase())
    if (index < 0) return null
    at.setMonth(index, Number(day))
  }
  at.setHours((Number(hour) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0), Number(minute ?? 0), 0, 0)
  if (!month && at < now) at.setDate(at.getDate() + 1)
  // Em dezembro, um "Jan 2" é do ano que vem.
  if (month && now.getTime() - at.getTime() > 180 * 86_400_000) at.setFullYear(at.getFullYear() + 1)
  return at.getTime()
}

export function parseClaude(report: string, now = new Date()): UsageWindow[] {
  return [...report.matchAll(/^Current (session|week)(?: \(([^)]+)\))?:\s*(\d+(?:\.\d+)?)% used(?:\s*·\s*resets (.+))?$/gim)].map(
    ([, kind, scope, percent, reset]) => ({
      label: kind.toLowerCase() === 'session' ? 'Sessão (5 horas)' : !scope || /all models/i.test(scope) ? 'Semanal' : `Semanal · ${scope}`,
      weekly: kind.toLowerCase() === 'week' && (!scope || /all models/i.test(scope)),
      percent: Math.round(Number(percent)),
      resetsAt: reset ? parseReset(reset, now) : null,
    }),
  )
}

export function parseCodex(result: any): UsageWindow[] {
  const limits = result?.rateLimits ?? result?.rate_limits ?? result
  return [limits?.primary, limits?.secondary].flatMap((w) => {
    const percent = w?.usedPercent ?? w?.used_percent
    if (typeof percent !== 'number') return []
    const minutes = w.windowDurationMins ?? w.window_minutes ?? 0
    const weekly = minutes >= 7 * 24 * 60
    const seconds = w.resetsAt ?? w.resets_at
    return [
      {
        label: weekly ? 'Semanal' : minutes ? `Sessão (${Math.round(minutes / 60)} horas)` : 'Limite',
        weekly,
        percent: Math.round(percent),
        resetsAt: typeof seconds === 'number' ? seconds * 1000 : null,
      },
    ]
  })
}

/** Só o grupo do Gemini: o Antigravity tem outro para o Claude e o GPT, que a OLIVIA não usa. */
export function parseAntigravity(report: any): UsageWindow[] {
  const groups: any[] = report?.command?.data?.groups ?? []
  const buckets: any[] = groups.find((g) => /gemini/i.test(g?.name))?.buckets ?? []
  return buckets.flatMap((b) => {
    if (typeof b?.remaining_fraction !== 'number') return []
    const weekly = b.window === 'weekly'
    return [
      {
        label: weekly ? 'Semanal' : b.window === '5h' ? 'Sessão (5 horas)' : 'Limite',
        weekly,
        percent: Math.round((1 - b.remaining_fraction) * 100),
        resetsAt: Date.parse(b.reset_time) || null,
      },
    ]
  })
}

async function antigravity(signal: AbortSignal): Promise<UsageWindow[]> {
  for await (const event of jsonLines('agy', ['usage', '--output-format', 'json'], '', join(DATA_DIR, 'sandbox'), signal)) {
    const windows = parseAntigravity(event)
    if (windows.length) return windows
  }
  throw new Error('O Gemini não indicou limites. Confirma que tens sessão iniciada no Antigravity («agy login»).')
}

async function claude(signal: AbortSignal): Promise<UsageWindow[]> {
  const args = ['-p', '/usage', '--output-format', 'json', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence']
  for await (const event of jsonLines('claude', args, '', join(DATA_DIR, 'sandbox'), signal)) {
    if (event.type !== 'result') continue
    // Só o comando local serve: outra coisa seria uma resposta de um modelo.
    if (event.is_error || event.local_command !== 'usage') break
    const windows = parseClaude(String(event.result))
    if (windows.length) return windows
  }
  throw new Error('O Claude não indicou limites. Confirma que tens sessão iniciada com a tua subscrição.')
}

function codex(signal: AbortSignal): Promise<UsageWindow[]> {
  return new Promise((done, fail) => {
    const cli = findCli('codex')
    if (!cli) return fail(new Error('O Codex não está instalado.'))
    const child = spawn(cli.command, [...cli.args, 'app-server'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const finish = (error: Error | null, windows: UsageWindow[] = []) => {
      signal.removeEventListener('abort', abort)
      child.kill()
      if (error) fail(error)
      else done(windows)
    }
    const abort = () => finish(new Error('O ChatGPT demorou demasiado a responder.'))
    signal.addEventListener('abort', abort)
    child.on('error', (e) => finish(e))
    child.on('close', () => finish(new Error('O Codex fechou sem responder.')))
    child.stdin.on('error', () => {})
    const send = (message: object) => child.stdin.write(JSON.stringify(message) + '\n')
    let buffer = ''
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      const lines = (buffer + data).split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        let message: any
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message.id === 1) {
          send({ method: 'initialized' })
          send({ id: 2, method: 'account/rateLimits/read' })
        }
        if (message.id !== 2) continue
        if (!message.error) finish(null, parseCodex(message.result))
        else
          finish(
            new Error(
              /deactivated_workspace|402/.test(String(message.error.message))
                ? 'A OpenAI diz que esta conta está desativada ou sem plano ativo. Confirma a tua subscrição do ChatGPT.'
                : 'Não consegui ler os limites do ChatGPT. Confirma que tens sessão iniciada no Codex.',
            ),
          )
      }
    })
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'olivia', title: 'OLIVIA', version: '1.0.0' } } })
  })
}

const READERS = {
  'claude-cli': { name: 'Claude', read: claude },
  'codex-cli': { name: 'ChatGPT', read: codex },
  'antigravity-cli': { name: 'Gemini', read: antigravity },
}

let cached: { at: number; value: Promise<ProviderUsage[]> } | undefined

/** Guarda a resposta um minuto, para abrir e fechar o painel não lançar CLIs a toda a hora. */
export function usage(fresh = false): Promise<ProviderUsage[]> {
  if (cached && Date.now() - cached.at < (fresh ? 5_000 : 60_000)) return cached.value
  const value = Promise.all(
    getSettings().providers.flatMap((p) => {
      if (!p.enabled || p.kind === 'openai') return []
      const { name, read } = READERS[p.kind]
      const base = { id: p.id, name }
      return read(AbortSignal.timeout(30_000)).then(
        (windows): ProviderUsage => ({ ...base, windows, error: '' }),
        (e: Error): ProviderUsage => ({ ...base, windows: [], error: e.message }),
      )
    }),
  )
  cached = { at: Date.now(), value }
  return value
}

export interface Limit {
  name: string
  percent: number
}

/** As subscrições que chegaram ao limite da sessão ou da semana. */
export function limitsIn(list: ProviderUsage[], limit = 95, now = Date.now()): Map<string, Limit> {
  const found = new Map<string, Limit>()
  for (const p of list)
    for (const w of p.windows) {
      // Um limite de um só modelo (p. ex. "Semanal · Opus") não fecha a subscrição toda.
      if (!(w.weekly || w.label.startsWith('Sessão')) || w.percent < limit || (w.resetsAt !== null && w.resetsAt <= now)) continue
      if ((found.get(p.id)?.percent ?? 0) < w.percent) found.set(p.id, { name: p.name, percent: w.percent })
    }
  return found
}

let known: ProviderUsage[] = []
let knownAt = 0

export function rememberUsage(value: ProviderUsage[]) {
  known = value
  knownAt = Date.now()
}

/** O que se sabe agora, sem fazer esperar; se já é antigo, vai atualizando por trás. */
export function nearLimit(): Map<string, Limit> {
  if (Date.now() - knownAt > 5 * 60_000) {
    knownAt = Date.now()
    void usage().then(
      (value) => void (known = value),
      () => {},
    )
  }
  return limitsIn(known)
}
