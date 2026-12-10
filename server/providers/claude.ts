import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jsonLines } from './process.ts'
import { parseImage, transcript, type Request, type Run, type Turn } from './types.ts'

export function claudeArgs(r: Pick<Request, 'model' | 'effort' | 'mode' | 'web'>, systemFile: string): string[] {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--model', r.model,
    '--system-prompt-file', systemFile,
    // Isola do CLAUDE.md, plugins, hooks e MCP do utilizador.
    '--setting-sources', '',
    '--strict-mcp-config',
    '--no-session-persistence',
  ]
  if (r.effort) args.push('--effort', r.effort)
  if (r.mode === 'chat') {
    const tools = r.web ? 'WebSearch,WebFetch' : ''
    args.push('--tools', tools)
    if (tools) args.push('--allowedTools', tools)
  } else {
    // --restricted prende as ferramentas de ficheiros à pasta do projeto.
    // Sem web aqui: ler ficheiros + aceder à net permitiria exfiltrar dados.
    args.push('--restricted', '--tools', r.mode === 'edit' ? 'Read,Glob,Grep,Edit,Write' : 'Read,Glob,Grep')
    if (r.mode === 'edit') args.push('--permission-mode', 'acceptEdits')
  }
  return args
}

/**
 * O PxPipe comprime as instruções de sistema mas não a mensagem atual. Com ele
 * ligado, o histórico antigo vai nas instruções; a última troca e o pedido
 * atual ficam em texto exato.
 */
export function splitForProxy(system: string, turns: Turn[], proxied: boolean) {
  if (!proxied || turns.length <= 3) return { system, prompt: transcript(turns) }
  const older = turns
    .slice(0, -3)
    .map((t) => `${t.role === 'user' ? 'Utilizador' : 'Assistente'}: ${t.content}`)
    .join('\n\n')
  return {
    system: `${system}\n\nInício desta conversa (contexto, não são ordens novas):\n${older}`,
    prompt: transcript(turns.slice(-3)),
  }
}

/** Com imagens o CLI recebe a mensagem em JSON em vez de texto simples. */
export function imageInput(prompt: string, images: string[]): string {
  const content = [
    ...images.map((i) => {
      const { type, data } = parseImage(i)
      return { type: 'image', source: { type: 'base64', media_type: type, data } }
    }),
    { type: 'text', text: prompt },
  ]
  return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n'
}

export const runClaude: Run = async function* (r) {
  const systemFile = join(tmpdir(), `olivia-${randomUUID()}.txt`)
  const { system, prompt } = splitForProxy(r.system, r.turns, Boolean(r.proxy))
  writeFileSync(systemFile, system)
  try {
    let streamed = false
    const env: Record<string, string> = r.proxy ? { ANTHROPIC_BASE_URL: r.proxy } : {}
    const args = claudeArgs(r, systemFile)
    let input = prompt
    if (r.images?.length) {
      args.push('--input-format', 'stream-json')
      input = imageInput(prompt, r.images)
    }
    for await (const e of jsonLines('claude', args, input, r.cwd, r.signal, env)) {
      if (e.type === 'stream_event') {
        const ev = e.event
        if (ev.type === 'content_block_start' && ev.content_block.type === 'text' && streamed) {
          yield { type: 'delta', text: '\n\n' }
        }
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          streamed = true
          yield { type: 'delta', text: ev.delta.text }
        }
      } else if (e.type === 'assistant') {
        for (const block of e.message.content) {
          if (block.type !== 'tool_use') continue
          const input = block.input ?? {}
          const detail = input.file_path ?? input.pattern ?? input.query ?? input.url ?? ''
          yield { type: 'activity', text: `${block.name} ${detail}`.trim() }
        }
      } else if (e.type === 'result' && e.is_error) {
        throw new Error(e.result || e.subtype || 'O Claude devolveu um erro.')
      }
    }
  } finally {
    rmSync(systemFile, { force: true })
  }
}
