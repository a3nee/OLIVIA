import { speakable } from './speakable.ts'

/**
 * Lê texto em voz alta com a voz da OLIVIA (pt-PT), mesmo enquanto a resposta
 * ainda está a ser escrita. Se o servidor falhar usa uma voz do Windows.
 */
let stop: (() => void) | undefined

/** Onde acaba a última frase completa. Não corta abreviaturas nem blocos de código. */
export function sentenceEnd(markdown: string) {
  let end = 0
  for (const mark of markdown.matchAll(/(?<!\b(?:Dr|Dra|Sr|Sra|ex|n))[.!?…]["»)]?(?=\s)|\n/g)) {
    const next = mark.index + mark[0].length
    if (markdown.slice(0, next).split('```').length % 2) end = next
  }
  return end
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
    return res.blob()
  }

  const play = async (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    try {
      audio = new Audio(url)
      const ended = new Promise((resolve, reject) => {
        audio!.onended = resolve
        audio!.onpause = resolve
        audio!.onerror = reject
      })
      await audio.play()
      await ended
    } finally {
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
      utterance.onend = utterance.onerror = () => resolve()
      speechSynthesis.speak(utterance)
    })

  /** Junta as frases que já estão à espera; a primeira vai sozinha, para começar depressa. */
  const nextPart = () => {
    let part = queue.shift()!
    while (started && queue.length && part.length + queue[0].length < 220) part += ` ${queue.shift()}`
    return part
  }

  const run = async () => {
    let ready: { text: string; blob: Promise<Blob> } | undefined
    const prepare = () => {
      if (ready || !queue.length) return
      const text = nextPart()
      ready = { text, blob: fetchAudio(text) }
      ready.blob.catch(() => {})
    }
    while (!done) {
      prepare()
      if (!ready) {
        if (closed) break
        await new Promise<void>((resolve) => (wake = resolve))
        continue
      }
      const { text, blob } = ready
      ready = undefined
      if (!started) {
        started = true
        onStart?.(() => said)
      }
      try {
        const current = await blob
        if (done) return
        // A parte seguinte prepara-se enquanto esta toca.
        prepare()
        await play(current)
      } catch (e) {
        if (done) return
        console.warn(e)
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
