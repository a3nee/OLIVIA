import { Generating } from './Generating.tsx'
import { Fragment, useEffect, useRef, useState } from 'react'
import { clock, dayLabel } from '../../shared/chatText.ts'
import { AUTO, EFFORT_LABELS, type AppState, type Attachment, type Conversation, type Message, type Project } from '../../shared/types.ts'
import { MEDIA_MODEL } from '../../shared/models.ts'
import { api, stream } from '../api.ts'
import type { Draft } from '../App.tsx'
import { forgetDrafts, type Unsent } from '../drafts.ts'
import { createSpeaker, speak, stopSpeaking, type Speaker } from '../speech.ts'
import { MAX_SPOKEN } from '../voice.ts'
import { Composer } from './Composer.tsx'
import { Dropdown } from './Dropdown.tsx'
import { Find } from './Find.tsx'
import { Icon } from './Icon.tsx'
import { Markdown } from './Markdown.tsx'
import { Opinion } from './Opinion.tsx'
import { Quote } from './Quote.tsx'
import { Rosette } from './Rosette.tsx'
import { Preview, usePreview } from './Preview.tsx'
import { Answer } from './Questions.tsx'
import { Study } from '../study.ts'
import { Trace, Working } from './Thinking.tsx'

/** Pedido feito por voz: o Chat envia-o e devolve a resposta (null se falhar). */
export interface Spoken {
  text: string
  reply: (answer: string | null) => void
  /** A resposta à medida que é escrita, para começar logo a falar. */
  onText: (text: string) => void
  taken?: boolean
}

/** Pedido feito noutro ecrã: o Chat envia-o assim que abre. */
export interface Request {
  text: string
  files: Attachment[]
  taken?: boolean
}

interface Props {
  spoken: Spoken | null
  request: Request | null
  conversationId: string | null
  state: AppState
  draft: Draft
  onDraft: (d: Draft) => void
  onCreated: (id: string) => void
  onConversation: (c: Conversation) => void
  onProject: (p: Project) => void
  onSettings: () => void
  onPrivate: () => void
  onBackground: (content: string, modelId: string, projectId: string | null) => Promise<boolean>
  onError: (message: string) => void
  /** Na aba de falar: as respostas são ditas em voz alta e o ecrã fica mais simples. */
  aloud?: boolean
  onBusy?: (busy: boolean) => void
}

/** Resposta em curso, guardada por conversa para sobreviver à troca de ecrã. */
interface Live {
  text: string
  activity: string[]
  /** Formato da imagem que está a ser feita agora. */
  thinking: string
  thoughtMs: number
  started: number
  /** O último sinal do modelo: a pensar, a dar um passo ou a escrever. */
  phase: 'think' | 'step' | 'write'
  generating?: string | null
  generatingCount?: number
  route?: string
  permissions: { id: string; tool: string; detail: string }[]
  /** A pessoa já disse para não perguntar mais nesta resposta. */
  allowAll?: boolean
  abort: AbortController
}

const TOOL_LABELS: Record<string, string> = {
  Bash: 'Executar este comando',
  PowerShell: 'Executar este comando',
  Edit: 'Alterar este ficheiro',
  Write: 'Escrever este ficheiro',
  Read: 'Ler este ficheiro',
  Glob: 'Procurar ficheiros',
  Grep: 'Procurar dentro de ficheiros',
  WebFetch: 'Abrir esta página',
  WebSearch: 'Pesquisar na web',
  'horario.guardar': 'O horário está certo',
  'horario.pausa': 'Marcar estes dias sem aulas',
  'agenda.criar': 'Guardar isto na agenda',
  'agenda.mudar': 'Mudar isto na agenda',
  'agenda.apagar': 'Tirar isto da agenda',
}

