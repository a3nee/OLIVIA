import { decodeSounds, mouthAt, mouthMoves, SOUNDS_HEADER, type MouthMove, type SoundMouth } from '../shared/sounds.ts'
import { speakable } from './speakable.ts'

/**
 * Lê texto em voz alta com a voz da OLIVIA (pt-PT), mesmo enquanto a resposta
 * ainda está a ser escrita. Se o servidor falhar usa uma voz do Windows.
 */
let stop: (() => void) | undefined

/** Mede o volume da voz enquanto fala, para o logótipo da bolha mexer com ela. */
let meter: { context: AudioContext; analyser: AnalyserNode; data: Uint8Array<ArrayBuffer> } | undefined

/** Está a tocar som que não passa pelo medidor (a voz do Windows, ou o medidor ainda parado)? */
let blind = false
export const unmeasured = () => blind

function measure(audio: HTMLAudioElement) {
  blind = true
  try {
    if (!meter) {
      const context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      analyser.connect(context.destination)
      meter = { context, analyser, data: new Uint8Array(analyser.fftSize) }
    }
    void meter.context.resume()
    // Sem o contexto a correr o som passaria por ele e ficaria mudo: aí toca sem medir.
    if (meter.context.state !== 'running') return
    meter.context.createMediaElementSource(audio).connect(meter.analyser)
    blind = false
  } catch {
    // Medir é um extra: a voz toca na mesma.
  }
}

/** A parte que está a ser dita agora (para as legendas). */
let playing = ''
export const nowSaying = () => playing

/** O volume da fala agora, de 0 a 1. */
export function speakingLevel() {
  if (!meter || meter.context.state !== 'running') return 0
  meter.analyser.getByteTimeDomainData(meter.data)
  let sum = 0
  for (const v of meter.data) sum += ((v - 128) / 128) ** 2
  return Math.min(1, Math.sqrt(sum / meter.data.length) * 4)
}

/** O áudio a tocar e as formas da boca que o acompanham (vazio se a voz não diz os sons). */
let mouthing: { audio: HTMLAudioElement; moves: MouthMove[] } | undefined

/** A boca no som que está a ser dito. Sem resposta quando a voz não diz os sons (só a F07 os diz): aí usa-se speakingLevel(). */
export function mouthNow(): SoundMouth | undefined {
  if (!mouthing?.moves.length) return
  // O som ouve-se um pouco depois de sair do elemento (sobretudo com auscultadores sem fios).
  const late = meter?.context.outputLatency || 0
  return mouthAt(mouthing.moves, (mouthing.audio.currentTime - late) * 1000)
}

/** Onde acaba a última frase completa. Não corta abreviaturas nem blocos de código. */
export function sentenceEnd(markdown: string) {
  let end = 0
  for (const mark of markdown.matchAll(/(?<!\b(?:Dr|Dra|Sr|Sra|ex|n))[.!?…]["»)]?(?=\s)|\n/g)) {
    const next = mark.index + mark[0].length
    if (markdown.slice(0, next).split('```').length % 2) end = next
  }
  return end
}

/** Uma parte pronta a tocar. */
interface Spoken {
  blob: Blob
  moves: MouthMove[]
}

export interface Speaker {
  /** A resposta até agora: diz as frases que já estão completas. */
  add(markdown: string): void
  /** A resposta toda: diz o que falta e acaba. */
  end(markdown: string): void
}

export function createSpeaker(onEnd: () => void, onStart?: (said: () => string) => void, max = Infinity): Speaker {
  stopSpeaking()
  const queue: string[] = []
  let read = 0
  let said = ''
  let closed = false
  let done = false
  let full = false
  let started = false
  let wake = () => {}
  let audio: HTMLAudioElement | undefined
  const abort = new AbortController()

  const finish = () => {
    if (done) return
    done = true
    playing = ''
    abort.abort()
    audio?.pause()
    speechSynthesis.cancel()
    wake()
    onEnd()
  }
  stop = finish

  const take = (markdown: string, final: boolean) => {
    if (done || full) return
    // As notas para a memória vêm no fim e não são para dizer.
    const visible = markdown.split(/<memoria/i)[0]
    const rest = visible.slice(read)
    const length = final ? rest.length : sentenceEnd(rest)
    read += length
    for (const sentence of speakable(rest.slice(0, length)).split(/(?<=[.!?…])\s+|\n+/)) {
      if (!/[\p{L}\p{N}]/u.test(sentence) || full) continue
      if (said.length > max) {
        full = true
        queue.push('O resto está no ecrã.')
      } else {
        said += `${sentence} `
        queue.push(sentence)
      }
    }
    wake()
  }

  const fetchAudio = async (text: string) => {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: abort.signal,
    })
    if (!res.ok) throw new Error(`Voz: erro ${res.status}`)
    return { blob: await res.blob(), moves: mouthMoves(decodeSounds(res.headers.get(SOUNDS_HEADER))) }
  }

  const play = async ({ blob, moves }: Spoken) => {
    const url = URL.createObjectURL(blob)
    try {
      audio = new Audio(url)
      measure(audio)
      const ended = new Promise((resolve, reject) => {
        audio!.onended = resolve
        audio!.onpause = resolve
        audio!.onerror = reject
      })
      mouthing = { audio, moves }
      await audio.play()
      await ended
    } finally {
      if (mouthing?.audio === audio) mouthing = undefined
      blind = false
      URL.revokeObjectURL(url)
    }
  }

  const withWindows = (text: string) =>
    new Promise<void>((resolve) => {
      const voices = speechSynthesis.getVoices()
      const voice = voices.find((v) => v.lang === 'pt-PT') ?? voices.find((v) => v.lang.startsWith('pt'))
      if (!voice) return resolve()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.voice = voice
      utterance.lang = voice.lang
      blind = true
      utterance.onend = utterance.onerror = () => {
        blind = false
        resolve()
      }
      speechSynthesis.speak(utterance)
    })

  /** Junta as frases que já estão à espera; a primeira vai sozinha, para começar depressa. */
  const nextPart = () => {
    let part = queue.shift()!
    while (started && queue.length && part.length + queue[0].length < 220) part += ` ${queue.shift()}`
    return part
  }

  const run = async () => {
    let ready: { text: string; spoken: Promise<Spoken> } | undefined
    const prepare = () => {
      if (ready || !queue.length) return
      const text = nextPart()
      ready = { text, spoken: fetchAudio(text) }
      ready.spoken.catch(() => {})
    }
    while (!done) {
      prepare()
      if (!ready) {
        if (closed) break
        await new Promise<void>((resolve) => (wake = resolve))
        continue
      }
      const { text, spoken } = ready
      ready = undefined
      if (!started) {
        started = true
        onStart?.(() => said)
      }
      try {
        const current = await spoken
        if (done) return
        // A parte seguinte prepara-se enquanto esta toca.
        prepare()
        playing = text
        await play(current)
      } catch (e) {
        if (done) return
        console.warn(e)
        playing = text
        await withWindows(text)
      }
    }
    finish()
  }
  void run()

  return {
    add: (markdown) => take(markdown, false),
    end(markdown) {
      take(markdown, true)
      closed = true
      wake()
    },
  }
}

export function speak(markdown: string, onEnd: () => void) {
  createSpeaker(onEnd).end(markdown)
}

export const stopSpeaking = () => stop?.()
