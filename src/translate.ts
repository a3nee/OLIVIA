import { stream } from './api.ts'

/** O reconhecimento não traduz: o ditado sai em português e, ao acabar, vai a um modelo. */
export async function translateToEnglish(text: string, signal: AbortSignal = new AbortController().signal): Promise<string> {
  let out = ''
  await stream('transform', { text, instruction: 'Translate to natural English, keeping the tone and meaning.' }, signal, (event) => {
    if (event.type === 'delta') out += event.text
    if (event.type === 'error') throw new Error(event.message)
  })
  if (!out.trim()) throw new Error('A tradução veio vazia.')
  return out.trim()
}
