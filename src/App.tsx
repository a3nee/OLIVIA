import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTO, type AppState, type Conversation, type Effort, type Mode, type Project, type Settings } from '../shared/types.ts'
import { api } from './api.ts'
import { Chat, type Spoken } from './components/Chat.tsx'
import { Icon } from './components/Icon.tsx'
import { MemoryPanel } from './components/MemoryPanel.tsx'
import { ProjectEditor } from './components/ProjectEditor.tsx'
import { SettingsPanel, type SettingsTab } from './components/SettingsPanel.tsx'
import { PluginsPanel } from './components/PluginsPanel.tsx'
import { ArtifactsPanel } from './components/ArtifactsPanel.tsx'
import { Sidebar } from './components/Sidebar.tsx'
import { Today } from './components/Today.tsx'
import { VoiceBar } from './components/VoiceBar.tsx'
import { useVoiceMode } from './voice.ts'
import { speak } from './speech.ts'
import type { Notice } from '../shared/types.ts'

export type View = { kind: 'today' } | { kind: 'chat'; id: string | null } | { kind: 'settings'; tab?: SettingsTab } | { kind: 'plugins' } | { kind: 'artifacts' } | { kind: 'memory' } | { kind: 'project'; id: string | null }

/** Definições da próxima conversa, antes de ela existir. */
export type Draft = Pick<Conversation, 'projectId' | 'modelId' | 'effort' | 'mode' | 'useMemory' | 'web'>

