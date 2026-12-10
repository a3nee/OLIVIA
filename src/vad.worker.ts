/**
 * Diz, bloco a bloco, se o que o microfone ouve é uma pessoa a falar (Silero VAD).
 * Barulhos, pancadas e zumbidos ficam de fora, por muito altos que sejam.
 */
import { AutoModel, env, Tensor } from '@huggingface/transformers'
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

env.backends.onnx.wasm!.wasmPaths = { mjs, wasm }

export type VadReply =
  | { type: 'ready' }
  | { type: 'frame'; frame: Float32Array; speech: number }
  | { type: 'error'; message: string }

const reply = (message: VadReply, transfer: Transferable[] = []) => postMessage(message, { transfer })
const rate = new Tensor('int64', [16_000n], [])
const fresh = () => new Tensor('float32', new Float32Array(256), [2, 1, 128])
let memory = fresh()

const model = AutoModel.from_pretrained('onnx-community/silero-vad', {
  config: { model_type: 'custom' } as never,
  dtype: 'fp32',
}) as unknown as Promise<(input: object) => Promise<{ stateN: Tensor; output: Tensor }>>

// Os blocos têm de ser avaliados pela ordem em que chegam.
let queue: Promise<unknown> = model.then(
  () => reply({ type: 'ready' }),
  (e) => reply({ type: 'error', message: e.message }),
)

onmessage = ({ data }: MessageEvent<{ frame?: Float32Array; reset?: boolean }>) => {
  queue = queue
    .then(async () => {
      if (data.reset) memory = fresh()
      if (!data.frame) return
      const run = await model
      const { stateN, output } = await run({
        input: new Tensor('float32', data.frame.slice(), [1, data.frame.length]),
        sr: rate,
        state: memory,
      })
      memory = stateN
      reply({ type: 'frame', frame: data.frame, speech: Number(output.data[0]) }, [data.frame.buffer])
    })
    .catch((e) => reply({ type: 'error', message: e.message }))
}
