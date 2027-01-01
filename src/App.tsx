import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTO, type AppState, type Attachment, type Conversation, type Effort, type Mode, type Project, type Settings } from '../shared/types.ts'
import { api } from './api.ts'
import { transition } from './transition.ts'
import { Chat, type Request, type Spoken } from './components/Chat.tsx'
import { Icon } from './components/Icon.tsx'
import { MemoryPanel } from './components/MemoryPanel.tsx'
import { ProjectEditor } from './components/ProjectEditor.tsx'
import { SettingsPanel, type SettingsTab } from './components/SettingsPanel.tsx'
import { PluginsPanel } from './components/PluginsPanel.tsx'
import { ArtifactsPanel } from './components/ArtifactsPanel.tsx'
import { Sidebar } from './components/Sidebar.tsx'
import { Talk } from './components/Talk.tsx'
import { Today } from './components/Today.tsx'
import { VoiceBar } from './components/VoiceBar.tsx'
import { useVoiceMode } from './voice.ts'
import { speak } from './speech.ts'
import { setVocabulary } from './vocabulary.ts'
import { comboOf, resolveShortcuts } from '../shared/shortcuts.ts'
import { Palette, type PaletteItem } from './components/Palette.tsx'
import { TABS } from './components/SettingsPanel.tsx'
import type { Notice } from '../shared/types.ts'

export type View = { kind: 'today' } | { kind: 'chat'; id: string | null } | { kind: 'talk'; id: string | null } | { kind: 'settings'; tab?: SettingsTab } | { kind: 'plugins' } | { kind: 'artifacts' } | { kind: 'memory' } | { kind: 'project'; id: string | null }

