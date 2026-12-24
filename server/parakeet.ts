/**
 * Transcrição de fala, gerada no próprio computador: o áudio nunca sai daqui.
 * Modelo Parakeet TDT da NVIDIA afinado para português (CC BY 4.0), em ONNX, que corre
 * depressa só com o processador. É descarregado do Hugging Face na primeira utilização.
 * https://huggingface.co/OpenVoiceOS/yuriyvnv-parakeet-tdt-0.6b-pt-onnx
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { pieces } from '../shared/hearing.ts'
import { DATA_DIR } from './config.ts'

const PT = 'https://huggingface.co/OpenVoiceOS/yuriyvnv-parakeet-tdt-0.6b-pt-onnx/resolve/b57c7af7ae21b064fa4a4b71de9d257725c2663f'
const NEMO = 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/14bad591109f9512ad41f964d38c55b3c5d4a67e'
/** Revisão e conteúdo fixos: um ficheiro diferente não é aceite. */
const FILES = {
  'encoder-model.int8.onnx': { from: PT, size: 881_596_407, hash: 'e1b7b1fa7bc398e88ada725f3571dac4e39d5b121a6dd9545913ad0a48d0b560' },
  'decoder_joint-model.int8.onnx': { from: PT, size: 18_202_001, hash: '0c0ec298a18f50be2374d75d6cf2b6631bf2ae2a004b26060478dd037db44b18' },
  'vocab.txt': { from: PT, size: 93_939, hash: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
  'nemo128.onnx': { from: NEMO, size: 138_778, hash: '52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07' },
}
const DIR = join(DATA_DIR, 'ears')
const TOTAL = Object.values(FILES).reduce((sum, f) => sum + f.size, 0)
/** Sem dados durante este tempo, a descarga é dada como perdida. */
const STALLED = 60_000

let received = 0
let ready = false
let loading: ReturnType<typeof load> | undefined

export const earsStatus = () => ({ ready, percent: loading && !ready && received < TOTAL ? Math.floor((100 * received) / TOTAL) : null })

const digest = async (path: string) => {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function download() {
  await mkdir(DIR, { recursive: true })
  received = 0
  for (const [name, { from, size, hash }] of Object.entries(FILES)) {
    const path = join(DIR, name)
    if (existsSync(path)) {
      received += size
      continue
    }
    const abort = new AbortController()
    let timer = setTimeout(() => abort.abort(), STALLED)
    try {
      const res = await fetch(`${from}/${name}`, { signal: abort.signal })
      if (!res.ok || !res.body) throw new Error(`Não consegui descarregar o reconhecimento de voz (${res.status}).`)
      const count = new Transform({
        transform(chunk: Buffer, _, next) {
          received += chunk.length
          clearTimeout(timer)
          timer = setTimeout(() => abort.abort(), STALLED)
          next(null, chunk)
        },
      })
      // Vai direto para o disco: são centenas de MB. Só ganha o nome final depois de conferido.
      await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(`${path}.part`), { signal: abort.signal })
      if ((await digest(`${path}.part`)) !== hash) throw new Error('O reconhecimento de voz chegou corrompido.')
      await rename(`${path}.part`, path)
    } catch (e) {
      await rm(`${path}.part`, { force: true })
      throw e
    } finally {
      clearTimeout(timer)
    }
  }
}

async function load() {
  await download()
  const { default: ort } = await import('onnxruntime-node')
  const open = (name: keyof typeof FILES) => ort.InferenceSession.create(join(DIR, name))
  const [features, encoder, joint] = await Promise.all([open('nemo128.onnx'), open('encoder-model.int8.onnx'), open('decoder_joint-model.int8.onnx')])
  const vocabulary: string[] = []
  for (const line of (await readFile(join(DIR, 'vocab.txt'), 'utf8')).split('\n')) {
    const at = line.lastIndexOf(' ')
    if (at > 0) vocabulary[Number(line.slice(at + 1))] = line.slice(0, at)
  }
  return { ort, features, encoder, joint, vocabulary }
}

/** O modelo ocupa mais de 1 GB de memória: sai quando ninguém fala há algum tempo. */
const IDLE = 10 * 60_000
let idle: NodeJS.Timeout | undefined
async function forget() {
  if (working) return rest()
  const ears = await loading
  loading = undefined
  ready = false
  for (const session of [ears?.features, ears?.encoder, ears?.joint]) await session?.release()
}
function rest() {
  clearTimeout(idle)
  idle = setTimeout(() => void forget().catch(() => {}), IDLE)
  idle.unref()
}

/** Descarrega e carrega o modelo. Se falhar, o pedido seguinte volta a tentar. */
export function prepareEars() {
  rest()
  loading ??= load().then(
    (ears) => ((ready = true), ears),
    (e) => {
      loading = undefined
      throw e
    },
  )
  return loading
}

/** Mais do que isto no mesmo instante é o modelo preso. */
const MAX_PER_STEP = 10

/** Um pedido de cada vez, para não se atrapalharem no processador. */
let queue: Promise<unknown> = Promise.resolve()
let working = 0

/** `audio`: mono, 16 kHz, de -1 a 1. */
export function transcribe(audio: Float32Array): Promise<string> {
  working++
  const text = queue.then(async () => {
    const said: string[] = []
    for (const piece of pieces(audio)) said.push(await listen(piece))
    return said.filter(Boolean).join(' ')
  })
  queue = text.catch(() => {}).finally(() => working--)
  return text
}

/** Menos do que isto não chega para uma palavra. */
const SHORTEST = 1600

async function listen(audio: Float32Array): Promise<string> {
  if (audio.length < SHORTEST) return ''
  const { ort, features, encoder, joint, vocabulary } = await prepareEars()
  const mel = await features.run({
    waveforms: new ort.Tensor('float32', audio, [1, audio.length]),
    waveforms_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(audio.length)), [1]),
  })
  const encoded = await encoder.run({ audio_signal: mel.features, length: mel.features_lens })
  const sound = encoded.outputs
  const [, width, steps] = sound.dims
  const values = sound.data as Float32Array

  const blank = vocabulary.indexOf('<blk>')
  const empty = (name: string) => {
    const meta = joint.inputMetadata.find((m) => m.name === name) as InferenceSession.TensorValueMetadata
    const shape = meta.shape.map((d) => (typeof d === 'number' ? d : 1))
    return new ort.Tensor('float32', new Float32Array(shape.reduce((a, b) => a * b, 1)), shape)
  }
  let first: Tensor = empty('input_states_1')
  let second: Tensor = empty('input_states_2')
  let last = blank
  const tokens: string[] = []
  let emitted = 0
  for (let step = 0; step < steps; ) {
    const frame = new Float32Array(width)
    for (let i = 0; i < width; i++) frame[i] = values[i * steps + step]
    const out = await joint.run({
      encoder_outputs: new ort.Tensor('float32', frame, [1, width, 1]),
      targets: new ort.Tensor('int32', Int32Array.of(last), [1, 1]),
      target_length: new ort.Tensor('int32', Int32Array.of(1), [1]),
      input_states_1: first,
      input_states_2: second,
    })
    const scores = out.outputs.data as Float32Array
    const best = (from: number, to: number) => {
      let at = from
      for (let i = from + 1; i < to; i++) if (scores[i] > scores[at]) at = i
      return at - from
    }
    const token = best(0, vocabulary.length)
    // O modelo diz também quantos instantes pode saltar.
    const skip = best(vocabulary.length, scores.length)
    if (token !== blank) {
      tokens.push(vocabulary[token])
      last = token
      first = out.output_states_1
      second = out.output_states_2
      emitted++
    }
    if (skip > 0 || token === blank || emitted >= MAX_PER_STEP) {
      step += Math.max(1, skip)
      emitted = 0
    }
  }
  return tokens.filter((p) => !/^<.*>$/.test(p)).join('').replace(/▁/g, ' ').trim()
}
