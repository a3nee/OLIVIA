/** Corta o som contínuo do microfone em frases, pelo que o detetor de voz diz. */
const RATE = 16_000
/** Para começar uma frase é preciso ter a certeza; para continuar basta menos. */
const START = 0.6
const KEEP = 0.35
/** Voz muito longe ou muito baixa (televisão noutra divisão) não conta. */
const MIN_LEVEL = 0.006
/** Uma pausa: já se pode ir transcrevendo, mas a pessoa pode continuar. */
const PAUSE = 0.6
/** Silêncio que dá a frase por acabada, e o que se espera se ela parecer a meio. */
const END_SILENCE = 1.8
const LONG_SILENCE = 3.2
const MIN_SPEECH = 0.35
const MAX_LENGTH = 30
const PRE_ROLL = 0.5

/** O que quem ouve acha da frase até à pausa: está acabada ou vem mais? */
export type Verdict = (unfinished: boolean) => void

/**
 * `onPhrase` recebe a frase acabada e, se desde a última pausa não houve mais voz,
 * o que `onPause` devolveu nessa pausa.
 */
export function createSegmenter<T>(
  onPhrase: (audio: Float32Array, pause?: T) => void,
  onPause?: (audio: Float32Array, verdict: Verdict) => T,
) {
  let frames: Float32Array[] = []
  let speaking = false
  let speech = 0
  let silence = 0
  let length = 0
  let pause: { value: T; verdict?: boolean } | undefined

  const reset = () => {
    frames = []
    speaking = false
    speech = silence = length = 0
    pause = undefined
  }

  const joined = () => {
    const audio = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
    let at = 0
    for (const f of frames) {
      audio.set(f, at)
      at += f.length
    }
    return audio
  }

  return {
    reset,
    /** `probability`: de 0 a 1, quão certo o detetor está de que o bloco é voz. */
    push(frame: Float32Array, probability: number) {
      const seconds = frame.length / RATE
      let sum = 0
      for (const v of frame) sum += v * v
      const audible = Math.sqrt(sum / frame.length) > MIN_LEVEL
      const sure = audible && probability >= START
      frames.push(frame)
      length += seconds

      if (!speaking) {
        if (!sure) {
          // Guarda-se o bocadinho anterior, para não cortar o início do «Olivia».
          while (length > PRE_ROLL && frames.length > 1) length -= frames.shift()!.length / RATE
          return
        }
        speaking = true
      }
      if (sure) speech += seconds
      if (audible && probability >= KEEP) {
        silence = 0
        pause = undefined
      } else silence += seconds

      if (onPause && !pause && silence >= PAUSE && speech >= MIN_SPEECH) {
        const current = {} as { value: T; verdict?: boolean }
        // Se a pessoa voltar a falar, este veredicto já não conta para nada.
        current.value = onPause(joined(), (unfinished) => (current.verdict = unfinished))
        pause = current
      }
      // Sem veredicto ainda, ou com a frase a meio, espera-se mais.
      const patient = pause && pause.verdict !== false
      if (silence < (patient ? LONG_SILENCE : END_SILENCE) && length < MAX_LENGTH) return

      if (speech >= MIN_SPEECH) onPhrase(joined(), pause?.value)
      reset()
    },
  }
}
