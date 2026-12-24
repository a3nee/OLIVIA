/** Texto e tempo da conversa: o que se diz enquanto a OLIVIA trabalha, as horas e a procura. */

const STEP_LABELS: [RegExp, string][] = [
  [/^Write (.*)/, 'A criar'],
  [/^Edit (.*)/, 'A alterar'],
  [/^Alterou (.*)/, 'Alterou'],
  [/^Read (.*)/, 'A ler'],
  [/^(?:Bash|PowerShell|Comando) (.*)/, 'A executar'],
  [/^(?:Glob|Grep) (.*)/, 'A procurar'],
  [/^(?:WebSearch|Pesquisa) (.*)/, 'A pesquisar'],
  [/^WebFetch (.*)/, 'A abrir'],
]

/** As leituras não trazem texto: diz-se o que ela foi ver. */
const READ_LABELS: Record<string, string> = {
  'ecra.ver': 'Vi o ecrã',
  'ecra.janela': 'Vi a janela',
  'meteorologia.ver': 'Vi o tempo',
  'janela.tempo': 'Vi o tempo',
  'janela.agenda': 'Vi a agenda',
  'janela.resumo': 'Preparei o resumo do dia',
  'calendario.ver': 'Vi a agenda',
  'agenda.ver': 'Vi a agenda',
  'email.listar': 'Vi os e-mails',
  'email.ler': 'Li o e-mail',
  'lembrete.listar': 'Vi os lembretes',
  'rotina.listar': 'Vi as rotinas',
  'vigia.listar': 'Vi o que estou a vigiar',
  'vault.procurar': 'Procurei nas tuas notas',
  'documentos.procurar': 'Procurei nos documentos',
  'drive.procurar': 'Procurei no Drive',
  'drive.ler': 'Li um ficheiro do Drive',
  'wikipedia.procurar': 'Procurei na Wikipédia',
  'copiado.ver': 'Li o que copiaste',
  'skill.usar': 'Abri uma skill',
  'pc.processos': 'Vi o que está a correr',
  'pc.transferencias': 'Vi as Transferências',
  'github.notificacoes': 'Vi o GitHub',
  'notion.procurar': 'Procurei no Notion',
}

/** "Write C:\...\index.html" diz pouco: mostra-se "A criar index.html". */
export function step(raw: string) {
  // Ações da OLIVIA: «✓ pc.abrir: Abri o Chrome.» → «Abri o Chrome»
  const action = /^([✓✗]) ([a-z]+\.[a-z]+)(?:: ([\s\S]*))?$/.exec(raw)
  if (action) {
    const [, mark, name, text = ''] = action
    const said = text.trim().replace(/\.$/, '')
    if (mark === '✗') return `Não consegui: ${said || name}`
    return said || READ_LABELS[name] || name
  }
  for (const [pattern, label] of STEP_LABELS) {
    const found = pattern.exec(raw)?.[1]
    if (found === undefined) continue
    const short = /^(A criar|A alterar|Alterou|A ler)$/.test(label) ? found.split(/[\\/]/).pop() : found.slice(0, 90)
    return `${label} ${short}`
  }
  return raw
}

const THOUGHTS = ['A pensar', 'A juntar as peças', 'A ponderar', 'A organizar as ideias', 'A ver por outro lado', 'A escolher as palavras']

export interface Working {
  /** Segundos desde que o pedido foi enviado. */
  seconds: number
  /** O último sinal que chegou do modelo. */
  phase: 'think' | 'step' | 'write'
  /** O último passo, como veio do servidor. */
  last?: string
  waiting?: boolean
}

/** O que a OLIVIA está a fazer agora, numa frase curta. */
export function working({ seconds, phase, last, waiting }: Working): string {
  if (waiting) return 'À espera da tua autorização'
  if (phase === 'write') return 'A escrever'
  // Os passos no passado («Vi a agenda») já acabaram: a seguir volta a pensar.
  const now = phase === 'step' && last ? step(last) : ''
  if (/^A [a-z]/.test(now)) return now
  return THOUGHTS[Math.floor(seconds / 5) % THOUGHTS.length]
}

/** «8 s», «1 min 5 s». */
export function duration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`
}

/** «Pensou 12 s · 3 passos»; vazio quando não há nada para mostrar. */
export function traceLabel(thinking: string | undefined, thoughtMs: number | undefined, steps: number): string {
  const thought = thinking ? (thoughtMs ? `Pensou ${duration(thoughtMs)}` : 'O que pensou') : ''
  return [thought, steps && `${steps} ${steps === 1 ? 'passo' : 'passos'}`].filter(Boolean).join(' · ')
}

export const clock = (at: number) => new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })

/** «Hoje», «Ontem», «segunda, 3 de março»; com o ano se for outro. */
export function dayLabel(at: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(12, 0, 0, 0)
  const ago = Math.round((day(now) - day(at)) / 86_400_000)
  if (ago === 0) return 'Hoje'
  if (ago === 1) return 'Ontem'
  const date = new Date(at)
  const year = date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric'
  return date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year }).replace('-feira', '')
}

/** Sem acentos nem maiúsculas, mas com o mesmo comprimento: as posições continuam certas. */
const fold = (text: string) =>
  Array.from({ length: text.length }, (_, i) => {
    const plain = text[i].normalize('NFD')[0].toLowerCase()
    return plain.length === 1 ? plain : text[i]
  }).join('')

/** Onde o termo aparece no texto. */
export function occurrences(text: string, term: string): number[] {
  const needle = fold(term.trim())
  if (!needle) return []
  const hay = fold(text)
  const found: number[] = []
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) found.push(at)
  return found
}

/** O trecho escolhido, pronto a citar na caixa de escrita. */
export const quote = (text: string) =>
  text
    .trim()
    .slice(0, 2000)
    .split(/\n+/)
    .map((line) => `> ${line}`)
    .join('\n')
