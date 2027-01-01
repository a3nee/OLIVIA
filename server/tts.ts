/**
 * Voz da OLIVIA, sempre feminina e em português de Portugal. Por omissão é a
 * «F07», gerada no computador (ver lisboa.ts), como a «Dii» (ver piper.ts). Com uma chave do Azure Speech há
 * também a Raquel e a Fernanda (o texto vai para a Microsoft). Enquanto a voz descarrega, ou se
 * falhar, usa a do Google Tradutor.
 */
import type { Sound } from '../shared/sounds.ts'
import type { VoiceId } from '../shared/types.ts'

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

export interface Azure {
  key: string
  region: string
  voice?: 'raquel' | 'fernanda'
  speed?: number
}

export interface VoiceOptions {
  voice: VoiceId
  speed: number
  azure: Azure
}

const escapeXml = (text: string) =>
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export async function azureSpeech(text: string, { key, region, voice = 'raquel', speed = 1 }: Azure): Promise<Buffer> {
  // A região entra no endereço: só letras e números, para a chave não ir parar a outro sítio.
  if (!/^[a-z0-9]+$/.test(region)) throw new Error('Região do Azure inválida (exemplo: westeurope).')
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
      'User-Agent': 'OLIVIA',
    },
    body: `<speak version="1.0" xml:lang="pt-PT"><voice name="pt-PT-${voice === 'fernanda' ? 'Fernanda' : 'Raquel'}Neural"><prosody rate="${Math.round((speed - 1) * 100)}%">${escapeXml(text)}</prosody></voice></speak>`,
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!res.ok) throw new Error(`O Azure respondeu ${res.status}.`)
  return Buffer.from(await res.arrayBuffer())
}

export interface Speech {
  audio: Buffer
  type: 'audio/mpeg' | 'audio/wav'
  /** Cada som e o seu tempo, para a boca; só a F07 os sabe. */
  sounds?: Sound[]
}

async function googleSpeech(text: string): Promise<Buffer> {
  const parts = split(text)
  const audio: Buffer[] = []
  for (let i = 0; i < parts.length; i += 4) audio.push(...(await Promise.all(parts.slice(i, i + 4).map(fetchPart))))
  return Buffer.concat(audio)
}

export const isCloud = (voice: VoiceId) => voice === 'raquel' || voice === 'fernanda'

/** A voz gerada neste computador; é a F07 que substitui as do Azure quando falham. */
export async function localVoice(voice: VoiceId) {
  if (voice === 'dii') {
    const piper = await import('./piper.ts')
    return { prepare: piper.prepare, isReady: piper.isReady, speech: async (text: string, speed: number) => ({ audio: await piper.piperSpeech(text, speed) }) }
  }
  const lisboa = await import('./lisboa.ts')
  return { prepare: lisboa.prepare, isReady: lisboa.isReady, speech: lisboa.lisboaSpeech }
}

export async function synthesize(text: string, { voice, speed, azure }: VoiceOptions): Promise<Speech> {
  if (isCloud(voice)) {
    try {
      return { audio: await azureSpeech(text, azure), type: 'audio/mpeg' }
    } catch (e) {
      console.warn('Voz do Azure indisponível:', (e as Error).message)
    }
  }
  try {
    const local = await localVoice(voice)
    if (local.isReady()) return { ...(await local.speech(text, speed)), type: 'audio/wav' }
    // Não faz esperar quem pediu: prepara a voz para a próxima vez.
    local.prepare().catch((e) => console.warn('Voz local indisponível:', (e as Error).message))
  } catch (e) {
    console.warn('Voz local indisponível:', (e as Error).message)
  }
  return { audio: await googleSpeech(text), type: 'audio/mpeg' }
}
