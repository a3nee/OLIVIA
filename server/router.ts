import { EFFORTS, type Effort, type Model, type Provider, type Settings } from '../shared/types.ts'
import type { Run, Turn } from './providers/types.ts'
import { MEDIA_MODEL } from '../shared/models.ts'

export interface Choice {
  model: Model
  provider: Provider
  effort: Effort | null
}

const INSTRUCTIONS = `És o encaminhador de um assistente. Não respondas ao pedido: escolhe só qual o modelo e o nível de esforço indicados para o responder.
- Só cumprimentos, conversa de circunstância e respostas óbvias de uma linha: modelo pequeno e rápido, "low".
- Tudo o resto que seja normal (perguntas de factos, explicações, conselhos, escrita, tradução, código simples): modelo intermédio, "medium".
- Código complexo, depuração, arquitetura, análise longa ou decisões importantes: modelo forte, "high" ou "xhigh".
- "max" só se o utilizador pedir o máximo de qualidade.
- Na dúvida entre dois, escolhe o mais forte.
- Se precisar de informação atual ou de ficheiros, escolhe um modelo marcado com "pesquisa na web".
Responde apenas com JSON: {"model":"<id>","effort":"<low|medium|high|xhigh|max>"}`

const clamp = (model: Model, effort: Effort): Effort | null =>
  model.efforts.includes(effort) ? effort : (model.efforts.at(-1) ?? null)

/** Lê a resposta do encaminhador; null se não indicar um modelo válido. */
export function parseChoice(text: string, candidates: Choice[]): Choice | null {
  try {
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    const found = candidates.find((c) => c.model.id === json.model)
    if (!found) return null
    return { ...found, effort: clamp(found.model, EFFORTS.includes(json.effort) ? json.effort : 'medium') }
  } catch {
    return null
  }
}

/** Modelos de outras tarefas (vetores, filtros, detetores...), que não conversam. */
const NOT_CHAT = /embed|rerank|retriev|detector|guard|safety|reward|ocr|parse|transcri|whisper|\btts\b|\basr\b/i

export function candidatesFor(settings: Settings, needsFiles: boolean): Choice[] {
  return settings.models.flatMap((model) => {
    const provider = settings.providers.find((p) => p.id === model.providerId)
    if (!model.enabled || !provider?.enabled || (needsFiles && provider.kind === 'openai')) return []
    return [{ model, provider, effort: clamp(model, 'medium') }]
  })
}

/** Nos pedidos por voz: um modelo capaz e rápido, sem o passo de escolha; null se não houver. */
export const forVoice = (candidates: Choice[]): Choice | null =>
  candidates.find((c) => /sonnet|terra/i.test(c.model.model)) ??
  candidates.find((c) => /haiku/i.test(c.model.model)) ??
  candidates.find((c) => /luna|mini|flash|nano/i.test(c.model.model)) ??
  null

const converses = (c: Choice) => c.provider.kind !== 'openai' || !(NOT_CHAT.test(c.model.model) || MEDIA_MODEL.test(c.model.model))

/** Usa um modelo pequeno para escolher quem responde. Se falhar, usa um intermédio. */
export async function route(
  candidates: Choice[],
  turns: Turn[],
  runners: Record<string, Run>,
  cwd: string,
  signal: AbortSignal,
): Promise<Choice> {
  candidates = candidates.filter(converses)
  if (!candidates.length) throw new Error('Nenhum dos modelos ativos serve para conversar.')
  const fallback = candidates.find((c) => /sonnet|terra/i.test(c.model.model)) ?? candidates[0]
  const router =
    candidates.find((c) => /haiku/i.test(c.model.model)) ??
    candidates.find((c) => /luna|mini|flash|nano/i.test(c.model.model))
  if (candidates.length === 1 || !router) return fallback

  const list = candidates
    .map((c) => `- ${c.model.id} (${c.model.label})${c.provider.kind === 'openai' ? '' : ', pesquisa na web'}`)
    .join('\n')
  const recent = turns
    .slice(-4)
    .map((t) => `${t.role === 'user' ? 'Utilizador' : 'Assistente'}: ${t.content.slice(0, 1500)}`)
    .join('\n')
  try {
    let text = ''
    const stream = runners[router.provider.kind]({
      provider: router.provider,
      model: router.model.model,
      effort: clamp(router.model, 'low'),
      system: INSTRUCTIONS,
      turns: [{ role: 'user', content: `Modelos disponíveis:\n${list}\n\nPedido a encaminhar:\n<pedido>\n${recent}\n</pedido>` }],
      mode: 'chat',
      web: false,
      cwd,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    })
    for await (const chunk of stream) if (chunk.type === 'delta') text += chunk.text
    return parseChoice(text, candidates) ?? fallback
  } catch {
    signal.throwIfAborted()
    return fallback
  }
}
