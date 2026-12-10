/**
 * Lê texto em voz alta com a Raquel (pt-PT). Sem internet usa uma voz portuguesa
 * do Windows, se houver.
 */
let stop: (() => void) | undefined

export function speak(markdown: string, onEnd: () => void) {
  stopSpeaking()
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' (código omitido) ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`>|]/g, '')

  const abort = new AbortController()
  let audio: HTMLAudioElement | undefined
  let url = ''
  let done = false
  const finish = () => {
    if (done) return
    done = true
    abort.abort()
    audio?.pause()
    if (url) URL.revokeObjectURL(url)
    speechSynthesis.cancel()
    onEnd()
  }
  stop = finish

  const withWindows = () => {
    const voices = speechSynthesis.getVoices()
    const voice = voices.find((v) => v.lang === 'pt-PT') ?? voices.find((v) => v.lang.startsWith('pt'))
    if (!voice) return finish()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.onend = finish
    utterance.onerror = finish
    speechSynthesis.speak(utterance)
  }

  const withRaquel = async () => {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: abort.signal,
    })
    if (!res.ok) throw new Error(`Voz: erro ${res.status}`)
    url = URL.createObjectURL(await res.blob())
    if (done) return URL.revokeObjectURL(url)
    audio = new Audio(url)
    audio.onended = finish
    audio.onerror = finish
    await audio.play()
  }

  withRaquel().catch((e) => {
    if (done) return
    console.warn(e)
    withWindows()
  })
}

export const stopSpeaking = () => stop?.()

/** Resposta curta para ler em voz alta; o resto fica no ecrã. */
export function spokenPart(text: string, max = 600) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'))
  return `${cut.slice(0, end > max / 3 ? end + 1 : max)} O resto está no ecrã.`
}
