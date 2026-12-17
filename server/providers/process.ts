import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'

/**
 * Encontra o executável real de um CLI. No Windows os CLIs do npm são ficheiros
 * .cmd; lançá-los por uma shell abriria a porta a injeção de comandos.
 */
export function findCli(name: string): { command: string; args: string[] } | null {
  // O instalador do Antigravity mexe no PATH, mas uma app já aberta não dá por isso.
  if (name === 'agy' && process.env.LOCALAPPDATA) {
    const exe = join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe')
    if (existsSync(exe)) return { command: exe, args: [] }
  }
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    if (process.platform !== 'win32') {
      if (existsSync(join(dir, name))) return { command: join(dir, name), args: [] }
      continue
    }
    const exe = join(dir, `${name}.exe`)
    if (existsSync(exe)) return { command: exe, args: [] }
    const shim = join(dir, `${name}.cmd`)
    if (!existsSync(shim)) continue
    const target = [...readFileSync(shim, 'utf8').matchAll(/"%(?:~dp0|dp0%)\\?([^"]+?\.(?:js|exe))"/g)]
      .map((m) => join(dirname(shim), m[1]))
      .filter((p) => !p.endsWith('node.exe'))
      .at(-1)
    if (target) {
      return target.endsWith('.js') ? { command: nodeBinary(), args: [target] } : { command: target, args: [] }
    }
  }
  return null
}

/** Dentro da app de PC, process.execPath é o Electron e não o Node. */
export function nodeBinary(): string {
  if (!process.versions.electron) return process.execPath
  const node = findCli('node')
  if (!node) throw new Error('O Node.js não está instalado ou não está no PATH.')
  return node.command
}

/** Variáveis que um CLI herdaria se o servidor fosse lançado de dentro de outro agente. */
function cleanEnv(extra: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^(CLAUDECODE|CLAUDE_CODE_|CODEX_)/.test(key) && key !== 'CODEX_HOME') delete env[key]
  }
  // Com o PxPipe indicado, um proxy herdado faria o pedido passar duas vezes.
  if (Object.keys(extra).length) {
    for (const key of Object.keys(env)) if (/^https?_proxy$/i.test(key)) delete env[key]
  }
  return { ...env, ...extra }
}

function killTree(pid: number) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)])
  else process.kill(pid, 'SIGTERM')
}

/** Corre um CLI e devolve cada linha JSON do stdout. */
export async function* jsonLines(
  cli: string,
  args: string[],
  stdin: string,
  cwd: string,
  signal: AbortSignal,
  env: Record<string, string> = {},
  /** Deixa o stdin aberto para responder ao CLI; quem chama fecha-o com end(). */
  session?: (stdin: { write: (text: string) => void; end: () => void }) => void,
): AsyncGenerator<any> {
  const found = findCli(cli)
  if (!found) throw new Error(`O comando "${cli}" não está instalado ou não está no PATH.`)
  signal.throwIfAborted()

  const child = spawn(found.command, [...found.args, ...args], { cwd, env: cleanEnv(env), windowsHide: true })
  let stderr = ''
  let failure: Error | undefined
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-2000)))
  child.on('error', (e) => (failure = e))
  child.stdin.on('error', () => {})
  const exited = new Promise<number | null>((done) => child.on('close', done))
  const onAbort = () => child.pid && child.exitCode === null && killTree(child.pid)
  signal.addEventListener('abort', onAbort)
  if (session) {
    child.stdin.write(stdin)
    session({ write: (text) => child.stdin.write(text), end: () => child.stdin.end() })
  } else child.stdin.end(stdin)

  try {
    for await (const line of createInterface({ input: child.stdout.setEncoding('utf8') })) {
      if (!line.startsWith('{')) continue
      try {
        yield JSON.parse(line)
      } catch {
        // linha partida ou aviso do CLI
      }
    }
    const code = await exited
    signal.throwIfAborted()
    if (failure) throw failure
    if (code !== 0) throw new Error(`${cli} terminou com erro ${code}: ${stderr.trim() || 'sem detalhes'}`)
  } finally {
    signal.removeEventListener('abort', onAbort)
    onAbort()
  }
}
