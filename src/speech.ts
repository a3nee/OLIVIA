/** Lê um texto em voz alta com as vozes do Windows, de preferência pt-PT. */
export function speak(markdown: string, onEnd: () => void) {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' (código omitido) ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`>|]/g, '')
  const utterance = new SpeechSynthesisUtterance(text)
  const voices = speechSynthesis.getVoices()
  utterance.lang = 'pt-PT'
  utterance.voice = voices.find((v) => v.lang === 'pt-PT') ?? voices.find((v) => v.lang.startsWith('pt')) ?? null
  utterance.onend = onEnd
  utterance.onerror = onEnd
  speechSynthesis.cancel()
  speechSynthesis.speak(utterance)
}

export const stopSpeaking = () => speechSynthesis.cancel()

/** Se o Windows tem alguma voz em português (as vozes chegam depois do arranque). */
export const hasPortugueseVoice = () => speechSynthesis.getVoices().some((v) => v.lang.startsWith('pt'))

/** Resposta curta para ler em voz alta; o resto fica no ecrã. */
export function spokenPart(text: string, max = 600) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'))
  return `${cut.slice(0, end > max / 3 ? end + 1 : max)} O resto está no ecrã.`
}
