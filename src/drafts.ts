import type { Attachment } from '../shared/types.ts'

/** O que ficou por enviar em cada conversa. O texto sobrevive a fechar a app; os anexos não. */
export interface Unsent {
  text: string
  files: Attachment[]
}

const KEY = 'rascunhos'
const kept = new Map<string, Unsent>()
try {
  for (const [id, text] of Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}'))) kept.set(id, { text: String(text), files: [] })
} catch {
  // rascunhos estragados: começa sem nenhum
}
/** Conversas privadas nunca vão para o disco. */
const secret = new Set<string>()

const save = () => {
  const texts = [...kept].filter(([id, d]) => d.text.trim() && !secret.has(id)).map(([id, d]) => [id, d.text.slice(0, 20_000)])
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(texts.slice(-30))))
}

export const draftOf = (id: string): Unsent => kept.get(id) ?? { text: '', files: [] }

export function keepDraft(id: string, draft: Unsent, isPrivate: boolean) {
  if (isPrivate) secret.add(id)
  kept.delete(id)
  if (draft.text.trim() || draft.files.length) kept.set(id, draft)
  save()
}

/** Uma conversa apagada leva o rascunho com ela. */
export function forgetDrafts(exists: (id: string) => boolean) {
  for (const id of [...kept.keys()]) if (!exists(id)) kept.delete(id)
  save()
}
