import { Generating } from './Generating.tsx'
import { useEffect, useRef, useState } from 'react'
import { AUTO, EFFORT_LABELS, type AppState, type Attachment, type Conversation, type Message, type Project } from '../../shared/types.ts'
import { MEDIA_MODEL } from '../../shared/models.ts'
import { api, stream } from '../api.ts'
import type { Draft } from '../App.tsx'
import { speak, stopSpeaking } from '../speech.ts'
import { Composer } from './Composer.tsx'
import { Dropdown } from './Dropdown.tsx'
import { Icon } from './Icon.tsx'
import { Markdown } from './Markdown.tsx'
import { Opinion } from './Opinion.tsx'
import { Rosette } from './Rosette.tsx'
import { Preview, usePreview } from './Preview.tsx'
import { Answer } from './Questions.tsx'

/** Pedido feito por voz: o Chat envia-o e devolve a resposta (null se falhar). */
export interface Spoken {
  text: string
  reply: (answer: string | null) => void
  /** A resposta à medida que é escrita, para começar logo a falar. */
  onText: (text: string) => void
  taken?: boolean
}

interface Props {
  spoken: Spoken | null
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
}

/** Resposta em curso, guardada por conversa para sobreviver à troca de ecrã. */
interface Live {
  text: string
  activity: string[]
  /** Formato da imagem que está a ser feita agora. */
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
}

