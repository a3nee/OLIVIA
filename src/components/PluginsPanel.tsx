import { useEffect, useState, type FormEvent } from 'react'
import type { AssistantState, Settings, Skill } from '../../shared/types.ts'
import { api } from '../api.ts'
import { BrandLogo, BRANDS } from './BrandLogo.tsx'
import { Icon, type IconName } from './Icon.tsx'

type Tab = 'modelos' | 'assistente' | 'contas'

interface Props {
  settings: Settings
  onChange: (settings: Settings) => void
  onConfigure: (tab: Tab) => void
  onError: (message: string) => void
}

interface Plugin {
  id: string
  group: 'Google' | 'Informação' | 'Trabalho' | 'Abrir' | 'OLIVIA'
  name: string
  icon: IconName
  about: string
  /** O que falta para funcionar. */
  missing?: string
  configure?: Tab
  /** Serviço que se liga com um código de acesso. */
  token?: 'github' | 'notion' | 'cloudflare'
}

const GROUPS = ['Google', 'Informação', 'Trabalho', 'Abrir', 'OLIVIA'] as const
const TOKEN_HELP = {
  cloudflare: 'Em dash.cloudflare.com (conta gratuita), abre «Workers AI» → «Use REST API»: cria o API token e copia o Account ID.',
  github: 'Em github.com/settings/tokens cria um token só com permissões de leitura («notifications» e, para repositórios privados, «repo»).',
  notion: 'Em notion.so/my-integrations cria uma integração só de leitura e partilha com ela as páginas que queres que a OLIVIA veja.',
}

