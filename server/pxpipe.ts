import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { PxpipeSettings, PxpipeStatus } from '../shared/types.ts'
import { DATA_DIR } from './config.ts'
import { nodeBinary } from './providers/process.ts'

/**
 * O PxPipe é um proxy local que envia o contexto grande como imagens para gastar
 * menos tokens. A OLIVIA usa a sua própria instância (porta e registo próprios)
 * para não mexer nas que o VS Code ou outros programas tenham aberto.
 */
const MODELS = 'gpt-6,gpt-5.6-sol,gpt-5.6-luna,gpt-5.6-terra,gpt-5.5,claude-fable-5,claude-opus-5-5'

let child: ChildProcess | undefined
let starting: Promise<string | null> | undefined

const url = (settings: PxpipeSettings) => `http://127.0.0.1:${settings.port}`
const entry = (settings: PxpipeSettings) => join(settings.path, 'dist', 'node.js')

async function stats(base: string): Promise<any> {
  try {
    const res = await fetch(`${base}/proxy-stats`, { signal: AbortSignal.timeout(1500) })
    const body: any = res.ok ? await res.json() : null
    return typeof body?.saved_input_tokens === 'number' ? body : null
  } catch {
    return null
  }
}

async function start(settings: PxpipeSettings): Promise<string | null> {
  const base = url(settings)
  if (await stats(base)) return base
  if (!existsSync(entry(settings))) return null

  child = spawn(nodeBinary(), [entry(settings)], {
    cwd: settings.path,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(settings.port),
      // O ChatGPT com subscrição não usa api.openai.com.
      OPENAI_UPSTREAM: 'https://chatgpt.com',
      PXPIPE_MODELS: MODELS,
      PXPIPE_SESSION_STATE: 'off',
      PXPIPE_LOG: join(DATA_DIR, 'pxpipe-events.jsonl'),
    },
  })
  child.on('error', () => {})
  child.unref()

  for (let i = 0; i < 25; i++) {
    await new Promise((done) => setTimeout(done, 200))
    if (await stats(base)) return base
  }
  stopPxpipe()
  return null
}

/** Endereço do proxy, arrancando-o se for preciso; null se não estiver disponível. */
export function ensurePxpipe(settings: PxpipeSettings): Promise<string | null> {
  starting ??= start(settings).finally(() => (starting = undefined))
  return starting
}

export function stopPxpipe() {
  child?.kill()
  child = undefined
}

process.on('exit', stopPxpipe)

export async function pxpipeStatus(settings: PxpipeSettings): Promise<PxpipeStatus> {
  const found = await stats(url(settings))
  return {
    installed: existsSync(entry(settings)),
    running: Boolean(found),
    requests: found?.requests ?? 0,
    savedTokens: found?.saved_input_tokens ?? 0,
    savedPercent: found?.saved_pct ?? 0,
  }
}
