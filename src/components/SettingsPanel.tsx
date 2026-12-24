import { ACCENTS, getAccent, setAccent } from '../accent.ts'
import { useState } from 'react'
import { EFFORTS, type Model, type Provider, type Settings } from '../../shared/types.ts'
import { api } from '../api.ts'
import { ActivityCard } from './ActivityCard.tsx'
import { AssistantCard } from './AssistantCard.tsx'
import { ShortcutsCard } from './ShortcutsCard.tsx'
import { CommandsCard } from './CommandsCard.tsx'
import { IslandCard } from './IslandCard.tsx'
import { FolderButton } from './FolderButton.tsx'
import { PxpipeCard } from './PxpipeCard.tsx'
import { UpdateCard } from './Update.tsx'
import { getTheme, setTheme, type Theme } from '../theme.ts'
import { Icon, type IconName } from './Icon.tsx'
import { VoiceCard } from './VoiceCard.tsx'

export const TABS = [
  { id: 'geral', label: 'Geral', icon: 'settings', about: 'Aspeto, arranque, atualizações e atalhos.' },
  { id: 'ilha', label: 'Ilha', icon: 'pin', about: 'A ilha do topo do ecrã: quando aparece e que aspeto tem.' },
  { id: 'modelos', label: 'Modelos', icon: 'brain', about: 'Que modelos a OLIVIA pode usar.' },
  { id: 'voz', label: 'Voz', icon: 'voice', about: 'Como a OLIVIA te ouve e fala contigo.' },
  { id: 'assistente', label: 'Assistente', icon: 'check', about: 'Lembretes, rotinas, vigias, computador e telemóvel.' },
  { id: 'contas', label: 'Contas', icon: 'globe', about: 'E-mail e calendário.' },
  { id: 'atividade', label: 'Atividade', icon: 'clock', about: 'Estado dos fornecedores, uso por semana e o que a OLIVIA fez no teu PC.' },
  { id: 'memoria', label: 'Memória', icon: 'file', about: 'O que os modelos sabem sobre ti e os teus pedidos guardados.' },
] as const satisfies readonly { id: string; label: string; icon: IconName; about: string }[]

export type SettingsTab = (typeof TABS)[number]['id']

const THEMES: { id: Theme; label: string }[] = [
  { id: 'claro', label: 'Claro' },
  { id: 'escuro', label: 'Escuro' },
  { id: 'sistema', label: 'Como o Windows' },
]

