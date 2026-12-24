export interface Card {
  front: string
  back: string
}

/** Uma linha por cartão, «pergunta :: resposta». Linhas sem «::» são ignoradas. */
export function parseCards(source: string): Card[] {
  return source
    .split('\n')
    .map((line) => line.split('::').map((s) => s.trim()))
    .filter((parts) => parts.length >= 2 && parts[0] && parts[1])
    .map(([front, ...rest]) => ({ front, back: rest.join(' :: ') }))
}

export interface Question {
  tipo: 'escolha' | 'varias' | 'curta'
  pergunta: string
  /** Vazio nas de resposta escrita. */
  opcoes: string[]
  certas: string[]
  porque: string
  /** Porque é que cada opção errada está errada. */
  erradas: Record<string, string>
}

export interface Quiz {
  titulo: string
  perguntas: Question[]
}

/** O que se decidiu sobre uma resposta. */
export interface Verdict {
  certa: boolean
  /** O que faltou ou falhou, nas respostas escritas. */
  nota?: string
}

const TRUTH = ['Verdadeiro', 'Falso']
const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')
/** Sem maiúsculas, acentos nem pontuação à volta: «dióxido de carbono.» é igual a «Dioxido de Carbono». */
export const same = (a: string, b: string) => plain(a) === plain(b)
const plain = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/^[«"'(]+|[»"'.!?)]+$/g, '')

function question(raw: any): Question | null {
  const pergunta = text(raw?.pergunta)
  const written = raw?.tipo === 'curta'
  const truth = raw?.tipo === 'vf'
  const opcoes = written ? [] : truth ? TRUTH : [...new Set<string>((Array.isArray(raw?.opcoes) ? raw.opcoes : []).map(text).filter(Boolean))]
  const given = (Array.isArray(raw?.certa) ? raw.certa : [raw?.certa]).map((c: unknown) => (typeof c === 'boolean' ? TRUTH[c ? 0 : 1] : text(c))).filter(Boolean)
  // A certa tem de ser uma das opções: sem isso a correção não seria de fiar. Com duas quase iguais, manda a letra exata.
  const certas = written ? given : given.map((c: string) => opcoes.find((o) => o === c) ?? opcoes.find((o) => same(o, c)))
  if (!pergunta || !certas.length || certas.includes(undefined) || (!written && opcoes.length < 2)) return null
  const erradas: Record<string, string> = {}
  for (const [option, why] of Object.entries(raw.erradas ?? {})) {
    const known = opcoes.find((o) => o === option) ?? opcoes.find((o) => same(o, option))
    if (known && text(why)) erradas[known] = text(why)
  }
  return { tipo: written ? 'curta' : raw.tipo === 'varias' || certas.length > 1 ? 'varias' : 'escolha', pergunta, opcoes, certas: [...new Set<string>(certas)], porque: text(raw.porque), erradas }
}

/** Um bloco ```teste; null se ainda estiver a meio ou não se perceber. */
export function parseQuiz(source: string): Quiz | null {
  let raw: any
  try {
    raw = JSON.parse(source)
  } catch {
    try {
      // Uma vírgula a mais no fim de uma lista é o engano mais comum dos modelos.
      raw = JSON.parse(source.replace(/,(\s*[\]}])/g, '$1'))
    } catch {
      return null
    }
  }
  const list = Array.isArray(raw) ? raw : raw?.perguntas
  if (!Array.isArray(list)) return null
  const perguntas = list.map(question).filter((q): q is Question => q !== null)
  return perguntas.length ? { titulo: text(raw.titulo), perguntas } : null
}

/** Um número sempre igual para o mesmo texto. */
export function hash(source: string): number {
  let h = 5381
  for (let i = 0; i < source.length; i++) h = ((h * 33) ^ source.charCodeAt(i)) >>> 0
  return h
}

/** Os modelos põem a certa quase sempre no mesmo sítio: baralha-se, mas sempre da mesma maneira. */
export function shuffled(q: Question): string[] {
  if (q.opcoes.length < 3 || q.opcoes.some((o) => /\b(anteriores|acima|nenhuma d|todas as)/i.test(o))) return q.opcoes
  return [...q.opcoes].sort((a, b) => hash(q.pergunta + a) - hash(q.pergunta + b))
}

/** Certa ou errada; null quando é preciso ler a resposta para saber. */
export function check(q: Question, given: string[]): Verdict | null {
  const answers = given.filter((g) => g.trim())
  if (!answers.length) return { certa: false }
  if (q.tipo === 'curta') return q.certas.some((c) => same(c, answers[0])) ? { certa: true } : null
  return { certa: answers.length === q.certas.length && answers.every((a) => q.certas.includes(a)) }
}

export interface StudyRequest {
  kind: 'teste' | 'cartoes'
  subject: string
  year: string
  matter: string
  count: number
  level: string
  written: boolean
  files: number
}

/** O pedido, como fica escrito na conversa. */
export function studyPrompt(r: StudyRequest): string {
  const name = r.kind === 'teste' ? 'Questionário' : 'Cartões de estudo'
  const about = [r.subject.trim() || 'a matéria em baixo', r.year.trim() && `(${r.year.trim()})`].filter(Boolean).join(' ')
  const how =
    r.kind === 'teste'
      ? `Faz ${r.count} perguntas de dificuldade ${r.level}, ${r.written ? 'misturando escolha múltipla, verdadeiro ou falso e resposta escrita' : 'só de escolha múltipla e verdadeiro ou falso'}.`
      : `Faz ${r.count} cartões de dificuldade ${r.level}.`
  const source = [r.matter.trim() && `Matéria:\n${r.matter.trim()}`, r.files > 0 && (r.matter.trim() ? 'Usa também o que anexei.' : 'A matéria está no que anexei.')].filter(Boolean).join('\n\n')
  return [`${name} sobre ${about}`, how, source].filter(Boolean).join('\n\n')
}
