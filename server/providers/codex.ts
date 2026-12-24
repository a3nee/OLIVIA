import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jsonLines } from './process.ts'
import { parseImage, transcript, type Request, type Run } from './types.ts'

const DISABLED = ['plugins', 'apps', 'multi_agent', 'computer_use', 'browser_use', 'in_app_browser', 'image_generation', 'hooks']

export function codexArgs(r: Pick<Request, 'model' | 'effort' | 'mode' | 'web' | 'proxy'>, imageFiles: string[] = []): string[] {
  const args = [
    'exec',
    '--json',
    '--skip-git-repo-check',
    '--ephemeral',
    // Não carrega o config.toml nem as regras do utilizador (só o login).
    '--ignore-user-config',
    '--ignore-rules',
    '-m', r.model,
    // O Codex não sabe pedir autorização a meio: em "ask" só lê.
    ...(r.mode === 'full' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['-s', r.mode === 'auto' ? 'workspace-write' : 'read-only']),
    '-c', `web_search="${r.web && (r.mode === 'chat' || r.mode === 'full') ? 'live' : 'disabled'}"`,
  ]
  // Antes das outras opções: --image aceita vários valores e engoliria o "-" final.
  for (const file of imageFiles) args.splice(1, 0, '--image', file)
  const disabled = r.mode === 'chat' ? [...DISABLED, 'shell_tool', 'unified_exec'] : DISABLED
  for (const feature of disabled) args.push('--disable', feature)
  if (r.mode === 'ask' || r.mode === 'auto') {
    // Sem isto o config ignorado deixa o Codex sem sandbox no Windows e tudo é recusado.
    if (process.platform === 'win32') args.push('-c', 'windows.sandbox="unelevated"')
    // Por omissão o TEMP também é gravável; só a pasta do projeto deve ser.
    args.push('-c', 'sandbox_workspace_write.exclude_tmpdir_env_var=true')
    args.push('-c', 'sandbox_workspace_write.exclude_slash_tmp=true')
  }
  if (r.proxy) {
    // O PxPipe só intercepta HTTP, não os WebSockets que o Codex usa por omissão.
    const base = JSON.stringify(`${r.proxy}/backend-api/codex`)
    args.push('-c', 'model_provider="pxpipe"')
    args.push(
      '-c',
      `model_providers.pxpipe={name="pxpipe",base_url=${base},wire_api="responses",requires_openai_auth=true,supports_websockets=false}`,
    )
  }
  if (r.effort) args.push('-c', `model_reasoning_effort="${r.effort}"`)
  args.push('-')
  return args
}

export const runCodex: Run = async function* (r) {
  const prompt = `<instrucoes_do_sistema>\n${r.system}\n</instrucoes_do_sistema>\n\n${transcript(r.turns)}`
  let sent = false
  let thought = false
  const files = (r.images ?? []).map((image) => {
    const { type, data } = parseImage(image)
    const file = join(tmpdir(), `olivia-${randomUUID()}.${type.split('/')[1]}`)
    writeFileSync(file, Buffer.from(data, 'base64'))
    return file
  })
  try {
    for await (const e of jsonLines('codex', codexArgs(r, files), prompt, r.cwd, r.signal)) {
      const item = e.item
      if (e.type === 'item.completed' && item.type === 'agent_message') {
        yield { type: 'delta', text: (sent ? '\n\n' : '') + item.text }
        sent = true
      } else if (e.type === 'item.completed' && item.type === 'reasoning' && item.text) {
        yield { type: 'thinking', text: (thought ? '\n\n' : '') + item.text }
        thought = true
      } else if (e.type === 'item.started' && item.type === 'command_execution') {
        // Tira o invólucro `"…powershell.exe" -Command "…"`.
        const command = String(item.command).replace(/^"?[^"]*?(?:powershell|pwsh)(?:\.exe)?"? -Command /i, '')
        yield { type: 'activity', text: `Comando ${command.replace(/^"([\s\S]*)"$/, '$1')}` }
      } else if (e.type === 'item.completed' && item.type === 'file_change') {
        for (const change of item.changes ?? []) yield { type: 'activity', text: `Alterou ${change.path}` }
      } else if (e.type === 'item.completed' && item.type === 'web_search') {
        yield { type: 'activity', text: `Pesquisa ${item.query ?? ''}`.trim() }
      } else if (e.type === 'turn.failed') {
        throw new Error(e.error?.message ?? 'O ChatGPT devolveu um erro.')
      }
    }
  } finally {
    for (const file of files) rmSync(file, { force: true })
  }
}
