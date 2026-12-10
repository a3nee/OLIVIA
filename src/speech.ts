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