function Appearance() {
  const [current, setCurrent] = useState(getTheme)
  const [accent, pickAccent] = useState(getAccent)
  return (
    <>
      <h3>Aparência</h3>
      <div className="themes">
        {THEMES.map((t) => (
          <button
            key={t.id}
            aria-pressed={current === t.id}
            onClick={() => {
              setTheme(t.id)
              setCurrent(t.id)
            }}
          >
            <i className={t.id} />
            {t.label}
          </button>
        ))}
      </div>
      <div className="card accents">
        <strong>Cor</strong>
        <div className="row">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              aria-pressed={accent === a.id}
              onClick={() => {
                setAccent(a.id)
                pickAccent(a.id)
              }}
            >
              <i data-accent={a.id} />
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}


interface Props {
  initialTab?: SettingsTab
  settings: Settings
  onChange: (settings: Settings) => void
  onError: (message: string) => void
}

export function SettingsPanel({ initialTab, settings, onChange, onError }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'geral')
  const current = TABS.find((t) => t.id === tab)!
  const save = async (next: Settings) => {
    onChange(next)
    try {
      onChange(await api<Settings>('settings', 'PUT', next))
    } catch (e) {
      onError((e as Error).message)
    }
  }

  const patchProvider = (id: string, patch: Partial<Provider>) =>
    save({ ...settings, providers: settings.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)) })

  const addProvider = (form: HTMLFormElement) => {
    const data = new FormData(form)
    const name = String(data.get('name')).trim()
    const provider: Provider = {
      id: `custom-${Date.now()}`,
      name,
      kind: 'openai',
      baseUrl: String(data.get('url')).trim(),
      enabled: true,
      allowMemory: false,
    }
    form.reset()
    void save({ ...settings, providers: [...settings.providers, provider] })
  }

  return (
    <>
    <header className="bar">
      <strong>Definições</strong>
    </header>
    <div className="settings">
      <nav aria-label="Secções das definições">
        {TABS.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
      <div className="panel" key={tab}>
        <h2>{current.label}</h2>
        <p>{current.about}</p>

        {tab === 'geral' && (
          <>
            <Appearance />
            <AssistantCard section="arranque" settings={settings} save={save} onError={onError} />
            <UpdateCard />
            <h3>Atalhos</h3>
            <ShortcutsCard settings={settings} save={save} />
          </>
        )}

        {tab === 'ilha' && <IslandCard />}

        {tab === 'modelos' && (
          <>
          {settings.providers.map((p) => (
            <ProviderCard
              key={p.id}
              provider={p}
              models={settings.models.filter((m) => m.providerId === p.id)}
              onPatch={(patch) => patchProvider(p.id, patch)}
              onModels={(models) =>
                save({ ...settings, models: [...settings.models.filter((m) => m.providerId !== p.id), ...models] })
              }
              onRemove={
                p.id.startsWith('custom-')
                  ? () =>
                      save({
                        ...settings,
                        providers: settings.providers.filter((x) => x.id !== p.id),
                        models: settings.models.filter((m) => m.providerId !== p.id),
                      })
                  : undefined
              }
              onKey={async (key) => {
                try {
                  onChange(await api<Settings>(`providers/${p.id}/key`, 'PUT', { key }))
                } catch (e) {
                  onError((e as Error).message)
                }
              }}
              onError={onError}
            />
          ))}

          <form
            className="card row"
            onSubmit={(e) => {
              e.preventDefault()
              addProvider(e.currentTarget)
            }}
          >
            <input name="name" placeholder="Outro fornecedor (nome)" required />
            <input name="url" type="url" placeholder="URL compatível com OpenAI (…/v1)" required />
            <button>Adicionar</button>
          </form>
            <h3>Tokens</h3>
            <PxpipeCard value={settings.pxpipe} onChange={(pxpipe) => save({ ...settings, pxpipe })} />
          </>
        )}

        {tab === 'atividade' && <ActivityCard onError={onError} />}
        {tab === 'voz' && <VoiceCard settings={settings} save={save} onChange={onChange} onError={onError} />}

        {(tab === 'assistente' || tab === 'contas') && <AssistantCard section={tab} settings={settings} save={save} onError={onError} />}

        {tab === 'memoria' && (
          <>
            <h3>Memória e instruções</h3>
            <section className="card">
          <div className="field">
            Vault do Obsidian
            <div className="row">
              <span className="path">{settings.vaultPath || 'Nenhuma vault escolhida'}</span>
              <FolderButton onPick={(vaultPath) => save({ ...settings, vaultPath })} />
            </div>
            <small>A memória e os projetos ficam sempre em {settings.memoryFolder.split('/').slice(0, -1).join('/')}.</small>
          </div>
          <label className="check">
            <input type="checkbox" checked={settings.autoMemory} onChange={(e) => save({ ...settings, autoMemory: e.target.checked })} />
            Deixar os modelos guardar factos na memória automaticamente
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.suggestions === true} onChange={(e) => save({ ...settings, suggestions: e.target.checked })} />
            Sugerir a pergunta seguinte depois de cada resposta (usa um pedido extra ao modelo)
          </label>
          <label>
            Instruções para todos os modelos
            <textarea
              rows={4}
              defaultValue={settings.userInstructions}
              onBlur={(e) => save({ ...settings, userInstructions: e.target.value })}
            />
          </label>
            </section>
            <h3>Comandos</h3>
            <CommandsCard commands={settings.commands} onChange={(commands) => save({ ...settings, commands })} />
          </>
        )}
      </div>
    </div>
    </>
  )
}

interface CardProps {
  provider: Provider
  models: Model[]
  onPatch: (patch: Partial<Provider>) => void
  onModels: (models: Model[]) => void
  onKey: (key: string) => void
  onRemove?: () => void
  onError: (message: string) => void
}

