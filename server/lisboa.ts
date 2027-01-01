/**
 * Voz «F07»: feminina, português de Lisboa, gerada no próprio computador (tiny-voca PT-PT, de José Rui).
 * O modelo e a pronúncia são Apache-2.0; as tabelas de grafia, MPL 1.1 (ver a pasta lisboa/).
 * https://github.com/joseruimemory/tiny-voca-pt-pt
 */
import { join } from 'node:path'
import type { InferenceSession } from 'onnxruntime-node'
import type { Sound } from '../shared/sounds.ts'
import { DATA_DIR } from './config.ts'
import { downloadFiles } from './download.ts'
import pronuncia from './lisboa/pronuncia.cjs'
import subida from './lisboa/subida.cjs'
import tables from './lisboa/tabelas.json' with { type: 'json' }
import { wav } from './piper.ts'

const { config } = tables
const FILE = 'tiny-voca-pt-pt-2.1.onnx'
const FILES = {
  [FILE]: {
    url: `https://huggingface.co/joserui/tiny-voca-pt-pt/resolve/a527d03ae2d31272b1518ce0c832929afc3708a7/onnx/${FILE}`,
    hash: '5e535a01cd7690cd7525e408257f6e304b9f0506705ba201f92c4331f584209a',
  },
}
const DIR = join(DATA_DIR, 'voices')
const VOICE = config.voices.indexOf('F07')
/** Quadros de ruído por ficha: chega para as frases normais. */
const SLACK = 16

pronuncia.definirAbertas(tables.abertas)
pronuncia.definirTabelas(tables)

async function load() {
  await downloadFiles(DIR, FILES)
  const { default: ort } = await import('onnxruntime-node')
  return { ort, session: await ort.InferenceSession.create(join(DIR, FILE)) }
}

let loading: ReturnType<typeof load> | undefined
let ready = false

/** Descarrega e carrega a voz. Se falhar, o pedido seguinte volta a tentar. */
export function prepare() {
  loading ??= load().then(
    (voice) => ((ready = true), voice),
    (e) => {
      loading = undefined
      throw e
    },
  )
  return loading
}

export const isReady = () => ready

/** Ruído gaussiano sempre igual para a mesma semente: a mesma frase soa da mesma maneira. */
function noiseOf(length: number, seed: number) {
  let a = (seed + 0x9e3779b9) >>> 0
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = new Float32Array(length)
  for (let i = 0; i < length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - random()))
    const angle = 2 * Math.PI * random()
    out[i] = r * Math.cos(angle)
    if (i + 1 < length) out[i + 1] = r * Math.sin(angle)
  }
  return out
}

type Phones = { ids: number[]; acento: number[] }

/** Uma frase comprida demais para o modelo corta-se nas vírgulas e, se for preciso, nas palavras. */
export function fit(sentence: string): Phones[] {
  const phones = pronuncia.fichas(sentence)
  if (!phones) return []
  if (phones.ids.length <= config.max_tokens - 12) return [phones]
  const clauses = sentence.split(/(?<=[,;:—])\s+/)
  if (clauses.length > 1) return clauses.flatMap(fit)
  const words = sentence.split(' ')
  if (words.length < 2) return []
  const half = Math.ceil(words.length / 2)
  return [...fit(words.slice(0, half).join(' ')), ...fit(words.slice(half).join(' '))]
}

/** Os sinais que não são sons: espaços, pontuação e as marcas de início e fim. */
const SILENT = /^(<(?!unk).*>|[^\p{L}<]+)$/u

/** Os sons de uma parte, com o tempo de cada um. «start» é onde ela começa no áudio, em amostras. */
export function soundsOf(ids: number[], durations: number[], start = 0): Sound[] {
  const sounds: Sound[] = []
  let position = start
  for (const [i, id] of ids.entries()) {
    if (!durations[i]) continue
    position += durations[i] * config.hop
    const symbol = config.symbols[id]
    const sound = SILENT.test(symbol) ? '' : symbol
    const end = Math.round((position / config.sample_rate) * 1000)
    const last = sounds.at(-1)
    if (last && !sound && !last.sound) last.end = end
    else sounds.push({ sound, end })
  }
  return sounds
}

async function say({ ids, acento }: Phones, speed: number, rises: boolean, seed: number) {
  const { ort, session } = await prepare()
  const integers = (values: number[]) => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length])
  const scalar = (value: number) => new ort.Tensor('float32', Float32Array.of(value), [1])
  const frames = (values: Float32Array) => new ort.Tensor('float32', values, [1, values.length])
  const none = new Float32Array(1)
  const run = (noise: Float32Array, offset: Float32Array) =>
    session.run({
      tokens: integers(ids),
      stress: integers(acento),
      voice: new ort.Tensor('int64', BigInt64Array.of(BigInt(VOICE)), [1]),
      speed: scalar(speed),
      pitch_shift: scalar(0),
      pitch_range: scalar(1),
      noise: frames(noise),
      pitch_offset: frames(offset),
      voice_boost: frames(none),
    })
  let noise = noiseOf(config.hop * Math.min(config.max_frames, Math.ceil((SLACK * ids.length) / speed) + 64), seed)
  let out: InferenceSession.ReturnType
  try {
    out = await run(noise, none)
  } catch {
    // Mais quadros do que a folga: vai o ruído inteiro.
    noise = noiseOf(config.hop * config.max_frames, seed)
    out = await run(noise, none)
  }
  const durations = Array.from(out.durations.data as BigInt64Array, Number)
  const length = durations.reduce((a, b) => a + b, 0) * config.hop
  if (rises) {
    // Uma pergunta de sim ou não sobe no fim: diz-se outra vez com esse desvio.
    const data = (name: string) => out[name].data as Float32Array
    const rise = subida.desvioSubida(
      { pitch: data('pitch'), voicing: data('voicing'), energy: data('energy'), voice_ratio: data('voice_ratio'), durations },
      ids,
      acento,
      config,
    )
    if (rise) out = await run(noise, rise.desvio)
  }
  return { audio: (out.audio.data as Float32Array).slice(0, length), durations }
}

export async function lisboaSpeech(text: string, speed = 1): Promise<{ audio: Buffer; sounds: Sound[] }> {
  const chunks: Float32Array[] = []
  const sounds: Sound[] = []
  let length = 0
  for (const line of text.split(/(?<=[.!?…])\s+|\n+/).filter((s) => /[\p{L}\p{N}]/u.test(s))) {
    // Sem sinal no fim, a última sílaba sai cortada.
    const sentence = /[.!?…,;:]["'”’)\]»]*$/.test(line.trim()) ? line.trim() : `${line.trim()}.`
    const parts = fit(sentence)
    for (const [i, phones] of parts.entries()) {
      const { audio, durations } = await say(phones, speed, i === parts.length - 1 && subida.simNao(sentence), chunks.length)
      sounds.push(...soundsOf(phones.ids, durations, length))
      length += audio.length
      // Volume igual em todas as frases.
      const peak = audio.reduce((max, v) => Math.max(max, Math.abs(v)), 0.01)
      chunks.push(audio.map((v) => (v / peak) * 0.9))
    }
  }
  if (!chunks.length) throw new Error('Nada para ler.')
  return { audio: wav(chunks, config.sample_rate), sounds }
}
