import { useEffect, useRef, useState } from 'react'
import { AUTO, EFFORT_LABELS, worksOnFiles, type AppState, type Attachment, type Effort, type Mode, type Model } from '../../shared/types.ts'
import type { Draft } from '../App.tsx'
import { draftOf, keepDraft } from '../drafts.ts'
import { useDictation } from '../dictation.ts'
import { Transcript, Wave } from './Dictating.tsx'
import { Dropdown, type Option } from './Dropdown.tsx'
import { Icon } from './Icon.tsx'

const MAX_FILE = 200_000
const MAX_FOLDER_FILES = 60
const MAX_FOLDER_SIZE = 800_000
/** Numa pasta ficam de fora dependências, ficheiros ocultos e o que costuma ter segredos. */
const SKIPPED = /(^|\/)(\.[^/]*|node_modules|dist|build|release|__pycache__|[^/]*\.(pem|key|pfx|p12)|(secrets?|credentials)[^/]*)(\/|$)/i
const MAX_IMAGE_SIDE = 1600

/** Reduz a imagem antes de a enviar: poupa tokens e espaço. */
async function toImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

interface Props {
  state: AppState
  settings: Draft
  models: Model[]
  modelId: string
  busy: boolean
  onChange: (patch: Partial<Draft>) => void
  /** A que conversa pertence o que se está a escrever. */
  draftId: string
  /** Com uma resposta a meio, a mensagem fica à espera dela. */
  onSend: (content: string, attachments: Attachment[]) => void
  onEditLast?: () => void
  onStop: () => void
  onBackground: (content: string) => Promise<boolean>
  onError: (message: string) => void
}

const ACCESS: Option[] = [
  { value: 'chat', label: 'Só chat', hint: 'Sem acesso ao computador' },
  { value: 'ask', label: 'Perguntar antes', hint: 'Lê; pede autorização para agir (o ChatGPT só lê)' },
  { value: 'auto', label: 'Automático', hint: 'Age sozinho; pergunta pelo arriscado' },
  { value: 'full', label: 'Acesso total', hint: 'Faz tudo no PC sem perguntar' },
]