const initialDraft = (): Draft => ({
  projectId: null,
  modelId: localStorage.getItem('model') ?? AUTO,
  effort: (localStorage.getItem('effort') as Effort) ?? 'medium',
  // O acesso total não fica memorizado: é uma escolha de cada conversa.
  mode: (localStorage.getItem('mode') as Mode) || 'chat',
  useMemory: true,
  web: true,
})

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  // A primeira vez que se abre em cada dia começa no «Hoje».
  const [view, setView] = useState<View>(() => (localStorage.getItem('today') === new Date().toDateString() ? { kind: 'chat', id: null } : { kind: 'today' }))
  useEffect(() => localStorage.setItem('today', new Date().toDateString()), [])
  // As Definições e a Memória ocupam a janela toda; a seta volta ao sítio de onde se veio.
  const full = view.kind === 'settings' || view.kind === 'memory'
  const behind = useRef<View>({ kind: 'chat', id: null })
  if (!full) behind.current = view
  const [running, setRunning] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [error, setError] = useState('')
  // Em ecrãs estreitos a barra lateral começa fechada.
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 760)

  const [spoken, setSpoken] = useState<Spoken | null>(null)
  // Um pedido por voz segue pelo chat aberto; noutro ecrã começa uma conversa.
  const ask = useCallback((text: string, onText: (partial: string) => void) => {
    return new Promise<string | null>((reply) => {
      setView((v) => (v.kind === 'chat' ? v : { kind: 'chat', id: null }))
      setSpoken({ text, reply, onText })
    })
  }, [])
  const voice = useVoiceMode(ask, setError)

  const reload = useCallback(() => api<AppState>('state').then(setState, (e) => setError(e.message)), [])
  useEffect(() => void reload(), [reload])

  // Lembretes e rotinas: avisa, e diz em voz alta se o modo de voz estiver à espera.
  const [notices, setNotices] = useState<Notice[]>([])
  const idle = useRef(false)
  idle.current = voice.state === 'listening'
  useEffect(() => {
    let before = ''
    const check = async () => {
      // As tarefas em segundo plano criam conversas sem passar por aqui.
      const tasks = await api<string[]>('tasks').catch(() => null)
      if (tasks && tasks.join() !== before) {
        before = tasks.join()
        setRunning(tasks)
        void reload()
      }
      const found = await api<Notice[]>('assistant/notices').catch(() => [])
      if (!found.length) return
      setNotices((list) => [...list, ...found])
      for (const n of found) new Notification(`OLIVIA · ${n.title}`, { body: n.text.slice(0, 200) })
      void window.olivia?.show()
      if (idle.current) speak(found.map((n) => `${n.title}. ${n.text.slice(0, 600)}`).join('\n'), () => {})
      void reload()
    }
    const timer = setInterval(check, 4_000)
    return () => clearInterval(timer)
  }, [reload])

  // A janela rápida pede para abrir aqui uma conversa.
  useEffect(
    () =>
      window.olivia?.onOpenConversation?.((id) => {
        void reload().then(() => setView({ kind: 'chat', id }))
      }),
    [reload],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key === 'n') {
        setDraft(initialDraft())
        setView({ kind: 'chat', id: null })
      } else if (key === 'b') {
        setSidebar((s) => !s)
      } else if (key === ',') {
        setView({ kind: 'settings' })
      } else if (key === 'k') {
        // A pesquisa está na barra lateral, que não aparece em ecrã inteiro.
        setView((v) => (v.kind === 'settings' || v.kind === 'memory' ? behind.current : v))
        setSidebar(true)
        setTimeout(() => document.getElementById('search')?.focus())
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const run = (promise: Promise<unknown>) => promise.then(reload).catch((e) => setError(e.message))

  if (!state) return <div className="loading">{error || 'A carregar…'}</div>

  const go = (next: View) => {
    setView(next)
    if (window.innerWidth <= 760) setSidebar(false)
    setError('')
  }

  const newChat = (projectId: string | null = null) => {
    setDraft({ ...initialDraft(), projectId })
    go({ kind: 'chat', id: null })
  }

  const upsert = (conversation: Conversation) =>
    setState(
      (s) =>
        s && {
          ...s,
          conversations: [conversation, ...s.conversations.filter((c) => c.id !== conversation.id)].sort(
            (a, b) => b.updatedAt - a.updatedAt,
          ),
        },
    )

  const editing = view.kind === 'project' ? state.projects.find((p) => p.id === view.id) : undefined

  return (
    <div className={full ? 'app full' : sidebar ? 'app' : 'app collapsed'}>
      <Sidebar
        state={state}
        view={view}
        running={running}
        onOpen={go}
        voiceOn={voice.enabled}
        onVoice={voice.toggle}
        onNewChat={newChat}
        onRename={(c, title) => run(api(`conversations/${c.id}`, 'PATCH', { title }))}
        onPin={(c) => run(api(`conversations/${c.id}`, 'PATCH', { pinned: !c.pinned }))}
        onDelete={(c) => {
          if (view.kind === 'chat' && view.id === c.id) newChat()
          run(api(`conversations/${c.id}`, 'DELETE'))
        }}
      />
      <main>
        {error && (
          <div className="banner" role="alert">
            {error}
            <button className="ghost" onClick={() => setError('')} aria-label="Fechar">
              <Icon name="x" />
            </button>
          </div>
        )}
        {notices.map((n, i) => (
          <div key={i} className="banner info" role="status">
            <span>
              <strong>{n.title}:</strong> {n.text.slice(0, 300)}
            </span>
            {n.conversationId && (
              <button
                className="open"
                onClick={() => {
                  go({ kind: 'chat', id: n.conversationId! })
                  setNotices((list) => list.filter((x) => x !== n))
                }}
              >
                Abrir
              </button>
            )}
            <button className="ghost" onClick={() => setNotices((list) => list.filter((x) => x !== n))} aria-label="Fechar">
              <Icon name="x" />
            </button>
          </div>
        ))}
        {view.kind === 'today' && (
          <Today state={state} running={running} onChat={(id) => go({ kind: 'chat', id })} onSettings={(tab) => go({ kind: 'settings', tab })} onError={setError} />
        )}
        {view.kind === 'chat' && (
          <Chat
            onBackground={async (content, modelId) => {
              try {
                const task = await api<Conversation>('tasks', 'POST', { content, modelId, effort: draft.effort })
                upsert(task)
                setRunning((ids) => [...ids, task.id])
                setError('')
                return true
              } catch (e) {
                setError((e as Error).message)
                return false
              }
            }}
            spoken={spoken}
            conversationId={view.id}
            state={state}
            draft={draft}
            onDraft={setDraft}
            onCreated={(id) => setView({ kind: 'chat', id })}
            onConversation={upsert}
            onProject={(project) => setState((s) => s && { ...s, projects: [...s.projects.filter((p) => p.id !== project.id), project] })}
            onSettings={() => go({ kind: 'settings' })}
            onError={setError}
          />
        )}
        {view.kind === 'settings' && (
          <SettingsPanel
            initialTab={view.tab}
            settings={state.settings}
            onChange={(settings: Settings) => setState((s) => s && { ...s, settings })}
            onError={setError}
          />
        )}
        {view.kind === 'plugins' && (
          <PluginsPanel
            settings={state.settings}
            onChange={(settings: Settings) => setState((s) => s && { ...s, settings })}
            onConfigure={(tab) => go({ kind: 'settings', tab })}
            onError={setError}
          />
        )}
        {view.kind === 'artifacts' && <ArtifactsPanel onOpen={(id) => go({ kind: 'chat', id })} onError={setError} />}
        {view.kind === 'memory' && <MemoryPanel onError={setError} />}
        {view.kind === 'project' && (
          <ProjectEditor
            key={view.id ?? 'novo'}
            project={editing}
            base={state.settings.memoryFolder.split('/').slice(0, -1).join('/')}
            onSave={async (values) => {
              try {
                const saved = await api<Project>(
                  editing ? `projects/${editing.id}` : 'projects',
                  editing ? 'PATCH' : 'POST',
                  values,
                )
                await reload()
                newChat(saved.id)
              } catch (e) {
                setError((e as Error).message)
              }
            }}
            onDelete={() => {
              if (!editing) return
              newChat()
              run(api(`projects/${editing.id}`, 'DELETE'))
            }}
          />
        )}
        <VoiceBar voice={voice} />
      </main>
      {/* Fica depois das zonas de arrastar a janela, senão elas engolem o clique. */}
      {full ? (
        <button className="ghost menu-toggle" onClick={() => go(behind.current)} aria-label="Voltar" title="Voltar">
          <Icon name="back" />
        </button>
      ) : (
        <button className="ghost menu-toggle" onClick={() => setSidebar(!sidebar)} aria-label="Barra lateral" title="Ctrl+B">
          <Icon name="sidebar" />
        </button>
      )}
    </div>
  )
}
