import type { Effort, Mode, Provider } from '../../shared/types.ts'

export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

export interface Request {
  provider: Provider
  model: string
  /** null = o modelo não tem níveis de esforço. */
  effort: Effort | null
  system: string
  turns: Turn[]
  mode: Mode
  web: boolean
  /** Pasta onde o CLI corre. */
  cwd: string
  signal: AbortSignal
  /** Pede autorização à pessoa antes de usar uma ferramenta. */
  approve?: (tool: string, detail: string) => Promise<boolean>
  /** Imagens (data URL) das mensagens recentes. */
  images?: string[]
  /** Endereço do PxPipe, quando o pedido deve passar por ele. */
  proxy?: string
}

export type Chunk =
  | { type: 'delta'; text: string }
  | { type: 'activity'; text: string }
  /** O que o modelo vai pensando antes de responder, quando o fornecedor o mostra. */
  | { type: 'thinking'; text: string }

export type Run = (request: Request) => AsyncGenerator<Chunk>

/** Os CLIs recebem um único texto: o histórico vai como transcrição. */
export function transcript(turns: Turn[]): string {
  const last = turns.at(-1)!.content
  if (turns.length === 1) return last
  const history = turns
    .slice(0, -1)
    .map((t) => `<${t.role === 'user' ? 'utilizador' : 'assistente'}>\n${t.content}\n</${t.role === 'user' ? 'utilizador' : 'assistente'}>`)
    .join('\n')
  return `<conversa_anterior>\n${history}\n</conversa_anterior>\n\nMensagem atual do utilizador:\n${last}`
}

export function parseImage(dataUrl: string): { type: string; data: string } {
  const [, type, data] = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) ?? []
  if (!data) throw new Error('Imagem inválida.')
  return { type, data }
}
