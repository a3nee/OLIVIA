/**
 * Voz da OLIVIA: a Raquel (português de Portugal), do serviço gratuito de leitura
 * em voz alta do Edge. O texto a ler é enviado à Microsoft.
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

const VOICE = 'pt-PT-RaquelNeural'
/** Só se a Raquel falhar de todo: mais vale outra voz portuguesa do que silêncio. */
const BACKUP = 'pt-PT-DuarteNeural'
const TIMEOUT = 12_000
const CHUNK = 220
/**
 * O serviço recusa alguns pedidos da Raquel sem razão aparente. Uma diferença que
 * não se ouve costuma passar, por isso pedem-se variantes ao mesmo tempo.
 */
const ROUNDS = [
  ['+0%', '-1%', '-3%'],
  ['-2%', '+1%', '-4%'],
  ['+2%', '-5%', '+3%'],
]

const escapeXml = (text: string) =>
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function attempt(text: string, voice: string, rate: string): Promise<Buffer> {
  const tts = new MsEdgeTTS()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('O serviço de voz não respondeu.')), TIMEOUT)
  })
  const read = async () => {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    const chunks: Buffer[] = []
    for await (const chunk of tts.toStream(escapeXml(text), { rate }).audioStream) chunks.push(chunk as Buffer)
    const audio = Buffer.concat(chunks)
    if (!audio.length) throw new Error('O serviço de voz não devolveu som.')
    return audio
  }
  try {
    return await Promise.race([read(), late])
  } finally {
    clearTimeout(timer)
    tts.close()
  }
}

async function sentence(text: string): Promise<Buffer> {
  for (const rates of ROUNDS) {
    try {
      return await Promise.any(rates.map((rate) => attempt(text, VOICE, rate)))
    } catch {
      // Tenta as variantes seguintes.
    }
  }
  return attempt(text, BACKUP, '+0%')
}

/** Junta frases até um tamanho razoável: pedidos curtos falham menos e chegam mais depressa. */
export function split(text: string): string[] {
  const parts: string[] = []
  for (const piece of text.match(/[^.!?…\n]+[.!?…]*|[.!?…]+/g) ?? []) {
    const clean = piece.trim()
    if (!clean) continue
    const last = parts.at(-1)
    if (last && last.length + clean.length < CHUNK) parts[parts.length - 1] = `${last} ${clean}`
    else parts.push(clean)
  }
  return parts
}

export async function synthesize(text: string): Promise<Buffer> {
  const parts = split(text)
  const audio: Buffer[] = []
  // Poucas frases de cada vez, para não abrir dezenas de ligações.
  for (let i = 0; i < parts.length; i += 3) audio.push(...(await Promise.all(parts.slice(i, i + 3).map(sentence))))
  return Buffer.concat(audio)
}
