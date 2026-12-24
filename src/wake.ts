/** Reconhece o chamamento "Olivia" no início de uma frase transcrita. */
const NAME = 'olivia'
const GREETING = /^\W*(?:(?:ola|ok|okay|hey|ei|oi|bom dia|boa tarde|boa noite)\W+)?/i
/** Formas que o reconhecimento escreve e que estão a mais de uma letra do nome. */
const ALSO = new Set(['olivier', 'oliviia', 'holivia', 'olyvia'])

/** Número de letras a trocar, tirar ou pôr para passar de uma palavra à outra. */
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    row = next
  }
  return row[b.length]
}

const isName = (word: string) => ALSO.has(word) || distance(word, NAME) <= 1

/** O que vem depois do nome ('' se só chamou); null se não era para a OLIVIA. */
export function matchWake(text: string): string | null {
  const original = text.normalize('NFC')
  // Sem acentos cada letra continua no mesmo sítio, e o corte serve para o original.
  const plain = original.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const start = GREETING.exec(plain)![0].length
  // O nome numa palavra, ou partido em duas ("O Lívia").
  const found = /^(\p{L}{1,2}\W)?(\p{L}+)/u.exec(plain.slice(start))
  if (!found) return null
  const [whole, article = '', word] = found
  const joined = (article + word).replace(/\W/g, '')
  const short = /^(\p{L}+)/u.exec(plain.slice(start))![1]
  const used = isName(short) ? short.length : article && isName(joined) ? whole.length : 0
  return used ? original.slice(start + used).replace(/^\W+/, '').trim() : null
}

/** Palavras em que ninguém acaba um pedido. */
const CONNECTORS =
  /(^|\s)(e|ou|de|do|da|dos|das|no|na|nos|nas|em|um|uma|o|os|as|que|para|por|com|sem|sobre|se|mas|porque|quando|como|ao|aos|pelo|pela|meu|minha|um pouco|tambem|entao|depois)$/i

/** Se a frase ficou a meio: acaba numa ligação, numa vírgula ou em reticências. */
export function seemsUnfinished(text: string) {
  const plain = text.trim().normalize('NFD').replace(/\p{M}/gu, '')
  return /(,|\.\.\.|…)$/.test(plain) || CONNECTORS.test(plain.replace(/[.!?]+$/, ''))
}

/** Frases que só servem para a mandar calar. */
export const isDismissal = (text: string) =>
  /^\W*(para|pára|esquece|nada|cancela|deixa estar|obrigad[oa])\W*$/i.test(text)

const words = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/**
 * Na conversa contínua não há o nome a separar a pessoa do eco: só interrompe quem diz
 * pelo menos duas palavras que, na maioria, ela não acabou de dizer.
 */
export function isInterruption(heard: string, saying: string, minWords = 2) {
  const said = words(heard)
  if (said.length < minWords) return false
  const hers = new Set(words(saying))
  return said.filter((w) => hers.has(w)).length / said.length < 0.6
}
