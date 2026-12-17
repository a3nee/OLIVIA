import { EFFORTS, worksOnFiles, type Effort, type Model, type Provider, type Settings } from '../shared/types.ts'
import type { Run, Turn } from './providers/types.ts'
import { MEDIA_MODEL } from '../shared/models.ts'

export interface Choice {
  model: Model
  provider: Provider
  effort: Effort | null
}

const INSTRUCTIONS = `És o encaminhador de um assistente. Não respondas ao pedido: escolhe só qual o modelo e o nível de esforço indicados para o responder. Cada modelo tem o seu custo indicado; escolhe o mais barato que faça o trabalho bem.
- Cumprimentos, factos simples, tradução ou reformulação curta, ações do dia a dia (lembretes, abrir uma app): custo "barato", "low".
- Explicações, conselhos, escrita, código simples, um projeto pequeno (uma página, um script): custo "médio", "medium".
- Código complexo, depuração, arquitetura, um projeto com várias partes, análise longa ou decisões importantes: custo "caro", "high".
- Custo "muito caro" só para o que for mesmo difícil, ou se a pessoa pedir o melhor. "xhigh" e "max" só nesses casos.
- Se não houver modelo do custo certo, usa o mais próximo.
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

/** Quanto custa usar o modelo, pelo nome. */
export function costOf(model: string): 'barato' | 'médio' | 'caro' | 'muito caro' {
  if (/fable|astra/i.test(model)) return 'muito caro'
  if (/opus|neon|\bsol\b|-sol|ultra/i.test(model)) return /:free$/.test(model) ? 'barato' : 'caro'
  if (/haiku|luna|mini|flash|nano|hydrogen|:free$/i.test(model)) return 'barato'
  return 'médio'
}

/** Mensagens que não merecem o tempo (nem o custo) de perguntar a alguém quem responde. */
export const isSmallTalk = (text: string) =>
  text.length < 60 && /^\W*(ol[aá]|oi|bom dia|boa tarde|boa noite|hey|hi|hello|obrigad[oa]|valeu|ok|okay|fixe|top|perfeito|at[eé] (j[aá]|logo)|tudo bem)(\W+(olivia|tudo bem|muito))*\W*$/i.test(text)

/** Modelos de outras tarefas (vetores, filtros, detetores...), que não conversam. */
const NOT_CHAT = /embed|rerank|retriev|detector|guard|safety|reward|ocr|parse|transcri|whisper|\btts\b|\basr\b/i

export function candidatesFor(settings: Settings, needsFiles: boolean): Choice[] {
  return settings.models.flatMap((model) => {
    const provider = settings.providers.find((p) => p.id === model.providerId)
    if (!model.enabled || !provider?.enabled || (needsFiles && !worksOnFiles(provider.kind))) return []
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
    candidates.find((c) => /luna|mini|flash|nano|hydrogen/i.test(c.model.model))
  if (candidates.length === 1 || !router) return fallback
  if (isSmallTalk(turns.at(-1)?.content ?? '')) return { ...router, effort: clamp(router.model, 'low') }

  const list = candidates
    .map((c) => `- ${c.model.id} (${c.model.label}), custo ${costOf(c.model.model)}${c.provider.kind === 'openai' ? '' : ', pesquisa na web'}`)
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