const running = new Map<string, Live>()
let notify = () => {}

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
  // Longe do fim: mostra o botão para lá voltar.
  const [away, setAway] = useState(false)
  const current = useRef(conversationId)
  current.current = conversationId

  const conversation = state.conversations.find((c) => c.id === conversationId)
  const settings = conversation ?? draft
  const enabled = state.settings.models.filter(
    (m) => m.enabled && !MEDIA_MODEL.test(m.model) && state.settings.providers.find((p) => p.id === m.providerId)?.enabled,
  )
  const known = settings.modelId === AUTO || enabled.some((m) => m.id === settings.modelId)
  const modelId = known ? settings.modelId : conversation ? '' : AUTO
  const project = state.projects.find((p) => p.id === settings.projectId)
  const live = conversationId ? running.get(conversationId) : undefined

  notify = () => setTick((t) => t + 1)

  const preview = usePreview(project, messages, Boolean(live))

  const load = (id: string) =>
    api<Message[]>(`conversations/${id}`).then(
      (list) => current.current === id && setMessages(list),
      (e) => props.onError(e.message),
    )

  useEffect(() => {
    setMessages([])
    setEditing(null)
    setNotice('')
    setSpeaking('')
    setComparing(null)
    setShowPreview(false)
    stopSpeaking()
    follow.current = true
    setAway(false)
    if (conversationId) void load(conversationId)
  }, [conversationId])

  useEffect(() => {
    if (follow.current) end.current?.scrollIntoView({ block: 'end' })
  })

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

  const send = async (content: string, attachments: Attachment[], replaceFrom?: string, once?: string, voice?: boolean, onText?: (text: string) => void) => {
    let answer: string | null = null
    if (!modelId || !enabled.length) {
      props.onError('Ativa pelo menos um modelo nas definições.')
      return answer
    }
    props.onError('')
    follow.current = true
    let id = conversationId
    try {
      if (!id) {
        const created = await api<Conversation>('conversations', 'POST', { ...draft, modelId })
        id = created.id
        current.current = id
        props.onConversation(created)
        props.onCreated(id)
      }
      if (running.has(id)) return answer
      setNext([])
      const entry: Live = { text: '', activity: [], permissions: [], abort: new AbortController() }
      running.set(id, entry)
      if (replaceFrom) setMessages((list) => list.slice(0, list.findIndex((m) => m.id === replaceFrom)))
      notify()
      await stream(`conversations/${id}/send`, { content, attachments, replaceFrom, modelId: once, voice }, entry.abort.signal, (event) => {
        if (event.type === 'delta') {
          entry.text += event.text
          onText?.(entry.text)
        }
        if (event.type === 'activity') entry.activity.push(event.text)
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
          if (current.current === id) setMessages((list) => [...list.filter((m) => m.id !== event.message.id), event.message])
        }
        if (event.type === 'done') {
          running.delete(id!)
          answer = event.message.content || null
          // Avisa quando a resposta chega e a app não está à frente.
          if (window.olivia && !document.hasFocus()) {
            new Notification('OLIVIA', { body: event.message.content.slice(0, 140) || event.message.error, silent: true })
          }
          props.onConversation(event.conversation)
          if (current.current === id) setMessages((list) => [...list.filter((m) => m.id !== event.message.id), event.message])
        }
        notify()
      })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') props.onError((e as Error).message)
    } finally {
      if (id) {
        const aborted = running.get(id)?.abort.signal.aborted
        running.delete(id)
        notify()
        // O servidor guarda a resposta parcial depois de a ligação fechar.
        if (aborted) setTimeout(() => current.current === id && load(id!), 600)
      }
    }
    // Perguntas seguintes, se estiverem ligadas e a resposta tiver chegado.
    if (id && answer && !voice && state.settings.suggestions && current.current === id) {
      const asked = id
      api<{ questions: string[] }>(`conversations/${asked}/followups`, 'POST')
        .then((r) => current.current === asked && !running.has(asked) && setNext(r.questions))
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
  // Estimativa (≈ 4 letras por token): os modelos por subscrição não dizem quanto gastaram.
  const tokens = Math.round(messages.reduce((n, m) => n + m.content.length + m.attachments.reduce((a, x) => a + x.text.length, 0), 0) / 4)

  return (
    <div className="chat-split">
    <div className={empty ? 'chat is-empty' : 'chat'}>
      {empty && <Rosette />}
      <header className="bar">
        <strong>{conversation?.title ?? 'Nova conversa'}</strong>
        {project && <span className="chip">{project.name}</span>}
        <span className="spacer" />
        {tokens > 0 && (
          <small className="tally" title="Estimativa do tamanho desta conversa (cerca de 4 letras por token)">
            ≈ {tokens >= 1000 ? `${(tokens / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} mil` : tokens} tokens
          </small>
        )}
        {notice && <small className="notice">{notice}</small>}
        <button
          className={isPrivate ? 'ghost on incognito' : 'ghost incognito'}
          onClick={isPrivate ? undefined : props.onPrivate}
          aria-pressed={isPrivate}
          aria-label="Conversa privada"
          title={isPrivate ? 'Conversa privada: sem memória, apaga-se ao sair' : 'Nova conversa privada: não usa a memória e apaga-se ao sair'}
        >
          <Icon name="incognito" />
        </button>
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

      <div
        className="messages"
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          setAway(!follow.current)
        }}
      >
        {empty && (
          <div className="empty">
            <h1>{isPrivate ? 'Conversa privada' : (<><span>{greeting}.</span> Em que posso ajudar?</>)}</h1>
            {isPrivate && <p className="private-note">Não usa nem grava memória, e apaga-se quando saíres daqui.</p>}
            {!enabled.length && (
              <button className="primary" onClick={props.onSettings}>
                Ativar um modelo
              </button>
            )}
          </div>
        )}

        {messages.map((m, i) => (
          <article key={m.id} className={m.role}>
            {m.role === 'user' ? (
              editing?.id === m.id ? (
                <div className="editor">
                  <textarea autoFocus value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} />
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
                  {!live && (
                    <button className="edit" onClick={() => setEditing({ id: m.id, text: m.content })}>
                      Editar
                    </button>
                  )}
                </>
              )
            ) : (
              <>
                <Who label={m.modelLabel} effort={m.effort} />
                <Answer.Provider value={i === messages.length - 1 && !live ? (text) => void send(text, []) : null}>
                  <Markdown text={m.content} />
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
                    onClick={() => {
                      void navigator.clipboard.writeText(m.content)
                      setCopied(m.id)
                      setTimeout(() => setCopied(''), 1500)
                    }}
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
                    </>
                  )}
                  {!live && m.content && enabled.length > 1 && (
                    <button className="link" title="Segunda opinião" aria-label="Segunda opinião" onClick={() => setComparing(m)}>
                      <Icon name="columns" />
                    </button>
                  )}
                </div>
              </>
            )}
          </article>
        ))}

        {live && (
          <article className="assistant">
            <Who label={live.route ?? ''} effort={null} />
            <Steps list={live.activity} />
            <Markdown text={hideMemoryTags(live.text).replace(/```acao[\s\S]*?(```|$)/g, '')} />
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
                    <pre>{p.detail}</pre>
                    <div className="row">
                      <button className="primary" onClick={() => decide(live, p.id, true)}>
                        Permitir
                      </button>
                      <button onClick={() => decide(live, p.id, true, true)}>Permitir tudo nesta resposta</button>
                      <button onClick={() => decide(live, p.id, false)}>Recusar</button>
                    </div>
                  </>
                )}
              </div>
            ))}
            {!live.generating && (
              <span className="typing" role="status" aria-label="A responder">
                <i />
                <i />
                <i />
              </span>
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
          <button onClick={() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })} title="Ir para o fim" aria-label="Ir para o fim">
            <Icon name="down" />
          </button>
        </div>
      )}

      <Composer
        key={conversationId ?? 'novo'}
        state={state}
        settings={settings}
        models={enabled}
        modelId={modelId}
        busy={Boolean(live)}
        onChange={change}
        onSend={send}
        onStop={() => live?.abort.abort()}
        onBackground={(content) => props.onBackground(content, modelId, settings.projectId)}
        onError={props.onError}
      />
      {empty && enabled.length > 0 && (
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

const STEP_LABELS: [RegExp, string][] = [
  [/^Write (.*)/, 'A criar'],
  [/^Edit (.*)/, 'A alterar'],
  [/^Alterou (.*)/, 'Alterou'],
  [/^Read (.*)/, 'A ler'],
  [/^(?:Bash|PowerShell|Comando) (.*)/, 'A executar'],
  [/^(?:Glob|Grep) (.*)/, 'A procurar'],
  [/^(?:WebSearch|Pesquisa) (.*)/, 'A pesquisar'],
  [/^WebFetch (.*)/, 'A abrir'],
]

/** As leituras não trazem texto: diz-se o que ela foi ver. */
const READ_LABELS: Record<string, string> = {
  'ecra.ver': 'Vi o ecrã',
  'ecra.janela': 'Vi a janela',
  'meteorologia.ver': 'Vi o tempo',
  'janela.tempo': 'Vi o tempo',
  'janela.agenda': 'Vi a agenda',
  'janela.resumo': 'Preparei o resumo do dia',
  'calendario.ver': 'Vi a agenda',
  'email.listar': 'Vi os e-mails',
  'email.ler': 'Li o e-mail',
  'lembrete.listar': 'Vi os lembretes',
  'rotina.listar': 'Vi as rotinas',
  'vigia.listar': 'Vi o que estou a vigiar',
  'vault.procurar': 'Procurei nas tuas notas',
  'documentos.procurar': 'Procurei nos documentos',
  'drive.procurar': 'Procurei no Drive',
  'drive.ler': 'Li um ficheiro do Drive',
  'wikipedia.procurar': 'Procurei na Wikipédia',
  'copiado.ver': 'Li o que copiaste',
  'skill.usar': 'Abri uma skill',
  'pc.processos': 'Vi o que está a correr',
  'pc.transferencias': 'Vi as Transferências',
  'github.notificacoes': 'Vi o GitHub',
  'notion.procurar': 'Procurei no Notion',
}

/** "Write C:\...\index.html" diz pouco: mostra-se "A criar index.html". */
function step(raw: string) {
  // Ações da OLIVIA: «✓ pc.abrir: Abri o Chrome.» → «Abri o Chrome»
  const action = /^([✓✗]) ([a-z]+\.[a-z]+)(?:: ([\s\S]*))?$/.exec(raw)
  if (action) {
    const [, mark, name, text = ''] = action
    const said = text.trim().replace(/\.$/, '')
    if (mark === '✗') return `Não consegui: ${said || name}`
    return said || READ_LABELS[name] || name
  }
  for (const [pattern, label] of STEP_LABELS) {
    const found = pattern.exec(raw)?.[1]
    if (found === undefined) continue
    const short = /^(A criar|A alterar|Alterou|A ler)$/.test(label) ? found.split(/[\\/]/).pop() : found.slice(0, 90)
    return `${label} ${short}`
  }
  return raw
}

/** Enquanto trabalha, os últimos passos ficam à vista. */
function Steps({ list }: { list: string[] }) {
  if (!list.length) return null
  const shown = list.slice(-6)
  return (
    <ul className="steps" aria-live="polite">
      {list.length > shown.length && <li className="more">mais {list.length - shown.length} passos antes</li>}
      {shown.map((a, i) => (
        <li key={list.length - shown.length + i} className={`${i === shown.length - 1 ? 'now' : 'done'} ${a.startsWith('✗') ? 'failed' : ''}`}>
          {step(a)}
        </li>
      ))}
    </ul>
  )
}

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
