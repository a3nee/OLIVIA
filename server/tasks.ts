/** Tarefas em segundo plano: um pedido que corre numa conversa própria e avisa quando acaba. */
import { randomUUID } from 'node:crypto'
import { AUTO, EFFORTS, type Conversation, type Effort } from '../shared/types.ts'
import { send } from './chat.ts'
import { conversations, projects } from './db.ts'
import { notify } from './schedule.ts'

const active = new Set<string>()
const MAX = 3

export const runningTasks = () => [...active]

export function startTask(prompt: string, options: { modelId?: string; effort?: Effort; projectId?: string } = {}): Conversation {
  const content = prompt.trim()
  if (!content) throw new Error('Falta dizer o que é para fazer.')
  if (active.size >= MAX) throw new Error(`Já há ${MAX} tarefas a correr. Espera que uma acabe.`)
  const now = Date.now()
  // Num projeto com pasta, a tarefa trabalha lá dentro; sem ninguém a ver, só faz o que não é arriscado.
  const project = options.projectId ? projects.get(options.projectId) : undefined
  const inProject = Boolean(project?.workdir)
  const conversation: Conversation = {
    id: randomUUID(),
    title: `${inProject ? `${project!.name} · ` : ''}${content.split('\n')[0]}`.slice(0, 70),
    projectId: inProject ? project!.id : null,
    modelId: options.modelId || AUTO,
    effort: options.effort && EFFORTS.includes(options.effort) ? options.effort : 'medium',
    mode: inProject ? 'auto' : 'chat',
    useMemory: true,
    web: true,
    pinned: false,
    createdAt: now,
    updatedAt: now,
  }
  conversations.save(conversation)
  active.add(conversation.id)
  let answer = ''
  let failed = ''
  send(
    { ...conversation },
    { content, attachments: [] },
    (event) => {
      if (event.type !== 'done') return
      answer = event.message.content
      failed = event.message.error
    },
    AbortSignal.timeout(15 * 60_000),
    'routine',
  )
    .catch((e: Error) => void (failed = e.message))
    .finally(() => {
      active.delete(conversation.id)
      // Apagada a meio: não há nada para avisar.
      if (!conversations.get(conversation.id)) return
      notify({
        title: answer ? 'Tarefa pronta' : 'A tarefa não correu bem',
        text: answer ? conversation.title : failed || 'Não houve resposta.',
        conversationId: conversation.id,
      })
    })
  return conversation
}
