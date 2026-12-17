import { useEffect, useState } from 'react'
import type { Message, Project } from '../../shared/types.ts'
import { api } from '../api.ts'
import { Icon } from './Icon.tsx'
import { sealed } from './ArtifactsPanel.tsx'

export type PreviewSource = { kind: 'url'; url: string } | { kind: 'html'; html: string }

/** A última página HTML completa escrita na conversa. */
export function lastPage(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'assistant') continue
    const pages = [...messages[i].content.matchAll(/```html[^\n]*\n([\s\S]*?)```/g)]
    if (pages.length) return pages.at(-1)![1]
  }
  return ''
}

/** O que há para mostrar ao lado: o site do projeto ou a última página da conversa. */
export function usePreview(project: Project | undefined, messages: Message[], working: boolean): PreviewSource | null {
  const [url, setUrl] = useState('')
  const id = project?.workdir ? project.id : ''
  useEffect(() => {
    if (!id) return setUrl('')
    const check = () =>
      api<{ url: string | null }>(`projects/${id}/preview`).then(
        (r) => setUrl(r.url ?? ''),
        () => setUrl(''),
      )
    void check()
    if (!working) return
    const timer = setInterval(check, 3000)
    return () => clearInterval(timer)
  }, [id, working, messages.length])
  if (url) return { kind: 'url', url }
  const html = lastPage(messages)
  return html ? { kind: 'html', html } : null
}

export function Preview({ source, version, onClose }: { source: PreviewSource; version: string; onClose: () => void }) {
  const [reloads, setReloads] = useState(0)
  const [phone, setPhone] = useState(false)
  const key = `${version}-${reloads}`
  return (
    <aside className={phone ? 'preview-pane phone' : 'preview-pane'} aria-label="Pré-visualização">
      <header>
        <strong>Pré-visualização</strong>
        <span className="spacer" />
        <button className={phone ? 'ghost on' : 'ghost'} aria-pressed={phone} onClick={() => setPhone(!phone)}>
          Telemóvel
        </button>
        <button className="ghost" onClick={() => setReloads(reloads + 1)} title="Recarregar" aria-label="Recarregar">
          <Icon name="refresh" />
        </button>
        <button className="ghost" onClick={onClose} title="Fechar" aria-label="Fechar">
          <Icon name="x" />
        </button>
      </header>
      {source.kind === 'url' ? (
        // Está noutra porta, por isso noutra origem: não chega à OLIVIA.
        <iframe key={key} title="Site do projeto" src={source.url} sandbox="allow-scripts allow-same-origin allow-forms" />
      ) : (
        <iframe key={key} title="Página" srcDoc={sealed(source.html)} sandbox="allow-scripts" />
      )}
    </aside>
  )
}
