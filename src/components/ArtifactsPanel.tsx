import { useEffect, useState } from 'react'
import type { Artifact } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Icon } from './Icon.tsx'
import { Zoomable } from './Lightbox.tsx'

const FILTERS = [
  { id: '', label: 'Todos' },
  { id: 'pagina', label: 'Páginas' },
  { id: 'codigo', label: 'Código' },
  { id: 'imagem', label: 'Imagens' },
] as const
const EXTENSIONS: Record<string, string> = { javascript: 'js', typescript: 'ts', python: 'py', markdown: 'md', bash: 'sh', powershell: 'ps1' }

/** Sem rede: uma página criada por um modelo não manda nada para fora. */
export const sealed = (html: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">${html}`

function download(a: Artifact) {
  const link = document.createElement('a')
  link.href = a.kind === 'imagem' ? a.content : URL.createObjectURL(new Blob([a.content], { type: 'text/plain' }))
  const name = a.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'artefacto'
  link.download = `${name}.${a.kind === 'imagem' ? (a.content.endsWith('.png') ? 'png' : 'jpg') : (EXTENSIONS[a.language] ?? (a.language || 'txt'))}`
  link.click()
  if (a.kind !== 'imagem') URL.revokeObjectURL(link.href)
}

function Preview({ artifact: a }: { artifact: Artifact }) {
  const [scripts, setScripts] = useState(false)
  const [source, setSource] = useState(false)
  if (a.kind === 'imagem') return <Zoomable src={a.content} alt={a.title} />
  if (a.language === 'svg' && !source)
    return (
      <>
        <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(a.content)}`} alt={a.title} />
        <button className="link" onClick={() => setSource(true)}>
          Ver código
        </button>
      </>
    )
  if (a.language !== 'html' || source) return <pre>{a.content}</pre>
  return (
    <>
      <div className="row">
        <button onClick={() => setScripts(!scripts)}>{scripts ? 'Parar scripts' : 'Executar scripts'}</button>
        <button className="link" onClick={() => setSource(true)}>
          Ver código
        </button>
      </div>
      {/* Isolada: não vê a app, não abre janelas e não muda de página. */}
      <iframe key={String(scripts)} title={a.title} sandbox={scripts ? 'allow-scripts' : ''} srcDoc={sealed(a.content)} />
    </>
  )
}

export function ArtifactsPanel({ onAsk, onOpen, onError }: { onAsk: (text: string) => void; onOpen: (conversationId: string) => void; onError: (message: string) => void }) {
  const [list, setList] = useState<Artifact[] | null>(null)
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Artifact | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    api<Artifact[]>('artifacts').then(setList, (e) => onError(e.message))
  }, [])

  const shown = (list ?? []).filter((a) => !filter || a.kind === filter)
  const copy = async (a: Artifact) => {
    await navigator.clipboard.writeText(a.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <>
      <header className="bar">
        <strong>Artifacts</strong>
      </header>
      <div className="panel wide">
        {open ? (
          <>
            <div className="row">
              <button onClick={() => setOpen(null)}>Voltar</button>
              <span className="spacer">{open.title}</span>
              {open.kind !== 'imagem' && <button onClick={() => copy(open)}>{copied ? 'Copiado' : 'Copiar'}</button>}
              <button onClick={() => download(open)}>Guardar</button>
              <button onClick={() => onOpen(open.conversationId)}>Ver conversa</button>
            </div>
            <div className="preview">
              <Preview key={open.id} artifact={open} />
            </div>
          </>
        ) : (
          <>
            <h2>Artifacts</h2>
            <div className="segments">
              {FILTERS.map((f) => (
                <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            {list && !shown.length && (
              <div className="blank">
                <div className="blank-art" aria-hidden="true">
                  <i><Icon name="text" /></i>
                  <i><Icon name="image" /></i>
                  <i><Icon name="code" /></i>
                </div>
                <strong>{list.length ? 'Nada deste tipo' : 'Ainda não há nada aqui'}</strong>
                <p>O que a Olivia criar nas conversas, como páginas, código e imagens, fica guardado aqui.</p>
                <div className="row">
                  <button className="primary" onClick={() => onAsk('Faz uma página ')}>Pedir uma página</button>
                  <button onClick={() => onAsk('Gera uma imagem: ')}>Pedir uma imagem</button>
                </div>
              </div>
            )}
            <div className="grid">
              {shown.map((a) => (
                <button key={a.id} className="tile" onClick={() => setOpen(a)}>
                  {a.kind === 'imagem' ? <img src={a.content} alt="" /> : <pre>{a.content.slice(0, 400)}</pre>}
                  <b>{a.title}</b>
                  <small>
                    {a.kind === 'imagem' ? 'Imagem' : a.language || 'texto'} · {new Date(a.createdAt).toLocaleDateString('pt-PT')}
                  </small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  )
}
