/** Corta o som contínuo do microfone em frases, pelo volume. */
const RATE = 16_000
const MIN_LEVEL = 0.012
const END_SILENCE = 0.65
const MIN_SPEECH = 0.35
const MAX_LENGTH = 20
const PRE_ROLL = 0.3

export function createSegmenter(onPhrase: (audio: Float32Array) => void) {
  let frames: Float32Array[] = []
  let speaking = false
  let speech = 0
  let silence = 0
  let length = 0
  let floor = 0.004

  const reset = () => {
    frames = []
    speaking = false
    speech = silence = length = 0
  }

  return {
    reset,
    push(frame: Float32Array) {
      const seconds = frame.length / RATE
      let sum = 0
      for (const v of frame) sum += v * v
      const level = Math.sqrt(sum / frame.length)
      const loud = level > Math.max(MIN_LEVEL, floor * 3)
      frames.push(frame)
      length += seconds

      if (!speaking) {
        if (!loud) {
          // O ruído da sala ajusta o limiar; guarda-se só o bocadinho anterior à fala.
          floor += (level - floor) * 0.02
          while (length > PRE_ROLL && frames.length > 1) length -= frames.shift()!.length / RATE
          return
        }
        speaking = true
      }
      if (loud) {
        speech += seconds
        silence = 0
      } else silence += seconds
      if (silence < END_SILENCE && length < MAX_LENGTH) return

      if (speech >= MIN_SPEECH) {
        const audio = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
        let at = 0
        for (const f of frames) {
          audio.set(f, at)
          at += f.length
        }
        onPhrase(audio)
      }
      reset()
    },
  }
}
