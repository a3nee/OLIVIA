/** O que a OLIVIA já criou nas conversas: páginas, código e imagens. */
import { parseCards, parseQuiz } from '../shared/study.ts'
import type { Artifact, Conversation, Message, StudySet } from '../shared/types.ts'

const CODE = /^```([\w+#.-]*)[^\n]*\n([\s\S]*?)^```/gm
const IMAGE = /!\[[^\]]*\]\((\/api\/images\/[\w-]+\.(?:jpg|png))\)/g
/** Blocos que são da própria app, não trabalho feito para a pessoa. */
const INTERNAL = new Set(['acao', 'perguntas', 'teste', 'cartoes'])
/** Um excerto de duas linhas não é um artefacto. */
const MIN_LINES = 5

function title(code: string, language: string, request: string) {
  const named = /<title>([^<]{1,80})<\/title>/i.exec(code)?.[1].trim()
  return named || request.split('\n')[0].slice(0, 60) || language || 'Código'
}

export function artifactsFrom(conversation: Pick<Conversation, 'id' | 'title'>, messages: Message[]): Artifact[] {
  const found: Artifact[] = []
  let request = ''
  for (const m of messages) {
    if (m.role === 'user') {
      request = m.content
      continue
    }
    const base = { conversationId: conversation.id, conversationTitle: conversation.title, createdAt: m.createdAt }
    let n = 0
    for (const [, tag, code] of m.content.matchAll(CODE)) {
      const language = tag.toLowerCase()
      const page = language === 'html' || language === 'svg'
      if (INTERNAL.has(language) || (!page && code.trimEnd().split('\n').length < MIN_LINES)) continue
      found.push({ ...base, id: `${m.id}-${n++}`, kind: page ? 'pagina' : 'codigo', language, content: code, title: title(code, language, request) })
    }
    for (const [, address] of m.content.matchAll(IMAGE)) {
      found.push({ ...base, id: `${m.id}-${n++}`, kind: 'imagem', language: '', content: address, title: title('', 'Imagem', request) })
    }
  }
  return found
}

/** Os questionários e cartões já feitos, para voltar a estudar. */
export function studyFrom(conversation: Pick<Conversation, 'id' | 'title'>, messages: Message[]): StudySet[] {
  const found: StudySet[] = []
  for (const m of messages) {
    if (m.role !== 'assistant') continue
    let n = 0
    for (const [, tag, source] of m.content.matchAll(CODE)) {
      const quiz = tag === 'teste' ? parseQuiz(source) : null
      const count = quiz ? quiz.perguntas.length : tag === 'cartoes' ? parseCards(source).length : 0
      if (!count) continue
      found.push({
        id: `${m.id}-${n++}`, conversationId: conversation.id, kind: quiz ? 'teste' : 'cartoes',
        title: quiz?.titulo || conversation.title, count, source, createdAt: m.createdAt,
      })
    }
  }
  return found
}