function ProviderCard({ provider, models, onPatch, onModels, onKey, onRemove, onError }: CardProps) {
  const [remote, setRemote] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [key, setKey] = useState('')
  const [newModel, setNewModel] = useState('')
  const api_ = provider.kind === 'openai'
  const [open, setOpen] = useState(provider.enabled && !models.length)
  const active = models.filter((m) => m.enabled).length
  const summary = !provider.enabled
    ? 'Desligado'
    : !models.length
      ? 'Sem modelos ainda'
      : active === 1 ? '1 modelo ativo' : `${active} modelos ativos`

  const discover = async () => {
    setLoading(true)
    try {
      setRemote(await api<string[]>(`providers/${provider.id}/models`))
    } catch (e) {
      onError((e as Error).message)
    }
    setLoading(false)
  }

  const add = () => {
    const id = newModel.trim()
    if (!id || models.some((m) => m.model === id)) return
    const efforts = provider.kind === 'openai' ? [] : [...EFFORTS]
    onModels([...models, { id: `${provider.id}:${id}`, providerId: provider.id, model: id, label: id, efforts, enabled: true }])
    setNewModel('')
  }

  const patchModel = (id: string, patch: Partial<Model>) => onModels(models.map((m) => (m.id === id ? { ...m, ...patch } : m)))

  return (
    <section className={provider.enabled ? 'card provider' : 'card provider off'}>
      <div className="provider-head">
        <button className="provider-open" aria-expanded={provider.enabled && open} disabled={!provider.enabled} onClick={() => setOpen(!open)}>
          <span className="provider-mark" aria-hidden="true">{provider.name.charAt(0).toUpperCase()}</span>
          <span className="provider-name">
            {provider.name}
            <small>{summary}</small>
          </span>
          {provider.enabled && <Icon name="chevron" />}
        </button>
        <input
          type="checkbox"
          aria-label={`Usar ${provider.name}`}
          checked={provider.enabled}
          onChange={(e) => {
            onPatch({ enabled: e.target.checked })
            setOpen(e.target.checked)
          }}
        />
      </div>

      {provider.enabled && open && (
        <>
          {api_ && (
            <>
              <input defaultValue={provider.baseUrl} onBlur={(e) => onPatch({ baseUrl: e.target.value.trim() })} title="URL base" />
              <div className="row">
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={provider.hasKey ? 'Chave guardada (escreve para substituir)' : 'Chave de API'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
                <button
                  onClick={() => {
                    onKey(key)
                    setKey('')
                  }}
                  disabled={!key && !provider.hasKey}
                >
                  {key || !provider.hasKey ? 'Guardar chave' : 'Remover chave'}
                </button>
              </div>
            </>
          )}

          {provider.kind === 'antigravity-cli' && (
            <small className="hint">
              Usa a tua subscrição Google AI Pro, sem chave de API. Precisa do Antigravity CLI instalado e de iniciares sessão
              uma vez: no PowerShell, escreve «agy login». Por agora serve para conversar, sem acesso a ficheiros.
            </small>
          )}

          {!models.length && (
            <small className="hint">
              Ainda não há modelos, por isso não aparece nada nas conversas. Usa «Procurar modelos», escolhe um e carrega em
              «Adicionar».
            </small>
          )}
          {models.map((m) => (
            <div key={m.id} className="row model">
              <label className="check">
                <input type="checkbox" checked={m.enabled} onChange={(e) => patchModel(m.id, { enabled: e.target.checked })} />
                {m.label}
                {m.label !== m.model && <small>{m.model}</small>}
              </label>
              {api_ && (
                <label className="check" title="Ativa só se o modelo suportar níveis de raciocínio">
                  <input
                    type="checkbox"
                    checked={m.efforts.length > 0}
                    onChange={(e) => patchModel(m.id, { efforts: e.target.checked ? ['low', 'medium', 'high'] : [] })}
                  />
                  níveis
                </label>
              )}
              <button className="link" onClick={() => onModels(models.filter((x) => x.id !== m.id))}>
                remover
              </button>
            </div>
          ))}

          <div className="row">
            <input
              list={`models-${provider.id}`}
              placeholder="Adicionar modelo (identificador)"
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
            <datalist id={`models-${provider.id}`}>
              {remote.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
            <button onClick={add}>Adicionar</button>
            {api_ && (
              <button onClick={discover} disabled={loading}>
                {loading ? 'A procurar…' : remote.length ? `${remote.length} encontrados` : 'Procurar modelos'}
              </button>
            )}
          </div>

          <label className="check">
            <input type="checkbox" checked={provider.allowMemory} onChange={(e) => onPatch({ allowMemory: e.target.checked })} />
            Pode receber as minhas notas de memória
          </label>
          {onRemove && (
            <button className="link" onClick={onRemove}>
              Remover fornecedor
            </button>
          )}
        </>
      )}
    </section>
  )
}
