/**
 * Gemini com a subscrição Google AI Pro, pelo Antigravity CLI (`agy`) em modo
 * sem interface. O login é o do próprio CLI: a OLIVIA nunca vê o token.
 */
import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jsonLines } from './process.ts'
import { transcript, type Request, type Run } from './types.ts'

/** Por agora o Gemini só conversa: não mexe em ficheiros nem corre comandos. */
export function antigravitySettings(web: boolean) {
  const denied = ['command(*)', 'read_file(*)', 'write_file(*)', 'execute_url(*)', 'mcp(*)']
  return { permissions: { deny: web ? denied : [...denied, 'read_url(*)'] } }
}

export function antigravityArgs(r: Pick<Request, 'model' | 'effort'>, settingsFile: string): string[] {
  return [
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    // No Antigravity o nível de esforço faz parte do nome do modelo.
    '--model', r.effort ? `${r.model}-${r.effort}` : r.model,
    '--settings', settingsFile,
    '--disable-slash-commands',
  ]
}

export function antigravityFailure(message: string): Error {
  if (/authenticat|not signed in|login required/i.test(message)) return new Error('Falta iniciar sessão no Gemini. Abre o PowerShell, escreve «agy login» e entra com a tua conta Google.')
  if (/quota|rate limit|resource.?exhausted|429/i.test(message)) return new Error('Chegaste ao limite da tua subscrição do Gemini. Tenta mais tarde ou escolhe outro modelo.')
  return new Error(message || 'O Gemini devolveu um erro.')
}

export const runAntigravity: Run = async function* (r) {
  const settingsFile = join(tmpdir(), `olivia-${randomUUID()}.json`)
  writeFileSync(settingsFile, JSON.stringify(antigravitySettings(r.web)))
  // Não há opção para as instruções de sistema: vão à frente do pedido.
  const note = r.images?.length ? '\n\n(A pessoa anexou imagens, mas por esta ligação não as recebes. Diz-lho se forem precisas.)' : ''
  const prompt = `<instrucoes_do_sistema>\n${r.system}\n</instrucoes_do_sistema>\n\n${transcript(r.turns)}${note}`
  const input = JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n'
  try {
    let streamed = false
    for await (const e of jsonLines('agy', antigravityArgs(r, settingsFile), input, r.cwd, r.signal)) {
      if (e.event === 'step_update') {
        const step = e.step_update
        if (step.step_type === 'agent_response' && step.text_delta) {
          streamed = true
          yield { type: 'delta', text: step.text_delta }
        } else if (step.step_type === 'tool' && step.state === 'DONE' && !step.tool_info?.error) {
          yield { type: 'activity', text: String(step.tool_name ?? step.tool_info?.name ?? 'ferramenta') }
        }
      } else if (e.event === 'result') {
        if (e.result?.status !== 'SUCCESS') throw antigravityFailure(String(e.result?.error ?? ''))
        if (!streamed && e.result.response) yield { type: 'delta', text: e.result.response }
      }
    }
  } catch (e) {
    throw r.signal.aborted ? e : antigravityFailure((e as Error).message)
  } finally {
    rmSync(settingsFile, { force: true })
  }
}