/** Definições da próxima conversa, antes de ela existir. */
export type Draft = Pick<Conversation, 'projectId' | 'modelId' | 'effort' | 'mode' | 'useMemory' | 'web' | 'private'>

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
  /** A última conversa da aba de falar: ao voltar, continua-se de onde se estava. */
  const talked = useRef<string | null>(null)
  if (view.kind === 'talk') talked.current = view.id
  const [answering, setAnswering] = useState(false)
  const [running, setRunning] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [error, setError] = useState('')
  // Em ecrãs estreitos a barra lateral começa fechada.
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 760)

  const [spoken, setSpoken] = useState<Spoken | null>(null)
  // Um pedido por voz segue pelo chat aberto; noutro ecrã começa uma conversa.
  const ask = useCallback((text: string, onText: (partial: string) => void) => {
    return new Promise<string | null>((reply) => {
      setView((v) => (v.kind === 'chat' || v.kind === 'talk' ? v : { kind: 'chat', id: null }))
      setSpoken({ text, reply, onText })
    })
  }, [])
  const voice = useVoiceMode(ask, setError)

  useEffect(() => setVocabulary(state?.settings.vocabulary ?? ''), [state?.settings.vocabulary])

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
      // Na app de PC o aviso aparece no canto do ecrã (electron/overlay.ts), sem roubar o foco.
      if (!window.olivia?.overlay) {
        for (const n of found) new Notification(`OLIVIA · ${n.title}`, { body: n.text.slice(0, 200) })
        void window.olivia?.show()
      }
      if (idle.current) speak(found.map((n) => `${n.title}. ${n.text.slice(0, 600)}`).join('\n'), () => {})
      void reload()
    }
    const timer = setInterval(check, 4_000)
    return () => clearInterval(timer)
  }, [reload])

  // A localidade fica no browser (ecrã Hoje); o servidor precisa dela para o tempo pedido por voz.
  const serverPlace = state?.settings.assistant.place
  useEffect(() => {
    const place = localStorage.getItem('place') ?? ''
    if (serverPlace !== undefined && place && place !== serverPlace) void api('place', 'PUT', { place }).catch(() => {})
  }, [serverPlace])

  // O resumo do dia (no topo do ecrã) pede para abrir o Hoje.
  useEffect(() => window.olivia?.onOpenToday?.(() => setView({ kind: 'today' })), [])

  // A janela rápida pede para abrir aqui uma conversa.
  useEffect(
    () =>
      window.olivia?.onOpenConversation?.((id) => {
        void reload().then(() => setView({ kind: 'chat', id }))
      }),
    [reload],
  )

  const [palette, setPalette] = useState(false)
  const [request, setRequest] = useState<Request | null>(null)
  const keys = useRef(resolveShortcuts(undefined))
  keys.current = resolveShortcuts(state?.settings.shortcuts)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Quem está a escolher um atalho novo não deve acionar os outros.
      if ((e.target as HTMLElement | null)?.closest?.('.shortcuts.editable')) return
      const combo = comboOf(e)
      const id = combo && Object.entries(keys.current).find(([, c]) => c === combo)?.[0]
      if (id === 'nova') {
        setDraft(initialDraft())
        setView({ kind: 'chat', id: null })
      } else if (id === 'barra') {
        setSidebar((s) => !s)
      } else if (id === 'definicoes') {
        setView({ kind: 'settings' })
      } else if (id === 'paleta') {
        setPalette((open) => !open)
      } else if (id === 'procurar') {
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

  // Uma conversa privada apaga-se quando se sai dela (as Definições e a Memória não contam).
  const shown = full ? behind.current : view
  const shownId = shown.kind === 'chat' ? shown.id : null
  const before = useRef<string | null>(null)
  useEffect(() => {
    const prev = before.current
    before.current = shownId
    if (prev && prev !== shownId && state?.conversations.find((c) => c.id === prev)?.private) {
      void api(`conversations/${prev}`, 'DELETE').then(reload, () => {})
    }
  }, [shownId, state, reload])

  const paletteItems = (): PaletteItem[] => {
    const commands: PaletteItem[] = [
      { label: 'Nova conversa', icon: 'plus', hint: keys.current.nova, run: () => newChat() },
      { label: 'Conversa privada', icon: 'lock', hint: 'sem memória, apaga-se ao sair', run: () => newChat(null, true) },
      {
        label: 'Procurar nas conversas',
        icon: 'search',
        hint: keys.current.procurar,
        run: () => {
          setView((v) => (v.kind === 'settings' || v.kind === 'memory' ? behind.current : v))
          setSidebar(true)
          setTimeout(() => document.getElementById('search')?.focus())
        },
      },
      { label: 'Hoje', icon: 'sun', run: () => go({ kind: 'today' }) },
      { label: 'Falar com a Olivia', icon: 'face', run: () => talk(talked.current) },
      { label: 'Memória', icon: 'brain', run: () => go({ kind: 'memory' }) },
      { label: 'Plugins', icon: 'plug', run: () => go({ kind: 'plugins' }) },
      { label: 'Artifacts', icon: 'shapes', run: () => go({ kind: 'artifacts' }) },
      { label: 'Mostrar ou esconder a barra lateral', icon: 'sidebar', hint: keys.current.barra, run: () => setSidebar((s) => !s) },
    ]
    const all: [string, PaletteItem[]][] = [
      ['Ir para', commands],
      ['Definições', TABS.map((t): PaletteItem => ({ label: t.label, icon: 'settings', hint: t.about, run: () => go({ kind: 'settings', tab: t.id }) }))],
      ['Comandos', state!.settings.commands.filter((c) => c.name).map((c): PaletteItem => ({ label: `/${c.name}`, icon: 'edit', hint: c.prompt.slice(0, 70), run: () => prefill(`${c.prompt} `) }))],
      ['Projetos', state!.projects.map((p): PaletteItem => ({ label: p.name, icon: 'folder', run: () => go({ kind: 'project', id: p.id }) }))],
      ['Conversas', state!.conversations.slice(0, 40).map((c): PaletteItem => ({ label: c.title, icon: 'chat', run: () => go({ kind: 'chat', id: c.id }) }))],
    ]
    return all.flatMap(([group, items]) => items.map((item) => ({ ...item, group })))
  }

  const run = (promise: Promise<unknown>) => promise.then(reload).catch((e) => setError(e.message))

  if (!state) return <div className="loading">{error || <img className="mark" src="/logo.png" alt="A carregar…" />}</div>

  const go = (next: View) =>
    transition(() => {
      setView(next)
      if (window.innerWidth <= 760) setSidebar(false)
      setError('')
    })

  const prefill = (text: string) => {
    newChat()
    setTimeout(() => window.dispatchEvent(new CustomEvent('olivia:prefill', { detail: text })), 150)
  }

  /** Abre a conversa (ou uma nova) e envia logo o pedido. */
  const sendTo = (text: string, files: Attachment[], id?: string) => {
    setRequest({ text, files })
    if (id) go({ kind: 'chat', id })
    else newChat()
  }

  const newChat = (projectId: string | null = null, priv = false) => {
    setDraft({ ...initialDraft(), projectId, ...(priv ? { private: true, useMemory: false } : {}) })
    go({ kind: 'chat', id: null })
  }

  const talk = (id: string | null) => {
    const known = state.conversations.some((c) => c.id === id)
    if (!known) setDraft(initialDraft())
    go({ kind: 'talk', id: known ? id : null })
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

  const chat = (id: string | null, onCreated: (id: string) => void, extra?: { aloud: boolean; onBusy: (busy: boolean) => void }) => (
    <Chat
      onBackground={async (content, modelId, projectId) => {
        try {
          const task = await api<Conversation>('tasks', 'POST', { content, modelId, projectId, effort: draft.effort })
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
      request={request}
      conversationId={id}
      state={state}
      draft={draft}
      onDraft={setDraft}
      onCreated={onCreated}
      onConversation={upsert}
      onProject={(project) => setState((s) => s && { ...s, projects: [...s.projects.filter((p) => p.id !== project.id), project] })}
      onSettings={() => go({ kind: 'settings' })}
      onPrivate={() => newChat(null, true)}
      onError={setError}
      {...extra}
    />
  )

  return (
    <div className={full ? 'app full' : sidebar ? 'app' : 'app collapsed'}>
      {palette && <Palette items={paletteItems()} onClose={() => setPalette(false)} />}
      <Sidebar
        state={state}
        view={view}
        running={running}
        onSearch={() => {
          setSidebar(true)
          setTimeout(() => document.getElementById('search')?.focus())
        }}
        onOpen={go}
        onTalk={() => talk(talked.current)}
        voiceOn={voice.enabled}
        onVoice={voice.toggle}
        onNewChat={(projectId) => newChat(projectId)}
        onRename={(c, title) => run(api(`conversations/${c.id}`, 'PATCH', { title }))}
        onPin={(c) => run(api(`conversations/${c.id}`, 'PATCH', { pinned: !c.pinned }))}
        onDelete={(c) => {
          if (view.kind === 'chat' && view.id === c.id) newChat()
          if (view.kind === 'talk' && view.id === c.id) talk(null)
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
          <Today state={state} running={running} onAsk={prefill} onSend={sendTo} onChat={(id) => go({ kind: 'chat', id })} onSettings={(tab) => go({ kind: 'settings', tab })} onError={setError} />
        )}
        {view.kind === 'chat' && chat(view.id, (id) => transition(() => setView({ kind: 'chat', id })))}
        {view.kind === 'talk' && (
          <Talk voice={voice} busy={answering} onNew={view.id ? () => talk(null) : undefined}>
            {chat(view.id, (id) => setView({ kind: 'talk', id }), { aloud: true, onBusy: setAnswering })}
          </Talk>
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
        {view.kind === 'artifacts' && <ArtifactsPanel onAsk={prefill} onOpen={(id) => go({ kind: 'chat', id })} onError={setError} />}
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
        {/* Na aba de falar, o estado da voz está por baixo da cara. */}
        {view.kind !== 'talk' && <VoiceBar voice={voice} />}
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
