/**
 * Voz «Dii»: feminina, português de Portugal, gerada no próprio computador.
 * Modelo Piper (VITS) em ONNX; a pronúncia vem do espeak-ng.
 *
 * O modelo (CC BY-NC-ND 4.0, só uso não comercial) não vai no instalador:
 * é descarregado do Hugging Face na primeira utilização.
 * https://huggingface.co/Phoonnx/pipertts_pt-PT_dii
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_DIR } from './config.ts'

const SOURCE = 'https://huggingface.co/Phoonnx/pipertts_pt-PT_dii/resolve/ef4d3ffe3da83ff12a010d0b12c827cb08125112'
/** Revisão e conteúdo fixos: um ficheiro diferente não é aceite. */
const FILES = {
  'dii_pt-PT.onnx': '1cfdb672fd9ff00aa76ae7c7a5d032bf85c2d7b48b596997383b0131acc522d2',
  'dii_pt-PT.onnx.json': '1cea0bbfbfe24c7a69f7029e921b4a6c9ede9527516e716a49612d10c63993d4',
}
const DIR = join(DATA_DIR, 'voices')
const MODEL = join(DIR, 'dii_pt-PT.onnx')
/** Silêncio entre frases, em segundos. */
const PAUSE = 0.25

async function download() {
  await mkdir(DIR, { recursive: true })
  for (const [name, hash] of Object.entries(FILES)) {
    const path = join(DIR, name)
    if (existsSync(path)) continue
    const res = await fetch(`${SOURCE}/${name}`, { signal: AbortSignal.timeout(10 * 60_000) })
    if (!res.ok) throw new Error(`Não consegui descarregar a voz (${res.status}).`)
    const data = Buffer.from(await res.arrayBuffer())
    if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error('O ficheiro da voz chegou corrompido.')
    // Só ganha o nome final depois de completo.
    await writeFile(`${path}.part`, data)
    await rename(`${path}.part`, path)
  }
}

async function load() {
  await download()
  const { default: ort } = await import('onnxruntime-node')
  const config = JSON.parse(await readFile(`${MODEL}.json`, 'utf8'))
  return { ort, config, session: await ort.InferenceSession.create(MODEL) }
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

/** Fonemas IPA de um excerto sem pontuação. */
async function ipa(text: string): Promise<string> {
  const { default: ESpeakNg } = await import('espeak-ng')
  // Um «-» no início seria lido como opção do programa.
  const espeak = await ESpeakNg({
    arguments: ['--phonout', 'out', '-q', '--ipa=3', '-v', 'pt', text.replace(/^[\s-]+/, '')],
    print() {},
    printErr() {},
  })
  return espeak.FS.readFile('out', { encoding: 'utf8' }).replace(/‍/g, '').trim().replace(/\s+/g, ' ')
}

/** A pontuação mantém-se, porque é ela que dá a entoação. */
export async function phonemize(sentence: string): Promise<string> {
  const out: string[] = []
  // Só corta onde há espaço a seguir, para não partir «3,5» nem «15:30».
  for (const clause of sentence.split(/(?<=[.,;:!?])\s+/)) {
    const [, words, mark] = /^(.*?)([.,;:!?]*)$/s.exec(clause.trim())!
    if (words) out.push((await ipa(words)) + mark)
  }
  return out.join(' ')
}

export function wav(chunks: Float32Array[], rate: number): Buffer {
  const length = chunks.reduce((total, c) => total + c.length, 0)
  const file = Buffer.alloc(44 + length * 2)
  file.write('RIFF')
  file.writeUInt32LE(36 + length * 2, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20) // PCM
  file.writeUInt16LE(1, 22) // mono
  file.writeUInt32LE(rate, 24)
  file.writeUInt32LE(rate * 2, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(length * 2, 40)
  let offset = 44
  for (const chunk of chunks) {
    for (const sample of chunk) {
      file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), offset)
      offset += 2
    }
  }
  return file
}

export async function piperSpeech(text: string, speed = 1): Promise<Buffer> {
  const { ort, config, session } = await prepare()
  const map: Record<string, number[]> = config.phoneme_id_map
  const rate: number = config.audio.sample_rate
  const { noise_scale, length_scale, noise_w } = config.inference
  const chunks: Float32Array[] = []
  for (const sentence of text.split(/(?<=[.!?…])\s+|\n+/).filter((s) => /[\p{L}\p{N}]/u.test(s))) {
    const ids = [...map['^'], ...map._]
    for (const symbol of (await phonemize(sentence.replace(/…/g, '.'))).normalize('NFD')) {
      if (map[symbol]) ids.push(...map[symbol], ...map._)
    }
    ids.push(...map.$)
    const result = await session.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([noise_scale, length_scale / speed, noise_w]), [3]),
    })
    const audio = result[session.outputNames[0]].data as Float32Array
    // Volume igual em todas as frases.
    const peak = audio.reduce((max, v) => Math.max(max, Math.abs(v)), 0.01)
    chunks.push(audio.map((v) => (v / peak) * 0.9), new Float32Array(Math.round((rate * PAUSE) / speed)))
  }
  if (!chunks.length) throw new Error('Nada para ler.')
  return wav(chunks, rate)
}
