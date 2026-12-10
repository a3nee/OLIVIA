/**
 * Voz da OLIVIA: a voz feminina em português de Portugal do Google Tradutor
 * (gratuita e rápida). O texto a ler é enviado ao Google.
 */
const URL_BASE = 'https://translate.google.com/translate_tts'
/** O serviço só aceita pedidos curtos. */
const CHUNK = 200
const TIMEOUT = 8000

/** Parte o texto por frases e, se for preciso, por palavras. */
export function split(text: string): string[] {
  const parts: string[] = []
  const add = (piece: string) => {
    const last = parts.at(-1)
    if (last && last.length + piece.length < CHUNK) parts[parts.length - 1] = `${last} ${piece}`
    else parts.push(piece)
  }
  for (const sentence of text.match(/[^.!?…\n]+[.!?…]*|[.!?…]+/g) ?? []) {
    const clean = sentence.trim()
    if (!clean) continue
    if (clean.length <= CHUNK) add(clean)
    else for (const word of clean.split(/\s+/)) add(word.slice(0, CHUNK))
  }
  return parts
}

async function fetchPart(text: string): Promise<Buffer> {
  const query = new URLSearchParams({ ie: 'UTF-8', client: 'tw-ob', tl: 'pt-PT', q: text })
  const res = await fetch(`${URL_BASE}?${query}`, { signal: AbortSignal.timeout(TIMEOUT) })
  if (!res.ok) throw new Error(`O serviço de voz respondeu ${res.status}.`)
  return Buffer.from(await res.arrayBuffer())
}

export async function synthesize(text: string): Promise<Buffer> {
  const parts = split(text)
  const audio: Buffer[] = []
  for (let i = 0; i < parts.length; i += 4) audio.push(...(await Promise.all(parts.slice(i, i + 4).map(fetchPart))))
  return Buffer.concat(audio)
}
