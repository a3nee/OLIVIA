import { useEffect, useState } from 'react'
import type { AppState, Conversation } from '../../shared/types.ts'
import { api } from '../api.ts'
import type { View } from '../App.tsx'
import { resolveShortcuts } from '../../shared/shortcuts.ts'
import { Icon } from './Icon.tsx'
import { UpdateButton, UpdateNotice } from './Update.tsx'
import { UsageButton } from './Usage.tsx'

interface Props {
  state: AppState
  view: View
  voiceOn: boolean
  running: string[]
  onVoice: () => void
  /** Abre a barra, se estiver recolhida, e vai para a pesquisa. */
  onSearch: () => void
  onOpen: (view: View) => void
  onTalk: () => void
  onNewChat: (projectId?: string | null) => void
  onRename: (c: Conversation, title: string) => void
  onPin: (c: Conversation) => void
  onDelete: (c: Conversation) => void
}

const DAY = 86_400_000

function groupByDate(list: Conversation[]): [string, Conversation[]][] {
  const today = new Date().setHours(0, 0, 0, 0)
  const label = (c: Conversation) => {
    if (c.pinned) return 'Fixadas'
    if (c.updatedAt >= today) return 'Hoje'
    if (c.updatedAt >= today - DAY) return 'Ontem'
    if (c.updatedAt >= today - 7 * DAY) return 'Últimos 7 dias'
    return 'Anteriores'
  }
  return ['Fixadas', 'Hoje', 'Ontem', 'Últimos 7 dias', 'Anteriores']
    .map((name): [string, Conversation[]] => [name, list.filter((c) => label(c) === name)])
    .filter(([, items]) => items.length)
}

export function Sidebar({ state, view, running, voiceOn, onVoice, onSearch, onOpen, onTalk, onNewChat, onRename, onPin, onDelete }: Props) {
  const [search, setSearch] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  // O projeto filtrado pode ter sido apagado.
  const activeFilter = state.projects.some((p) => p.id === filter) ? filter : null

  // Além do título, procura no texto das mensagens.
  const [inContent, setInContent] = useState<string[]>([])
  useEffect(() => {
    setInContent([])
    if (search.trim().length < 2) return
    let stale = false
    const timer = setTimeout(() => {
      api<string[]>('search', 'POST', { term: search }).then(
        (ids) => !stale && setInContent(ids),
        () => {},
      )
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [search])

  const visible = state.conversations.filter(
    (c) =>
      (c.title.toLowerCase().includes(search.toLowerCase()) || inContent.includes(c.id)) &&
      (!activeFilter || c.projectId === activeFilter),
  )

  const row = (c: Conversation) => (
    <li key={c.id} className={view.kind === 'chat' && view.id === c.id ? 'active' : ''} onMouseLeave={() => setConfirming(null)}>
      {renaming === c.id ? (
        <input
          autoFocus
          defaultValue={c.title}
          onBlur={(e) => {
            onRename(c, e.target.value)
            setRenaming(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setRenaming(null)
          }}
        />
      ) : (
        <>
          <button className="item" onClick={() => onOpen({ kind: 'chat', id: c.id })} title={c.title}>
            {c.title}
          </button>
          {running.includes(c.id) && <i className="spin" title="A trabalhar" />}
          <span className="actions">
            <button onClick={() => onPin(c)} title={c.pinned ? 'Desafixar' : 'Fixar'} className={c.pinned ? 'filled' : ''}>
              <Icon name="pin" />
            </button>
            <button onClick={() => setRenaming(c.id)} title="Mudar nome">
              <Icon name="edit" />
            </button>
            {confirming === c.id ? (
              <button className="danger" onClick={() => onDelete(c)}>
                Apagar?
              </button>
            ) : (
              <button onClick={() => setConfirming(c.id)} title="Apagar">
                <Icon name="trash" />
              </button>
            )}
          </span>
        </>
      )}
    </li>
  )

  return (
    <aside>
      <div className="brand">
        <img className="mark" src="/logo-small.png" alt="" /> <span>Olivia</span>
      </div>
      <button className="new-chat" onClick={() => onNewChat(activeFilter)} title="Nova conversa">
        <Icon name="plus" /> <span>Nova conversa</span> <kbd>{resolveShortcuts(state.settings.shortcuts).nova}</kbd>
      </button>
      <label className="item nav search" onClick={onSearch} title="Procurar">
        <Icon name="search" />
        <input id="search" placeholder="Procurar" value={search} onChange={(e) => setSearch(e.target.value)} />
        <kbd>{resolveShortcuts(state.settings.shortcuts).procurar}</kbd>
      </label>

      <button className={view.kind === 'today' ? 'item nav active' : 'item nav'} onClick={() => onOpen({ kind: 'today' })} title="Hoje">
        <Icon name="sun" /> <span>Hoje</span>
      </button>
      <button className={view.kind === 'talk' ? 'item nav active' : 'item nav'} onClick={onTalk} title="Falar com a Olivia">
        <Icon name="face" /> <span>Falar com a Olivia</span>
      </button>
      {(['plugins', 'artifacts'] as const).map((kind) => (
        <button key={kind} className={view.kind === kind ? 'item nav active' : 'item nav'} onClick={() => onOpen({ kind })} title={kind === 'plugins' ? 'Plugins' : 'Artifacts'}>
          <Icon name={kind === 'plugins' ? 'plug' : 'shapes'} /> <span>{kind === 'plugins' ? 'Plugins' : 'Artifacts'}</span>
        </button>
      ))}

      <div className="scroll">
        <h4>
          Projetos
          <button onClick={() => onOpen({ kind: 'project', id: null })} title="Novo projeto">
            <Icon name="plus" />
          </button>
        </h4>
        <ul>
          {state.projects.map((p) => (
            <li key={p.id} className={activeFilter === p.id ? 'active' : ''}>
              <button className="item" onClick={() => setFilter(activeFilter === p.id ? null : p.id)}>
                <Icon name="folder" /> {p.name}
              </button>
              <span className="actions">
                <button onClick={() => onNewChat(p.id)} title="Nova conversa no projeto">
                  <Icon name="plus" />
                </button>
                <button onClick={() => onOpen({ kind: 'project', id: p.id })} title="Definições do projeto">
                  <Icon name="settings" />
                </button>
              </span>
            </li>
          ))}
        </ul>

        {groupByDate(visible).map(([title, list]) => (
          <div key={title}>
            <h4>{title}</h4>
            <ul>{list.map(row)}</ul>
          </div>
        ))}
      </div>

      <UpdateNotice />
      <nav className="foot">
        <button
          className={voiceOn ? 'active' : ''}
          onClick={onVoice}
          aria-pressed={voiceOn}
          title={voiceOn ? 'Desligar o modo de voz' : 'Modo de voz: diz «Olivia, …»'}
          aria-label="Modo de voz"
        >
          <Icon name="voice" />
        </button>
        <button
          className={view.kind === 'memory' ? 'active' : ''}
          onClick={() => onOpen({ kind: 'memory' })}
          title="Memória"
          aria-label="Memória"
        >
          <Icon name="brain" />
        </button>
        <button
          className={view.kind === 'settings' ? 'active' : ''}
          onClick={() => onOpen({ kind: 'settings' })}
          title="Definições (Ctrl+,)"
          aria-label="Definições"
        >
          <Icon name="gear" />
        </button>
        <UpdateButton />
        <UsageButton />
      </nav>
    </aside>
  )
}
