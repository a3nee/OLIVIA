/**
 * O vocabulário da pessoa: nomes e termos que o Whisper costuma errar.
 * Uma linha por entrada: «Prospetor» (corrige o que soar parecido) ou «prospeitor = Prospetor» (troca exata).
 */
const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function distance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

export function parseVocabulary(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [from, to] = line.split(/\s*(?:=>|->|→|=)\s*/)
      return to ? { from: from.trim(), to: to.trim() } : { to: line }
    })
}

export function applyVocabulary(text: string, vocabulary: string): string {
  let out = text
  const entries = parseVocabulary(vocabulary)
  for (const { from, to } of entries) {
    if (from) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(from)}(?![\\p{L}\\p{N}])`, 'giu'), to)
  }
  for (const { from, to } of entries) {
    if (from) continue
    const wanted = bare(to)
    // Palavras curtas só se corrigem na maiúscula; as longas toleram uma ou duas letras trocadas.
    const limit = wanted.length < 5 ? 0 : wanted.length < 9 ? 1 : 2
    const size = to.split(/\s+/).length
    const words = out.split(/(\s+)/)
    for (let i = 0; i < words.length; i += 2) {
      const window = Array.from({ length: size }, (_, k) => words[i + 2 * k]).filter((w) => w !== undefined)
      if (window.length < size) break
      const first = /^[^\p{L}\p{N}]*/u.exec(window[0])![0]
      const last = /[^\p{L}\p{N}]*$/u.exec(window[size - 1])![0]
      const core = window.join(' ').slice(first.length, window.join(' ').length - last.length)
      if (core === to || !core || distance(bare(core), wanted, limit) > limit) continue
      words.splice(i, 2 * size - 1, `${first}${to}${last}`)
    }
    out = words.join('')
  }
  return out
}

let current = ''
export const setVocabulary = (text: string) => void (current = text)
export const withVocabulary = (text: string) => (current ? applyVocabulary(text, current) : text)