export function PluginsPanel({ settings, onChange, onConfigure, onError }: Props) {
  const [state, setState] = useState<AssistantState | null>(null)
  const [editing, setEditing] = useState('')
  const [value, setValue] = useState('')
  const [account, setAccount] = useState('')
  useEffect(() => {
    api<AssistantState>('assistant').then(setState, (e) => onError(e.message))
  }, [])

  const { assistant } = settings
  const nvidia = settings.providers.find((p) => p.id === 'nvidia')?.hasKey
  const google = state && !state.googleConnected ? 'Ligar conta Google' : undefined
  const plugins: Plugin[] = [
    { id: 'gmail', group: 'Google', name: 'Gmail', icon: 'file', about: 'Lê e envia e-mails e avisa dos importantes.', missing: google, configure: 'contas' },
    { id: 'calendar', group: 'Google', name: 'Google Calendar', icon: 'check', about: 'Vê a agenda e cria eventos.', missing: google, configure: 'contas' },
    { id: 'drive', group: 'Google', name: 'Google Drive', icon: 'folder', about: 'Procura e lê os teus ficheiros. Não os altera.', missing: google, configure: 'contas' },
    { id: 'meteorologia', group: 'Informação', name: 'Meteorologia', icon: 'globe', about: 'O tempo de hoje e dos próximos dias, pelo Open-Meteo.' },
    { id: 'wikipedia', group: 'Informação', name: 'Wikipédia', icon: 'search', about: 'Consulta artigos em português.' },
    { id: 'imagens', group: 'Informação', name: 'Gerar imagens', icon: 'edit', about: settings.providers.some((p) => p.kind === 'antigravity-cli' && p.enabled) ? 'Cria imagens com o Nano Banana, na tua subscrição Google. Reserva: o FLUX, na Cloudflare.' : nvidia ? 'Cria imagens com o FLUX, na Cloudflare (reserva: NVIDIA).' : 'Cria imagens com o FLUX, na Cloudflare.', token: 'cloudflare' },
    { id: 'github', group: 'Trabalho', name: 'GitHub', icon: 'brain', about: 'Notificações, issues e pull requests.', token: 'github' },
    { id: 'notion', group: 'Trabalho', name: 'Notion', icon: 'file', about: 'Procura e lê as tuas páginas.', token: 'notion' },
    { id: 'documentos', group: 'Trabalho', name: 'Documentos do PC', icon: 'folder', about: 'Procura em PDF, Word e texto de uma pasta.', missing: assistant.documentsFolder ? undefined : 'Escolher a pasta', configure: 'assistente' },
    { id: 'spotify', group: 'Abrir', name: 'Spotify', icon: 'voice', about: 'Procura música, artistas e listas no Spotify.' },
    { id: 'youtube', group: 'Abrir', name: 'YouTube', icon: 'up', about: 'Abre a pesquisa de vídeos.' },
    { id: 'maps', group: 'Abrir', name: 'Google Maps', icon: 'pin', about: 'Locais e direções.' },
    { id: 'whatsapp', group: 'Abrir', name: 'WhatsApp', icon: 'copy', about: 'Prepara a mensagem; quem a envia és tu.' },
    { id: 'computador', group: 'OLIVIA', name: 'Computador', icon: 'sidebar', about: 'Abre aplicações e páginas, mexe no som e bloqueia.' },
    { id: 'ecra', group: 'OLIVIA', name: 'Ver o ecrã', icon: 'search', about: 'Olha para o ecrã quando perguntares por ele.' },
    { id: 'janelas', group: 'OLIVIA', name: 'Janelas no ecrã', icon: 'columns', about: 'Resumo do dia, tempo, agenda, temporizadores e notas por cima dos outros programas.' },
    { id: 'copiado', group: 'OLIVIA', name: 'O que copiaste', icon: 'copy', about: 'Traduz, resume ou responde ao texto copiado.' },
    { id: 'lembretes', group: 'OLIVIA', name: 'Lembretes e rotinas', icon: 'check', about: 'Alarmes, lembretes e pedidos que correm sozinhos.', configure: 'assistente' },
    { id: 'vigiar', group: 'OLIVIA', name: 'Vigiar', icon: 'refresh', about: 'Verifica na web e avisa quando acontece.', configure: 'assistente' },
    { id: 'telemovel', group: 'OLIVIA', name: 'Telemóvel', icon: 'voice', about: 'Conversa e lembretes pelo telemóvel.', configure: 'assistente' },
  ]

  const off = assistant.disabledPlugins
  // O computador e o telemóvel já tinham o seu interruptor nas definições.
  const enabled = (id: string) => (id === 'computador' ? assistant.pcControl : id === 'telemovel' ? assistant.phone : !off.includes(id))

  const save = async (patch: Partial<Settings['assistant']>) => {
    const next = { ...settings, assistant: { ...assistant, ...patch } }
    onChange(next)
    try {
      onChange(await api<Settings>('settings', 'PUT', next))
    } catch (e) {
      onError((e as Error).message)
    }
  }
  const toggle = (id: string, on: boolean) =>
    save(
      id === 'computador'
        ? { pcControl: on }
        : id === 'telemovel'
          ? { phone: on }
          : { disabledPlugins: on ? off.filter((x) => x !== id) : [...off, id] },
    )

  const saveToken = async (name: string, token: string, account = '') => {
    try {
      setState(await api<AssistantState>(`assistant/token/${name}`, 'PUT', { token, account }))
      setEditing('')
      setValue('')
      setAccount('')
    } catch (e) {
      onError((e as Error).message)
    }
  }

  const addSkill = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (name: string) => String(data.get(name)).trim()
    void save({ skills: [...assistant.skills, { id: `minha-${Date.now()}`, name: text('name'), about: text('about'), instructions: text('instructions') }] })
    form.reset()
  }

  const card = (id: string, name: string, icon: IconName, about: string, extra?: React.ReactNode) => (
    <section key={id} className={enabled(id) ? 'card' : 'card off'}>
      <label className="check title">
        {id in BRANDS ? <BrandLogo id={id as keyof typeof BRANDS} /> : <Icon name={icon} />}
        <span className="spacer">{name}</span>
        <input type="checkbox" checked={enabled(id)} onChange={(e) => toggle(id, e.target.checked)} aria-label={name} />
      </label>
      <small className="hint">{about}</small>
      {extra}
    </section>
  )

  const skills: (Skill & { own: boolean })[] = [
    ...(state?.builtinSkills ?? []).map((s) => ({ ...s, own: false })),
    ...assistant.skills.map((s) => ({ ...s, own: true })),
  ]

  return (
    <>
      <header className="bar">
        <strong>Plugins</strong>
      </header>
      <div className="panel wide">
        <h2>Plugins</h2>
        <p className="hint">O que a OLIVIA sabe fazer além de conversar. Desligado, ela deixa de o usar.</p>
        {GROUPS.map((group) => (
          <div key={group} className="group">
            <h3>{group === 'OLIVIA' ? 'No teu computador' : group}</h3>
            <div className="grid">
              {plugins
                .filter((p) => p.group === group)
                .map((p) =>
                  card(
                    p.id,
                    p.name,
                    p.icon,
                    p.about,
                    p.token ? (
                      editing === p.id ? (
                        <>
                          <small className="hint">{TOKEN_HELP[p.token]}</small>
                          {p.token === 'cloudflare' && (
                            <input autoComplete="off" placeholder="Account ID" value={account} onChange={(e) => setAccount(e.target.value)} />
                          )}
                          <input type="password" autoComplete="off" autoFocus placeholder="Código de acesso" value={value} onChange={(e) => setValue(e.target.value)} />
                          <div className="row">
                            <button disabled={!value || (p.token === 'cloudflare' && !account)} onClick={() => saveToken(p.token!, value, account)}>
                              Guardar
                            </button>
                            <button className="link" onClick={() => setEditing('')}>
                              Cancelar
                            </button>
                          </div>
                        </>
                      ) : state?.tokens[p.token] ? (
                        <button className="link" onClick={() => saveToken(p.token!, '')}>
                          Ligado · desligar
                        </button>
                      ) : (
                        <button
                          className="link"
                          onClick={() => {
                            setValue('')
                            setAccount('')
                            setEditing(p.id)
                          }}
                        >
                          Ligar
                        </button>
                      )
                    ) : p.configure ? (
                      <button className="link" onClick={() => onConfigure(p.configure!)}>
                        {enabled(p.id) && p.missing ? p.missing : 'Configurar'}
                      </button>
                    ) : null,
                  ),
                )}
            </div>
          </div>
        ))}

        <h3>Skills</h3>
        <p className="hint">Formas especializadas de trabalhar. A OLIVIA usa a certa quando o pedido a pede, ou quando disseres o nome.</p>
        <div className="grid">
          {skills.map((s) =>
            card(
              `skill:${s.id}`,
              s.name,
              'shapes',
              `Para ${s.about}.`,
              s.own ? (
                <button className="link" onClick={() => save({ skills: assistant.skills.filter((x) => x.id !== s.id) })}>
                  Apagar
                </button>
              ) : null,
            ),
          )}
        </div>
        <form className="card" onSubmit={addSkill}>
          <strong>Nova skill</strong>
          <input name="name" placeholder="Nome (ex.: Orçamentos)" required maxLength={60} />
          <input name="about" placeholder="Quando usar (ex.: fazer orçamentos a clientes)" required maxLength={200} />
          <textarea name="instructions" rows={4} placeholder="Como a OLIVIA deve fazer o trabalho" required maxLength={8000} />
          <div className="row">
            <button>Criar skill</button>
          </div>
        </form>
      </div>
    </>
  )
}
