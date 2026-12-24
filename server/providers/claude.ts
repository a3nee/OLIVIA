import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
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
    // Sem isto o Claude pensa, mas não diz em quê.
    '--settings', '{"showThinkingSummaries":true}',
  ]
  if (r.effort) args.push('--effort', r.effort)
  if (r.mode === 'chat') {
    const tools = r.web ? 'WebSearch,WebFetch' : ''
    args.push('--tools', tools)
    if (tools) args.push('--allowedTools', tools)
  } else {
    args.push('--tools', 'Read,Glob,Grep,Edit,Write,Bash,PowerShell,WebSearch,WebFetch')
    args.push('--add-dir', homedir())
    args.push('--permission-mode', { ask: 'manual', auto: 'auto', full: 'bypassPermissions' }[r.mode])
    // Nos outros modos os pedidos de autorização vêm para a app pelo stdin/stdout.
    if (r.mode !== 'full') args.push('--permission-prompt-tool', 'stdio')
    if (r.mode === 'ask' && r.web) args.push('--allowedTools', 'WebSearch')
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
    let thought = false
    const env: Record<string, string> = r.proxy ? { ANTHROPIC_BASE_URL: r.proxy } : {}
    const args = claudeArgs(r, systemFile)
    let input = prompt
    const interactive = r.mode === 'ask' || r.mode === 'auto'
    if (interactive || r.images?.length) {
      args.push('--input-format', 'stream-json')
      input = imageInput(prompt, r.images ?? [])
    }
    let cli: { write: (text: string) => void; end: () => void } | undefined
    const session = interactive ? (stdin: typeof cli) => void (cli = stdin) : undefined
    for await (const e of jsonLines('claude', args, input, r.cwd, r.signal, env, session)) {
      if (e.type === 'control_request') {
        const { tool_name: tool, input: wanted = {} } = e.request
        const detail = wanted.command ?? wanted.file_path ?? wanted.url ?? wanted.query ?? JSON.stringify(wanted)
        const allowed = e.request.subtype === 'can_use_tool' && Boolean(await r.approve?.(tool, String(detail)))
        const response = allowed ? { behavior: 'allow', updatedInput: wanted } : { behavior: 'deny', message: 'O utilizador recusou.' }
        cli?.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: e.request_id, response } }) + '\n')
        continue
      }
      // Sem isto o CLI fica à espera de mais mensagens.
      if (e.type === 'result') cli?.end()
      if (e.type === 'stream_event') {
        const ev = e.event
        if (ev.type === 'content_block_start' && ev.content_block.type === 'text' && streamed) {
          yield { type: 'delta', text: '\n\n' }
        }
        if (ev.type === 'content_block_start' && ev.content_block.type === 'thinking' && thought) {
          yield { type: 'thinking', text: '\n\n' }
        }
        if (ev.type === 'content_block_delta' && ev.delta.type === 'thinking_delta' && ev.delta.thinking) {
          thought = true
          yield { type: 'thinking', text: ev.delta.thinking }
        }
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          streamed = true
          yield { type: 'delta', text: ev.delta.text }
        }
      } else if (e.type === 'assistant') {
        for (const block of e.message.content) {
          if (block.type !== 'tool_use') continue
          const input = block.input ?? {}
          const detail = input.command ?? input.file_path ?? input.pattern ?? input.query ?? input.url ?? ''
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