export function Composer({ state, settings, models, modelId, busy, draftId, onChange, onSend, onEditLast, onStop, onBackground, onError }: Props) {
  const [text, setText] = useState(() => draftOf(draftId).text)
  const [files, setFiles] = useState<Attachment[]>(() => draftOf(draftId).files)
  // O que ficou por enviar continua aqui quando se volta à conversa.
  useEffect(() => keepDraft(draftId, { text, files }, Boolean(settings.private)), [draftId, text, files, settings.private])
  const area = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState(0)
  const typed = /^\/(\S*)$/.exec(text)?.[1]
  const matches = typed === undefined ? [] : state.settings.commands.filter((c) => c.name && c.name.startsWith(typed.toLowerCase()))

  const useCommand = (index: number) => {
    setText(`${matches[index].prompt} `)
    setPicked(0)
    area.current?.focus()
  }

  const auto = modelId === AUTO
  const model = models.find((m) => m.id === modelId)
  const provider = state.settings.providers.find((p) => p.id === model?.providerId)
  const project = state.projects.find((p) => p.id === settings.projectId)
  const canUseFiles = auto || !provider || worksOnFiles(provider.kind)
  const memoryAllowed = auto || Boolean(provider?.allowMemory)
  const memoryOn = settings.useMemory && !settings.private && memoryAllowed
  const effort = model?.efforts.includes(settings.effort) ? settings.effort : model?.efforts.at(-1)

  const modelOptions: Option[] = [
    { value: AUTO, label: 'Auto', hint: 'Escolhe o modelo e a qualidade' },
    ...state.settings.providers.flatMap((p) =>
      models.filter((m) => m.providerId === p.id).map((m) => ({ value: m.id, label: m.label, group: p.name })),
    ),
  ]

  useEffect(() => {
    if (!busy) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onStop()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onStop])

  // As sugestões do ecrã inicial escrevem o começo do pedido aqui.
  useEffect(() => {
    const fill = (event: Event) => {
      setText((event as CustomEvent<string>).detail)
      area.current?.focus()
    }
    const cite = (event: Event) => {
      setText((now) => (now.trim() ? `${now.trimEnd()}\n\n` : '') + (event as CustomEvent<string>).detail)
      area.current?.focus()
    }
    window.addEventListener('olivia:prefill', fill)
    window.addEventListener('olivia:quote', cite)
    return () => {
      window.removeEventListener('olivia:prefill', fill)
      window.removeEventListener('olivia:quote', cite)
    }
  }, [])

  // O que já estava escrito quando o ditado começou; o que se diz entra a seguir.
  const before = useRef('')
  const [heard, setHeard] = useState({ text: '', settled: 0 })
  const voice = useDictation((said, settled) => {
    setHeard({ text: said, settled })
    const base = before.current
    setText(!said ? base : base.trim() ? `${base.trimEnd()} ${said}` : said)
    requestAnimationFrame(() => area.current?.scrollTo({ top: area.current.scrollHeight }))
  }, onError)
  const dictating = voice.state !== 'idle'
  const [english, setEnglish] = useState(() => localStorage.getItem('dictate-english') === 'on')
  useEffect(() => localStorage.setItem('dictate-english', english ? 'on' : 'off'), [english])
  const dictate = () => {
    before.current = text
    setHeard({ text: '', settled: 0 })
    area.current?.focus()
    void voice.start(english)
  }
  useEffect(() => {
    const el = area.current!
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`
  }, [text, voice.state])

  // Acabado o ditado, a caixa volta pronta para corrigir ou enviar.
  useEffect(() => {
    if (voice.state === 'idle') area.current?.focus()
  }, [voice.state])
  useEffect(() => {
    if (voice.state !== 'recording') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && voice.stop(true)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [voice])

  const submit = () => {
    if (dictating || (!text.trim() && !files.length)) return
    onSend(text, files)
    setText('')
    setFiles([])
  }

  const background = async () => {
    if (dictating) return
    if (await onBackground(text)) setText('')
  }

  const attach = async (list: Iterable<File>) => {
    for (const file of list) {
      if (/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) {
        try {
          const image = await toImage(file)
          setFiles((f) => [...f, { name: file.name || 'captura.jpg', text: '', image }])
        } catch {
          onError(`Não consegui abrir a imagem ${file.name}.`)
        }
        continue
      }
      const content = file.size > MAX_FILE ? null : await file.text()
      if (content === null) onError(`${file.name} é demasiado grande (máx. 200 KB).`)
      else if (content.includes('\0')) onError(`${file.name} não é um ficheiro de texto.`)
      else setFiles((f) => [...f, { name: file.name, text: content }])
    }
  }

  const attachFolder = async (list: FileList) => {
    const all = [...list]
    const found: Attachment[] = []
    let size = 0
    for (const file of all) {
      // O primeiro segmento é a própria pasta escolhida.
      const inside = file.webkitRelativePath.split('/').slice(1).join('/')
      if (SKIPPED.test(inside) || file.size > MAX_FILE) continue
      if (found.length >= MAX_FOLDER_FILES || size + file.size > MAX_FOLDER_SIZE) continue
      const content = await file.text()
      if (content.includes('\0')) continue
      size += file.size
      found.push({ name: file.webkitRelativePath, text: content })
    }
    setFiles((f) => [...f, ...found])
    const skipped = all.length - found.length
    if (skipped) onError(`Pasta anexada: ${found.length} ficheiros de texto. Ficaram de fora ${skipped} (binários, ocultos, dependências ou acima do limite).`)
  }

  // Largar um ficheiro serve em qualquer ponto da janela, não só em cima da caixa.
  const [dropping, setDropping] = useState(false)
  const drop = useRef(attach)
  drop.current = attach
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDropping(true)
    }
    const leave = (e: DragEvent) => !e.relatedTarget && setDropping(false)
    const end = (e: DragEvent) => {
      setDropping(false)
      if (!e.dataTransfer?.files.length) return
      e.preventDefault()
      void drop.current(e.dataTransfer.files)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', end)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', end)
    }
  }, [])

  return (
    <div className={dropping ? 'composer dropping' : 'composer'}>
      {dropping && (
        <div className="drop-here">
          <Icon name="clip" /> Larga aqui para anexar
        </div>
      )}
      {files.length > 0 && (
        <div>
          {files.map((f, i) => (
            <button key={i} className="chip" onClick={() => setFiles(files.filter((_, j) => j !== i))} title="Remover">
              {f.image ? <img src={f.image} alt="" /> : <Icon name="clip" />} {f.name} <Icon name="x" />
            </button>
          ))}
        </div>
      )}
      {matches.length > 0 && (
        <div className="menu commands" role="listbox" aria-label="Comandos">
          {matches.map((c, i) => (
            <button key={c.name} role="option" aria-selected={i === picked} onClick={() => useCommand(i)}>
              <span>
                /{c.name}
                <small>{c.prompt}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {dictating && <Transcript before={before.current} said={heard.text} settled={heard.settled} />}
      <textarea
        ref={area}
        hidden={dictating}
        autoFocus
        placeholder={busy ? 'Escreve já a mensagem seguinte…' : 'Escreve uma mensagem…'}
        value={text}
        readOnly={dictating}
        rows={1}
        onChange={(e) => {
          setText(e.target.value)
          setPicked(0)
        }}
        onPaste={(e) => {
          if (!e.clipboardData.files.length) return
          e.preventDefault()
          void attach(e.clipboardData.files)
        }}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              return setPicked((picked + step + matches.length) % matches.length)
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault()
              return useCommand(Math.min(picked, matches.length - 1))
            }
            if (e.key === 'Escape') return setText('')
          }
          if (e.key === 'ArrowUp' && !text && !files.length && onEditLast) {
            e.preventDefault()
            return onEditLast()
          }
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
      />
      {voice.state !== 'idle' && (
        <div className="voice" role="status">
          {voice.state === 'recording' && <Wave level={voice.level} />}
          <span>
            {voice.percent !== null
              ? `A descarregar o modelo de voz (só da primeira vez, cerca de 600 MB)… ${voice.percent}%`
              : voice.state === 'recording'
                ? 'Esc para cancelar'
                : english
                  ? 'A rever e a traduzir para inglês…'
                  : 'A rever o que disseste…'}
          </span>
        </div>
      )}
      <div className="toolbar">
        <Dropdown
          bare
          align="left"
          title="Anexar"
          placeholder={<Icon name="clip" />}
          value=""
          options={[
            { value: 'file', label: 'Carregar ficheiro', hint: 'Imagens ou texto' },
            { value: 'folder', label: 'Carregar pasta', hint: 'Os ficheiros de texto lá dentro' },
          ]}
          onChange={(kind) => (kind === 'file' ? fileInput : folderInput).current?.click()}
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void attach([...e.target.files])
            e.target.value = ''
          }}
        />
        <input
          ref={folderInput}
          type="file"
          hidden
          {...{ webkitdirectory: '' }}
          onChange={(e) => {
            const list = e.target.files
            if (list) void attachFolder(list).then(() => (e.target.value = ''))
          }}
        />

        {settings.mode === 'chat' && provider?.kind !== 'openai' && (
          <button className={settings.web ? 'ghost on' : 'ghost'} aria-pressed={settings.web} onClick={() => onChange({ web: !settings.web })}>
            <Icon name="globe" /> <span className="tool-name">Web</span>
          </button>
        )}

        <button
          className={memoryOn ? 'ghost on' : 'ghost'}
          aria-pressed={memoryOn}
          disabled={!memoryAllowed || !state.settings.vaultPath || Boolean(settings.private)}
          onClick={() => onChange({ useMemory: !settings.useMemory })}
          title={memoryAllowed ? 'Memória do Obsidian' : 'Memória bloqueada para este fornecedor (ver Definições)'}
        >
          <Icon name="brain" /> <span className="tool-name">Memória</span>
        </button>

        {canUseFiles && (
          <Dropdown
            align="left"
            title={`Acesso ao computador${project?.workdir ? ` (pasta ${project.workdir})` : ''}`}
            value={settings.mode}
            options={ACCESS}
            onChange={(mode) => onChange({ mode: mode as Mode })}
          />
        )}

        <span className="spacer" />

        <Dropdown
          title="Modelo"
          placeholder="Escolhe um modelo"
          value={modelId}
          options={modelOptions}
          onChange={(id) => onChange({ modelId: id })}
        />
        {model && effort && (
          <Dropdown
            title="Qualidade da resposta"
            value={effort}
            options={model.efforts.map((e) => ({ value: e, label: EFFORT_LABELS[e] }))}
            onChange={(e) => onChange({ effort: e as Effort })}
          />
        )}

        {text.trim() && !files.length && !text.startsWith('/') && (
          <button className="ghost" onClick={background} title="Fazer em segundo plano e avisar quando acabar" aria-label="Fazer em segundo plano">
            <Icon name="clock" />
          </button>
        )}

        <button
          className={english ? 'ghost on' : 'ghost'}
          aria-pressed={english}
          disabled={dictating}
          onClick={() => setEnglish(!english)}
          title={english ? 'O ditado sai em inglês (carrega para desligar)' : 'Ditar em português e receber em inglês'}
          aria-label="Traduzir o ditado para inglês"
        >
          EN
        </button>
        <button
          className={voice.state === 'recording' ? 'ghost mic recording' : 'ghost mic'}
          onClick={() => (voice.state === 'recording' ? voice.stop() : dictate())}
          disabled={voice.state === 'transcribing'}
          title={voice.state === 'recording' ? 'Parar' : 'Falar'}
          aria-label={voice.state === 'recording' ? 'Parar' : 'Falar'}
        >
          <Icon name={voice.state === 'recording' ? 'stop' : 'mic'} />
        </button>

        {busy && !text.trim() && !files.length ? (
          <button className="send" onClick={onStop} title="Parar (Esc)" aria-label="Parar">
            <Icon name="stop" />
          </button>
        ) : (
          <button
            className="send"
            onClick={submit}
            disabled={!modelId || (!text.trim() && !files.length)}
            title={busy ? 'Enviar quando esta resposta acabar (Enter)' : 'Enviar (Enter)'}
            aria-label={busy ? 'Enviar a seguir' : 'Enviar'}
          >
            <Icon name="up" />
          </button>
        )}
      </div>
    </div>
  )
}