/** O horário lido, um dia por coluna, para se comparar com o original. */
const Timetable = ({ text }: { text: string }) => (
  <div className="timetable">
    {text.split('\n\n').map((day) => {
      const [name, ...rows] = day.split('\n')
      return (
        <div key={name}>
          <b>{name}</b>
          {rows.map((row, i) => (
            <p key={i}>
              <time>{row.slice(0, 11)}</time> {row.slice(12)}
            </p>
          ))}
        </div>
      )
    })}
  </div>
)

const running = new Map<string, Live>()
let notify = () => {}
/** O que se escreveu com uma resposta a meio: segue sozinho quando ela acabar. */
const queued = new Map<string, Unsent[]>()
/** A conversa à vista. Fora do componente: a resposta pode acabar já noutra montagem do ecrã. */
const screen: { id: string | null; set: React.Dispatch<React.SetStateAction<Message[]>> } = { id: null, set: () => {} }

const ADJUST = [
  { value: 'Dá-me a mesma resposta, mais curta.', label: 'Mais curta' },
  { value: 'Explica o mesmo com palavras mais simples.', label: 'Mais simples' },
  { value: 'Desenvolve melhor a resposta, com mais detalhe.', label: 'Mais detalhe' },
  { value: 'Dá-me exemplos concretos disso.', label: 'Com exemplos' },
  { value: 'Põe isso numa tabela.', label: 'Numa tabela' },
]

const hideMemoryTags = (text: string) => text.replace(/<memoria>[\s\S]*?(<\/memoria>|$)|<(m(e(m(o(r(ia?)?)?)?)?)?)?$/gi, '')

