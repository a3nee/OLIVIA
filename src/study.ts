import { createContext } from 'react'
import { hash, type Verdict } from '../shared/study.ts'

/** O que um questionário precisa de saber do sítio onde está. */
export const Study = createContext<{
  /** Manda uma pergunta para a conversa; null quando não dá. */
  ask: ((text: string) => void) | null
  /** Guardar as respostas neste computador (nas conversas privadas não). */
  keep: boolean
  /** A resposta ainda está a chegar. */
  live: boolean
}>({ ask: null, keep: false, live: false })

/** Como ficou um questionário ou baralho da última vez. */
export interface Progress {
  given: Record<number, string[]>
  /** Preenchido depois de corrigir. */
  verdicts?: Record<number, Verdict>
  /** Certas e total da última vez que se fez tudo. */
  score?: [number, number]
}

const KEY = 'estudo'
const read = (): Record<string, Progress> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
// O «s» evita que o JSON ordene as chaves como números e se perca qual é a mais antiga.
const keyOf = (source: string) => `s${hash(source.trim())}`

export const progressOf = (source: string): Progress | undefined => read()[keyOf(source)]

export function keepProgress(source: string, progress: Progress) {
  const all = read()
  const key = keyOf(source)
  delete all[key]
  all[key] = progress
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-100))))
}
