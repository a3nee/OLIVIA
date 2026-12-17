/**
 * Transcreve enquanto a pessoa fala: o que ainda está em aberto é reescrito de cada vez,
 * e a cada pausa o texto até lá fica fechado. Esse texto é para ir vendo: no fim a gravação
 * é transcrita inteira, porque uma hesitação a meio corta a frase e tira o contexto ao Whisper.
 */
const RATE = 16_000
/** Silêncio que chega para fechar um pedaço. */
const PAUSE = 0.4
/** Pedaços mais curtos do que isto dão pouco contexto ao Whisper. */
const MIN_PIECE = 2.5
/** O Whisper ouve 30 s de cada vez: antes disso corta-se, mesmo sem pausa. */
const MAX_PIECE = 25
/** Som novo que justifica voltar a transcrever o que está em aberto. */
const FRESH = 0.5

const level = (frame: Float32Array) => {
  let sum = 0
  for (const v of frame) sum += v * v
  return Math.sqrt(sum / frame.length)
}

/** Há aqui alguém a falar? Fala baixa conta: distingue-se de um zumbido porque sobe e desce. */
export function voiced(frames: Float32Array[]) {
  if (frames.some((f) => f.some((v) => Math.abs(v) > 0.02))) return true
  if (!frames.some((f) => f.some((v) => Math.abs(v) > 0.003))) return false
  const levels = frames.map(level).sort((a, b) => a - b)
  return levels[Math.floor(levels.length * 0.95)] > 4 * levels[Math.floor(levels.length * 0.1)]
}

/** O que o Whisper escreve quando ouve ruído: vem das legendas com que foi treinado. */
const INVENTED = /^(legendas? (pela|por|da)\b.*|.*amara\.org.*|(muito )?obrigad[oa] por (assistir|verem?|terem assistido).*|inscreva-se no canal.*|\W*(m[uú]sica|aplausos|sil[eê]ncio|risos)\W*|\W+)$/i

export const clean = (text: string) => (INVENTED.test(text.trim()) ? '' : text.trim())

const split = (text: string) => text.split(/\s+/).filter(Boolean)
const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** Quantas palavras, a contar do início, são as mesmas nas duas tentativas. */
export function agreement(before: string[], now: string[]) {
  let n = 0
  while (n < before.length && n < now.length && bare(before[n]) === bare(now[n])) n++
  return n
}

const join = (frames: Float32Array[]) => {
  const audio = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
  let at = 0
  for (const f of frames) {
    audio.set(f, at)
    at += f.length
  }
  return audio
}

/** Quantos blocos, a contar do início, já se podem fechar; 0 se ainda não. */
export function findCut(frames: Float32Array[]): number {
  if (!frames.length) return 0
  const perSecond = RATE / frames[0].length
  if (frames.length < MIN_PIECE * perSecond) return 0
  const levels = frames.map(level)
  // Pausa é relativa a quem fala: com ruído de fundo, o silêncio nunca chega a zero.
  const quiet = Math.max(0.0008, 0.15 * levels.reduce((a, b) => Math.max(a, b), 0))
  const max = Math.floor(MAX_PIECE * perSecond)
  const need = Math.ceil(PAUSE * perSecond)

  let end = Math.min(frames.length, max)
  while (end > 0) {
    let start = end
    while (start > 0 && levels[start - 1] < quiet) start--
    if (end - start >= need) {
      const cut = Math.floor((start + end) / 2)
      if (cut >= MIN_PIECE * perSecond) return cut
    }
    end = start - 1
  }
  if (frames.length < max) return 0

  // Nenhuma pausa: corta-se no momento mais calado dos últimos segundos.
  let best = max - 1
  for (let i = max - Math.floor(5 * perSecond); i < max; i++) if (levels[i] < levels[best]) best = i
  return best
}

/** `onText` recebe tudo o que se disse até agora e quantas palavras, do início, já não devem mudar. */
export function createLive(
  transcribe: (audio: Float32Array) => Promise<string>,
  onText: (text: string, settled: number) => void,
) {
  let frames: Float32Array[] = []
  const all: Float32Array[] = []
  let fresh = 0
  let finishing = false
  let cancelled = false
  let heard = false
  let wake = () => {}
  const closed: string[] = []

  let guess: string[] = []
  const show = (open = '') => {
    const words = split(open)
    // O fim de uma tentativa ainda pode mudar; o que se repetiu de uma para a outra, não.
    const settled = split(closed.join(' ')).length + agreement(guess, words)
    guess = words
    if (!cancelled) onText([...closed, open].filter(Boolean).join(' '), settled)
  }

  const run = async () => {
    while (!cancelled) {
      const cut = finishing ? 0 : findCut(frames)
      if (cut) {
        const piece = frames.slice(0, cut)
        frames = frames.slice(cut)
        if (!voiced(piece)) continue
        heard = true
        const text = clean(await transcribe(join(piece)))
        if (text) closed.push(text)
        show()
      } else if (finishing) {
        if (voiced(all)) {
          heard = true
          const text = clean(await transcribe(join(all)))
          if (text) closed.splice(0, closed.length, text)
          show()
        }
        break
      } else if (fresh >= FRESH * RATE && voiced(frames)) {
        fresh = 0
        heard = true
        show(clean(await transcribe(join(frames))))
      } else {
        await new Promise<void>((resolve) => (wake = resolve))
      }
    }
    return { text: closed.join(' '), heard }
  }

  const done = run()

  return {
    /** Resolve depois de `finish` ou `cancel`; rejeita se a transcrição falhar. */
    done,
    push(frame: Float32Array) {
      if (finishing || cancelled) return
      frames.push(frame)
      all.push(frame)
      fresh += frame.length
      wake()
    },
    finish() {
      finishing = true
      wake()
    },
    cancel() {
      cancelled = true
      wake()
    },
  }
}