export function Chat(props: Props) {
  const { conversationId, state, draft } = props
  const [messages, setMessages] = useState<Message[]>([])
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [, setTick] = useState(0)
  const [notice, setNotice] = useState('')
  const [speaking, setSpeaking] = useState('')
  const [copied, setCopied] = useState('')
  const [comparing, setComparing] = useState<Message | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [next, setNext] = useState<string[]>([])
  const end = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const top = useRef(0)
  // Longe do fim: mostra o botão para lá voltar.
  const [away, setAway] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const [finding, setFinding] = useState(false)
  screen.id = conversationId
  screen.set = setMessages

  const conversation = state.conversations.find((c) => c.id === conversationId)
  const settings = conversation ?? draft
  const enabled = state.settings.models.filter(
    (m) => m.enabled && !MEDIA_MODEL.test(m.model) && state.settings.providers.find((p) => p.id === m.providerId)?.enabled,
  )
  const known = settings.modelId === AUTO || enabled.some((m) => m.id === settings.modelId)
  const modelId = known ? settings.modelId : conversation ? '' : AUTO
  const project = state.projects.find((p) => p.id === settings.projectId)
  const live = conversationId ? running.get(conversationId) : undefined

  // A resposta pode acabar já noutro ecrã: aí não é para dizer.
  const aloud = useRef(false)
  useEffect(() => {
    aloud.current = Boolean(props.aloud)
    return () => void (aloud.current = false)
  }, [props.aloud])
  const answering = Boolean(live)
  useEffect(() => props.onBusy?.(answering), [answering])

  notify = () => setTick((t) => t + 1)

  const preview = usePreview(project, messages, Boolean(live))

  const load = (id: string) =>
    api<Message[]>(`conversations/${id}`).then(
      (list) => screen.id === id && screen.set(list),
      (e) => props.onError(e.message),
    )

  useEffect(() => {
    setMessages([])
    setEditing(null)
    setNotice('')
    setSpeaking('')
    setComparing(null)
    setShowPreview(false)
    setFinding(false)
    stopSpeaking()
    follow.current = true
    top.current = 0
    setAway(false)
    if (conversationId) void load(conversationId)
  }, [conversationId])

  useEffect(() => {
    if (follow.current) end.current?.scrollIntoView({ block: 'end' })
  })

  // As conversas apagadas levam os rascunhos com elas.
  useEffect(() => {
    const ids = new Set(state.conversations.map((c) => c.id))
    if (ids.size) forgetDrafts((id) => id === 'novo' || ids.has(id))
  }, [state.conversations.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f' || !messages.length) return
      e.preventDefault()
      setFinding(true)
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.find input')?.select())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [messages.length > 0])

  const setQueue = (id: string, items: Unsent[]) => {
    if (items.length) queued.set(id, items)
    else queued.delete(id)
    notify()
  }

  const change = async (patch: Partial<Draft>) => {
    if (patch.modelId) localStorage.setItem('model', patch.modelId)
    if (patch.effort) localStorage.setItem('effort', patch.effort)
    if (patch.mode) localStorage.setItem('mode', patch.mode === 'full' ? 'auto' : patch.mode)
    if (!conversation) return props.onDraft({ ...draft, ...patch })
    try {
      props.onConversation(await api<Conversation>(`conversations/${conversation.id}`, 'PATCH', patch))
    } catch (e) {
      props.onError((e as Error).message)
    }
  }

  const send = async (content: string, attachments: Attachment[], replaceFrom?: string, once?: string, voice?: boolean, onText?: (text: string) => void, into?: string): Promise<string | null> => {
    let answer: string | null = null
    let clean = false
    // Por voz quem fala é o modo de voz.
    const say = !voice && aloud.current
    let speaker: Speaker | undefined
    const speech = () => (say && aloud.current ? (speaker ??= createSpeaker(() => {}, undefined, MAX_SPOKEN)) : undefined)
    if (!modelId || !enabled.length) {
      props.onError('Ativa pelo menos um modelo nas definições.')
      return answer
    }
    props.onError('')
    let id = into ?? conversationId
    // Fora do try: o finally daria por acabada a resposta que ainda está a correr.
    if (id && running.has(id)) {
      if (!voice && !replaceFrom) setQueue(id, [...(queued.get(id) ?? []), { text: content, files: attachments }])
      return answer
    }
    if (!id || id === screen.id) follow.current = true
    try {
      if (!id) {
        const created = await api<Conversation>('conversations', 'POST', { ...draft, modelId })
        id = created.id
        screen.id = id
        props.onConversation(created)
        props.onCreated(id)
      }
      setNext([])
      const entry: Live = { text: '', thinking: '', thoughtMs: 0, started: Date.now(), phase: 'think', activity: [], permissions: [], abort: new AbortController() }
      running.set(id, entry)
      if (replaceFrom) setMessages((list) => list.slice(0, list.findIndex((m) => m.id === replaceFrom)))
      notify()
      await stream(`conversations/${id}/send`, { content, attachments, replaceFrom, modelId: once, voice: voice || (say && !once) }, entry.abort.signal, (event) => {
        if (event.type === 'delta') {
          entry.text += event.text
          entry.thoughtMs ||= Date.now() - entry.started
          entry.phase = 'write'
          onText?.(entry.text)
          speech()?.add(entry.text)
        }
        if (event.type === 'thinking') {
          entry.thinking += event.text
          entry.phase = 'think'
        }
        if (event.type === 'activity') {
          entry.activity.push(event.text)
          entry.phase = 'step'
        }
        if (event.type === 'permission') {
          if (entry.allowAll) void api(`permissions/${event.id}`, 'POST', { allow: true })
          else {
            entry.permissions.push(event)
            if (window.olivia && !document.hasFocus()) {
              new Notification('OLIVIA', { body: 'Preciso da tua autorização para continuar.' })
              void window.olivia.show()
            }
          }
        }
        if (event.type === 'route') entry.route = event.label
        if (event.type === 'generating') (entry.generating = event.shape), (entry.generatingCount = event.count ?? 1)
        if (event.type === 'project') props.onProject(event.project)
        if (event.type === 'user') {
          if (screen.id === id) screen.set((list) => [...list.filter((m) => m.id !== event.message.id), event.message])
        }
        if (event.type === 'done') {
          running.delete(id!)
          answer = event.message.content || null
          clean = Boolean(answer) && !event.message.error
          if (answer) speech()?.end(answer)
          else speaker?.end('')
          // Avisa quando a resposta chega e a app não está à frente.
          if (window.olivia && !document.hasFocus()) {
            new Notification('OLIVIA', { body: event.message.content.slice(0, 140) || event.message.error, silent: true })
          }
          props.onConversation(event.conversation)
          if (screen.id === id) screen.set((list) => [...list.filter((m) => m.id !== event.message.id), event.message])
        }
        notify()
      })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') props.onError((e as Error).message)
    } finally {
      if (id) {
        const aborted = running.get(id)?.abort.signal.aborted
        if (aborted && speaker) stopSpeaking()
        else if (!answer) speaker?.end('')
        running.delete(id)
        notify()
        // O servidor guarda a resposta parcial depois de a ligação fechar.
        if (aborted) setTimeout(() => screen.id === id && load(id!), 600)
      }
    }
    // O que ficou à espera segue agora; se a resposta falhou ou foi parada, decide a pessoa.
    const waiting = id ? queued.get(id) : undefined
    if (id && clean && waiting?.length) {
      setQueue(id, waiting.slice(1))
      void send(waiting[0].text, waiting[0].files, undefined, undefined, undefined, undefined, id)
      return answer
    }
    // Perguntas seguintes, se estiverem ligadas e a resposta tiver chegado.
    if (id && answer && !voice && state.settings.suggestions && screen.id === id) {
      const asked = id
      api<{ questions: string[] }>(`conversations/${asked}/followups`, 'POST')
        .then((r) => screen.id === asked && !running.has(asked) && setNext(r.questions))
        .catch(() => {})
    }
    return answer
  }

  useEffect(() => {
    const spoken = props.spoken
    if (!spoken || spoken.taken) return
    spoken.taken = true
    void send(spoken.text, [], undefined, undefined, true, spoken.onText).then(spoken.reply)
  }, [props.spoken])

  useEffect(() => {
    const { request } = props
    if (!request || request.taken) return
    request.taken = true
    // Primeiro o que já lá estava, para a pergunta nova não ser apagada pela lista antiga.
    void (conversationId ? load(conversationId) : Promise.resolve()).then(() => send(request.text, request.files))
  }, [props.request])

  const decide = (entry: Live, id: string, allow: boolean, all = false) => {
    if (all) entry.allowAll = true
    entry.permissions = entry.permissions.filter((p) => p.id !== id)
    notify()
    api(`permissions/${id}`, 'POST', { allow }).catch((e) => props.onError(e.message))
  }

  const regenerate = (once?: string) => {
    const last = [...messages].reverse().find((m) => m.role === 'user')
    if (last) void send(last.content, last.attachments, last.id, once)
  }

  const retryOptions = [
    { value: AUTO, label: 'Auto' },
    ...enabled.map((m) => ({ value: m.id, label: m.label })),
  ]

  const toggleSpeech = (m: Message) => {
    if (speaking === m.id) {
      stopSpeaking()
      return setSpeaking('')
    }
    setSpeaking(m.id)
    speak(m.content, () => setSpeaking((id) => (id === m.id ? '' : id)))
  }

  const exportToVault = async () => {
    try {
      const { path } = await api<{ path: string }>(`conversations/${conversationId}/export`, 'POST')
      setNotice(`Guardada em ${path}`)
      setTimeout(() => setNotice(''), 4000)
    } catch (e) {
      props.onError((e as Error).message)
    }
  }

  const hour = new Date().getHours()
  const greeting = hour < 6 || hour >= 20 ? 'Boa noite' : hour < 13 ? 'Bom dia' : 'Boa tarde'
  const empty = !messages.length && !live
  const isPrivate = Boolean(settings.private)
  const waiting = (conversationId && queued.get(conversationId)) || []
  const lastAsked = messages.findLast((m) => m.role === 'user')
  const copy = (m: Message) => {
    void navigator.clipboard.writeText(m.content)
    setCopied(m.id)
    setTimeout(() => setCopied(''), 1500)
  }
  // Os blocos de ação e de memória são para a app, não para ler.
  const written = live ? hideMemoryTags(live.text).replace(/```acao[\s\S]*?(```|$)/g, '').trim() : ''
  // Estimativa (≈ 4 letras por token): os modelos por subscrição não dizem quanto gastaram.
  const tokens = Math.round(messages.reduce((n, m) => n + m.content.length + m.attachments.reduce((a, x) => a + x.text.length, 0), 0) / 4)

  return (
    <div className="chat-split">
    <div className={empty && !props.aloud ? 'chat is-empty' : 'chat'}>
      {empty && !props.aloud && <Rosette />}
      <header className="bar">
        <strong>{conversation?.title ?? 'Nova conversa'}</strong>
        {project && <span className="chip">{project.name}</span>}
        <span className="spacer" />
        {tokens > 0 && (
          <small className="tally" title="Estimativa do tamanho desta conversa (cerca de 4 letras por token)">
            ≈ {tokens >= 1000 ? `${(tokens / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} mil` : tokens} tokens
          </small>
        )}
        {messages.length > 0 && (
          <button className={finding ? 'ghost on' : 'ghost'} onClick={() => setFinding(!finding)} title="Procurar nesta conversa (Ctrl+F)" aria-label="Procurar nesta conversa" aria-pressed={finding}>
            <Icon name="search" />
          </button>
        )}
        {notice && <small className="notice">{notice}</small>}
        {!props.aloud && <button
          className={isPrivate ? 'ghost on incognito' : 'ghost incognito'}
          onClick={isPrivate ? undefined : props.onPrivate}
          aria-pressed={isPrivate}
          aria-label="Conversa privada"
          title={isPrivate ? 'Conversa privada: sem memória, apaga-se ao sair' : 'Nova conversa privada: não usa a memória e apaga-se ao sair'}
        >
          <Icon name="incognito" />
        </button>}
        {project?.workdir && (
          <button className="ghost folder" onClick={() => api(`projects/${project.id}/open`, 'POST').catch((e) => props.onError(e.message))} title={project.workdir}>
            <Icon name="folder" /> Abrir pasta
          </button>
        )}
        {preview && !showPreview && (
          <button className="ghost" onClick={() => setShowPreview(true)} title="Ver o site ao lado da conversa">
            <Icon name="columns" /> Ver ao lado
          </button>
        )}
        {conversation && messages.length > 0 && state.settings.vaultPath && (
          <button className="ghost" onClick={exportToVault} title="Guardar conversa no Obsidian" aria-label="Guardar no Obsidian">
            <Icon name="save" />
          </button>
        )}
      </header>

      {finding && <Find root={list} version={messages.length} onMove={() => (follow.current = false)} onClose={() => setFinding(false)} />}
      <Quote root={list} />
      <div
        ref={list}
        className="messages"
        onScroll={(e) => {
          const el = e.currentTarget
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          // Só deixa de seguir quem sobe: a descida suave também passa por posições longe do fim.
          if (near) follow.current = true
          else if (el.scrollTop < top.current) follow.current = false
          top.current = el.scrollTop
          setAway(!near && !follow.current)
        }}
      >
        {empty && (
          <div className="empty">
            {props.aloud ? <p>O que disseres e o que eu responder fica escrito aqui.</p> : <h1>{isPrivate ? 'Conversa privada' : (<><span>{greeting}.</span> Em que posso ajudar?</>)}</h1>}
            {isPrivate && <p className="private-note">Não usa nem grava memória, e apaga-se quando saíres daqui.</p>}
            {!enabled.length && (
              <button className="primary" onClick={props.onSettings}>
                Ativar um modelo
              </button>
            )}
          </div>
        )}

        {messages.map((m, i) => (
          <Fragment key={m.id}>
          {(i === 0 || dayLabel(m.createdAt) !== dayLabel(messages[i - 1].createdAt)) && (
            <div className="day">
              <span>{dayLabel(m.createdAt)}</span>
            </div>
          )}
          <article className={m.role}>
            {m.role === 'user' ? (
              editing?.id === m.id ? (
                <div className="editor">
                  <textarea autoFocus value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditing(null)
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && editing.text.trim()) {
                        setEditing(null)
                        void send(editing.text, m.attachments, m.id)
                      }
                    }}
                  />
                  <div>
                    <button onClick={() => setEditing(null)}>Cancelar</button>
                    <button
                      className="primary"
                      onClick={() => {
                        setEditing(null)
                        void send(editing.text, m.attachments, m.id)
                      }}
                    >
                      Enviar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="bubble">
                    {m.attachments.map((a, j) =>
                      a.image ? (
                        <img key={j} className="shot" src={a.image} alt={a.name} />
                      ) : (
                        <span key={j} className="chip">
                          <Icon name="clip" /> {a.name}
                        </span>
                      ),
                    )}
                    <p>{m.content}</p>
                  </div>
                  <div className="meta">
                    <time dateTime={new Date(m.createdAt).toISOString()}>{clock(m.createdAt)}</time>
                    <button className="link" title={copied === m.id ? 'Copiado' : 'Copiar'} aria-label="Copiar" onClick={() => copy(m)}>
                      <Icon name={copied === m.id ? 'check' : 'copy'} />
                    </button>
                    {!live && (
                      <button className="link" title="Editar e enviar outra vez" aria-label="Editar" onClick={() => setEditing({ id: m.id, text: m.content })}>
                        <Icon name="edit" />
                      </button>
                    )}
                  </div>
                </>
              )
            ) : (
              <>
                <Who label={m.modelLabel} effort={m.effort} />
                <Trace thinking={m.thinking} thoughtMs={m.thoughtMs} steps={m.activity} />
                <Answer.Provider value={i === messages.length - 1 && !live ? (text) => void send(text, []) : null}>
                  <Study.Provider value={{ ask: live ? null : (text) => void send(text, []), keep: !isPrivate, live: false }}>
                    <Markdown text={m.content} />
                  </Study.Provider>
                </Answer.Provider>
                {m.error && (
                  <>
                    <p className="error">{m.error}</p>
                    <Why error={m.error} />
                  </>
                )}
                {m.saved.map((fact) => (
                  <p key={fact} className="saved">
                    <Icon name="brain" /> Guardado na memória: {fact}
                  </p>
                ))}
                <div className="meta">
                  <button
                    className="link"
                    title={copied === m.id ? 'Copiado' : 'Copiar'}
                    aria-label="Copiar"
                    onClick={() => copy(m)}
                  >
                    <Icon name={copied === m.id ? 'check' : 'copy'} />
                  </button>
                  <button
                    className="link"
                    title={speaking === m.id ? 'Parar voz' : 'Ouvir'}
                    aria-label={speaking === m.id ? 'Parar voz' : 'Ouvir'}
                    onClick={() => toggleSpeech(m)}
                  >
                    <Icon name={speaking === m.id ? 'stop' : 'speaker'} />
                  </button>
                  {i === messages.length - 1 && !live && (
                    <>
                      <button className="link" title="Repetir" aria-label="Repetir" onClick={() => regenerate()}>
                        <Icon name="retry" />
                      </button>
                      <Dropdown
                        align="left"
                        title="Repetir com outro modelo"
                        placeholder="Outro modelo"
                        value=""
                        options={retryOptions}
                        onChange={regenerate}
                      />
                      {m.content && (
                        <Dropdown align="left" title="Pedir a resposta de outra forma" placeholder="Ajustar" value="" options={ADJUST} onChange={(text) => void send(text, [])} />
                      )}
                    </>
                  )}
                  {!live && m.content && enabled.length > 1 && (
                    <button className="link" title="Segunda opinião" aria-label="Segunda opinião" onClick={() => setComparing(m)}>
                      <Icon name="columns" />
                    </button>
                  )}
                  <time dateTime={new Date(m.createdAt).toISOString()}>{clock(m.createdAt)}</time>
                </div>
              </>
            )}
          </article>
          </Fragment>
        ))}

        {live && (
          <article className="assistant live">
            <Who label={live.route ?? ''} effort={null} />
            {written && (
              <>
                <Trace thinking={live.thinking} thoughtMs={live.thoughtMs} steps={live.activity} />
                <Study.Provider value={{ ask: null, keep: false, live: true }}>
                  <Markdown text={written} />
                </Study.Provider>
              </>
            )}
            {live.generating && <Generating shape={live.generating} count={live.generatingCount} />}
            {live.permissions.map((p) => (
              <div key={p.id} className="card permission" role="alertdialog" aria-label="Pedido de autorização">
                {p.tool === 'projeto.criar' ? (
                  <>
                    <strong>Criar o projeto «{p.detail.split('\n')[0]}»?</strong>
                    <small>A OLIVIA cria esta pasta e faz os ficheiros lá dentro. Só te volta a perguntar pelo que for arriscado.</small>
                    <pre>{p.detail.split('\n')[1]}</pre>
                    <div className="row">
                      <button className="primary" onClick={() => decide(live, p.id, true)}>
                        Criar projeto
                      </button>
                      <button onClick={() => decide(live, p.id, false)}>Agora não</button>
                    </div>
                  </>
                ) : (
                  <>
                    <strong>{TOOL_LABELS[p.tool] ?? `Usar ${p.tool}`}?</strong>
                    {p.tool === 'horario.guardar' ? <Timetable text={p.detail} /> : <pre>{p.detail}</pre>}
                    <div className="row">
                      <button className="primary" onClick={() => decide(live, p.id, true)}>
                        {p.tool === 'horario.guardar' ? 'Está certo, guardar' : 'Permitir'}
                      </button>
                      {p.tool !== 'horario.guardar' && <button onClick={() => decide(live, p.id, true, true)}>Permitir tudo nesta resposta</button>}
                      <button onClick={() => decide(live, p.id, false)}>Recusar</button>
                    </div>
                  </>
                )}
              </div>
            ))}
            {!live.generating && (
              <Working
                since={live.started}
                phase={live.phase === 'write' && !written ? 'think' : live.phase}
                last={live.activity.at(-1)}
                waiting={live.permissions.length > 0}
                thinking={written ? '' : live.thinking}
                steps={written ? [] : live.activity}
              />
            )}
          </article>
        )}
        {!live && next.length > 0 && (
          <div className="followups" aria-label="Perguntas sugeridas">
            {next.map((q) => (
              <button key={q} onClick={() => void send(q, [])}>
                {q}
              </button>
            ))}
          </div>
        )}
        <div ref={end} />
      </div>
      {away && !empty && (
        <div className="to-end">
          <button className={live ? 'busy' : undefined} onClick={() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })} title="Ir para o fim" aria-label="Ir para o fim">
            {live && 'A responder'} <Icon name="down" />
          </button>
        </div>
      )}

      {waiting.length > 0 && conversationId && (
        <ul className="queue" aria-label="Mensagens à espera">
          {waiting.map((w, i) => {
            const rest = waiting.filter((_, j) => j !== i)
            return (
              <li key={i}>
                <small>{live ? 'A seguir' : 'Por enviar'}</small>
                <span>{w.text.trim() || w.files.map((f) => f.name).join(', ')}</span>
                {!live && (
                  <button
                    className="ghost"
                    onClick={() => {
                      setQueue(conversationId, rest)
                      void send(w.text, w.files)
                    }}
                  >
                    Enviar
                  </button>
                )}
                <button className="ghost" title="Tirar" aria-label="Tirar esta mensagem" onClick={() => setQueue(conversationId, rest)}>
                  <Icon name="x" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Composer
        simple={props.aloud}
        key={conversationId ?? 'novo'}
        state={state}
        settings={settings}
        models={enabled}
        modelId={modelId}
        busy={Boolean(live)}
        onChange={change}
        draftId={conversationId ?? 'novo'}
        onSend={send}
        onEditLast={lastAsked && !live ? () => setEditing({ id: lastAsked.id, text: lastAsked.content }) : undefined}
        onStop={() => live?.abort.abort()}
        onBackground={(content) => props.onBackground(content, modelId, settings.projectId)}
        onError={props.onError}
      />
      {empty && !props.aloud && enabled.length > 0 && (
        <div className="suggestions">
          {IDEAS.map((idea) => (
            <button key={idea.title} onClick={() => window.dispatchEvent(new CustomEvent('olivia:prefill', { detail: idea.text }))}>
              <Icon name={idea.icon} /> {idea.title}
            </button>
          ))}
        </div>
      )}
      {comparing && conversationId && (
        <Opinion conversationId={conversationId} message={comparing} models={enabled} settings={state.settings} onClose={() => setComparing(null)} />
      )}
    </div>
    {preview && showPreview && (
      <Preview source={preview} version={`${messages.length}-${live?.activity.length ?? 0}`} onClose={() => setShowPreview(false)} />
    )}
    </div>
  )
}

/** Explica o erro em português simples, com outro modelo, e diz o que fazer a seguir. */
function Why({ error }: { error: string }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const ask = async () => {
    setBusy(true)
    try {
      let out = ''
      await stream(
        'transform',
        {
          text: error,
          instruction:
            'Explica em português simples, em duas ou três frases, porque falhou este erro de uma app de IA e o que a pessoa pode fazer a seguir (esperar que o limite reponha, mudar de modelo, ver a ligação ou a chave). Devolve só a explicação.',
        },
        new AbortController().signal,
        (event) => {
          if (event.type === 'delta') out += event.text
          if (event.type === 'error') throw new Error(event.message)
        },
      )
      setText(out.trim())
    } catch (e) {
      setText(`Não consegui perceber agora: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  if (text) return <div className="why"><Markdown text={text} /></div>
  return (
    <button className="link why" onClick={ask} disabled={busy}>
      {busy ? 'A ver…' : 'Porque falhou?'}
    </button>
  )
}

const IDEAS = [
  { icon: 'folder', title: 'Criar um projeto', text: 'Faz-me um projeto: ' },
  { icon: 'image', title: 'Gerar uma imagem', text: 'Gera uma imagem: ' },
  { icon: 'shapes', title: 'Criar um logótipo', text: 'Cria um logótipo em SVG para ' },
  { icon: 'text', title: 'Resumir um texto', text: 'Resume este texto: ' },
  { icon: 'mail', title: 'Escrever um email', text: 'Ajuda-me a escrever um email sobre ' },
  { icon: 'bulb', title: 'Explicar um conceito', text: 'Explica-me ' },
] as const

/** Quem respondeu: «OLIVIA · Claude Sonnet · baixo», com um microfone se foi por voz. */
function Who({ label, effort }: { label: string; effort: Message['effort'] }) {
  const [, how = '', name = label] = /^(Voz|Auto) · (.*)$/.exec(label) ?? []
  const model = name.replace(/[\w-]+\//, '')
  const meta = [model, effort && EFFORT_LABELS[effort].toLowerCase()].filter(Boolean).join(' · ')
  return (
    <div className="who">
      <img src="/logo-small.png" alt="" />
      <b>Olivia</b>
      {meta && (
        <span className="who-meta" title={how === 'Auto' ? 'Escolhido pelo modo Auto' : how === 'Voz' ? 'Pedido por voz' : undefined}>
          {how === 'Voz' && <Icon name="mic" />}
          {meta}
        </span>
      )}
    </div>
  )
}
