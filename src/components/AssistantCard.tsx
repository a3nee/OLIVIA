import { useEffect, useState, type FormEvent } from 'react'
import type { AssistantSettings, AssistantState, Settings } from '../../shared/types.ts'
import { api } from '../api.ts'
import { FolderButton } from './FolderButton.tsx'

interface Props {
  settings: Settings
  save: (next: Settings) => Promise<void>
  onError: (message: string) => void
  /** Que parte mostrar. */
  section: 'arranque' | 'assistente' | 'contas'
}

const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const when = (at: number) => new Date(at).toLocaleString('pt-PT', { dateStyle: 'medium', timeStyle: 'short' })
const MORNING = {
  name: 'Resumo da manhã',
  prompt:
    'Faz o meu resumo da manhã, curto: bom dia, a data, o tempo para hoje na minha zona (se não souberes onde estou, assume Portugal), os meus compromissos de hoje, os e-mails por ler que pareçam importantes e os lembretes. Usa as ações que estiverem disponíveis e salta o que não estiver.',
  time: '08:30',
  days: [1, 2, 3, 4, 5],
}

export function AssistantCard({ settings, save, onError, section }: Props) {
  const [state, setState] = useState<AssistantState | null>(null)
  const [secret, setSecret] = useState('')
  const { assistant } = settings

  const call = async (path: string, method = 'GET', body?: unknown) => {
    try {
      setState(await api<AssistantState>(path, method, body))
    } catch (e) {
      onError((e as Error).message)
    }
  }
  // Também depois de guardar definições, e ao voltar da página da Google.
  useEffect(() => {
    void call('assistant')
    const refresh = () => void call('assistant')
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [assistant.phone])

  const patch = (value: Partial<AssistantSettings>) => save({ ...settings, assistant: { ...assistant, ...value } })

  const submit = (path: string, read: (data: FormData) => object) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    void call(path, 'POST', read(new FormData(form))).then(() => form.reset())
  }

  const connect = async () => {
    try {
      const { url } = await api<{ url: string }>('assistant/google', 'POST')
      window.open(url, '_blank')
    } catch (e) {
      onError((e as Error).message)
    }
  }

  if (!state) return null
  return (
    <>
      {section === 'arranque' && (
        <>
      <h3>Arranque</h3>
      <section className="card">
        <label className="check">
          <input type="checkbox" checked={assistant.startup} onChange={(e) => patch({ startup: e.target.checked })} />
          Arrancar com o Windows, escondida junto ao relógio
        </label>
        <label className="check">
          <input type="checkbox" checked={assistant.briefing} onChange={(e) => patch({ briefing: e.target.checked })} />
          Mostrar o resumo do dia no topo do ecrã quando o PC arranca
        </label>
        <small className="hint">Também o podes abrir quando quiseres no ícone junto ao relógio → Resumo do dia.</small>
      </section>
        </>
      )}
      {section === 'assistente' && (
        <>
      <h3>Lembretes</h3>
      <section className="card">
        <small className="hint">Também podes pedir: «Olivia, lembra-me às seis de ligar ao João».</small>
        {state.reminders.map((r) => (
          <div key={r.id} className="row">
            <span className="path">
              {when(r.at)} · {r.text}
              {r.repeat && ' (repete)'}
            </span>
            <button className="link" onClick={() => call(`assistant/reminders/${r.id}`, 'DELETE')}>
              apagar
            </button>
          </div>
        ))}
        <form className="row" onSubmit={submit('assistant/reminders', (d) => ({ text: d.get('text'), at: d.get('at'), repeat: d.get('repeat') }))}>
          <input name="text" placeholder="Lembrar de…" required />
          <input name="at" type="datetime-local" required />
          <select name="repeat">
            <option value="">uma vez</option>
            <option value="dia">todos os dias</option>
            <option value="util">dias úteis</option>
            <option value="semana">todas as semanas</option>
          </select>
          <button>Adicionar</button>
        </form>
      </section>

      <h3>Rotinas</h3>
      <section className="card">
        <small className="hint">Um pedido que a OLIVIA faz sozinha à hora marcada, enquanto a app estiver aberta.</small>
        {state.routines.map((r) => (
          <div key={r.id} className="row">
            <label className="check" title={r.prompt}>
              <input type="checkbox" checked={r.enabled} onChange={(e) => call(`assistant/routines/${r.id}`, 'PATCH', { enabled: e.target.checked })} />
              {r.time} · {r.name}
              <small>{r.days.length === 7 ? 'todos os dias' : r.days.map((d) => DAYS[d]).join(', ')}{r.condition ? ` · só se ${r.condition}` : ''}</small>
            </label>
            <button className="link" onClick={() => call(`assistant/routines/${r.id}`, 'DELETE')}>
              apagar
            </button>
          </div>
        ))}
        {!state.routines.some((r) => r.name === MORNING.name) && (
          <div className="setting">
            <span>
              Resumo da manhã
              <small>Tempo, compromissos, e-mails e lembretes. Dias úteis, às 08:30.</small>
            </span>
            <button onClick={() => call('assistant/routines', 'POST', MORNING)}>Ativar</button>
          </div>
        )}
        <form
          className="row"
          onSubmit={submit('assistant/routines', (d) => ({
            name: d.get('name'),
            prompt: d.get('prompt'),
            time: d.get('time'),
            days: d.get('workdays') ? [1, 2, 3, 4, 5] : [],
            condition: d.get('condition'),
          }))}
        >
          <input name="name" placeholder="Nome" required />
          <input name="prompt" placeholder="O que fazer" required />
          <input name="condition" placeholder="Só avisar se… (opcional, ex.: vai chover)" />
          <input name="time" type="time" required />
          <label className="check">
            <input type="checkbox" name="workdays" /> só dias úteis
          </label>
          <button>Adicionar</button>
        </form>
      </section>

      <h3>Vigiar</h3>
      <section className="card">
        <small className="hint">
          A OLIVIA pesquisa na web de tempos a tempos e avisa quando acontecer. Cada verificação gasta um pedido da tua subscrição.
        </small>
        {state.watches.map((w) => (
          <div key={w.id} className="row">
            <label className="check">
              <input type="checkbox" checked={w.enabled} onChange={(e) => call(`assistant/watches/${w.id}`, 'PATCH', { enabled: e.target.checked })} />
              {w.what}
              <small>de {w.hours} em {w.hours} h</small>
            </label>
            <button className="link" onClick={() => call(`assistant/watches/${w.id}`, 'DELETE')}>
              apagar
            </button>
          </div>
        ))}
        <form className="row" onSubmit={submit('assistant/watches', (d) => ({ what: d.get('what'), hours: d.get('hours') }))}>
          <input name="what" placeholder="Ex.: bilhetes do concerto à venda" required />
          <select name="hours" defaultValue="6">
            <option value="1">de hora a hora</option>
            <option value="6">de 6 em 6 horas</option>
            <option value="24">uma vez por dia</option>
          </select>
          <button>Vigiar</button>
        </form>
      </section>

      <h3>Computador e documentos</h3>
      <section className="card">
        <label className="check">
          <input type="checkbox" checked={assistant.pcControl} onChange={(e) => patch({ pcControl: e.target.checked })} />
          Pode abrir aplicações e páginas, mexer no som e bloquear o computador
        </label>
        <div className="row">
          <span className="path">{assistant.documentsFolder || 'Nenhuma pasta de documentos'}</span>
          <FolderButton onPick={(documentsFolder) => patch({ documentsFolder })} />
          {assistant.documentsFolder && (
            <button className="link" onClick={() => patch({ documentsFolder: '' })}>
              remover
            </button>
          )}
        </div>
        <small className="hint">«O que diz o contrato sobre o prazo?» A OLIVIA procura em PDF, Word e texto dessa pasta.</small>
      </section>

      <h3>Telemóvel</h3>
      <section className="card">
        <label className="check">
          <input type="checkbox" checked={assistant.phone} onChange={(e) => patch({ phone: e.target.checked })} />
          Falar com a OLIVIA pelo telemóvel
        </label>
        <small className="hint">
          Só conversa e lembretes, sem acesso ao computador nem às contas. A ligação não é cifrada: usa só na tua rede de casa, ou fora
          dela através do Tailscale. O endereço tem um código, não o partilhes. O Windows pode pedir para autorizar na firewall.
        </small>
        {state.phoneLinks.map((link) => (
          <code key={link} className="path">
            {link}
          </code>
        ))}
      </section>
        </>
      )}
      {section === 'contas' && (
        <>
      <h3>E-mail e calendário</h3>
      <section className="card">
        {state.googleConnected ? (
          <div className="row">
            <span className="path">Conta Google ligada.</span>
            <button onClick={() => call('assistant/google', 'DELETE')}>Desligar</button>
          </div>
        ) : (
          <>
            <details className="how">
              <summary>Como ligar a conta Google (uma vez só)</summary>
              <ol>
                <li>Em console.cloud.google.com, cria um projeto.</li>
                <li>Ativa a «Gmail API», a «Google Calendar API» e a «Google Drive API».</li>
                <li>Configura o ecrã de consentimento e junta o teu e-mail aos utilizadores de teste.</li>
                <li>Cria um «ID de cliente OAuth» do tipo «Aplicação para computador».</li>
                <li>Cola aqui em baixo o ID e o segredo, e carrega em «Ligar conta».</li>
              </ol>
              <p>Enquanto o projeto estiver em teste, a Google pede para ligar outra vez ao fim de 7 dias. Publicar a app no ecrã de consentimento evita isso.</p>
            </details>
            <input
              defaultValue={assistant.googleClientId}
              placeholder="ID de cliente (….apps.googleusercontent.com)"
              onBlur={(e) => patch({ googleClientId: e.target.value.trim() })}
            />
            <div className="row">
              <input
                type="password"
                autoComplete="off"
                value={secret}
                placeholder={state.hasGoogleSecret ? 'Segredo guardado (escreve para substituir)' : 'Segredo do cliente'}
                onChange={(e) => setSecret(e.target.value)}
              />
              <button disabled={!secret} onClick={() => call('assistant/google', 'PUT', { secret }).then(() => setSecret(''))}>
                Guardar
              </button>
              <button disabled={!state.hasGoogleSecret || !assistant.googleClientId} onClick={connect}>
                Ligar conta
              </button>
            </div>
          </>
        )}
        <label>
          Avisar-me de e-mails destas pessoas
          <input
            defaultValue={assistant.importantSenders}
            placeholder="ana@empresa.pt, escola.pt, João Silva"
            onBlur={(e) => patch({ importantSenders: e.target.value.trim() })}
          />
        </label>
        <small className="hint">Os e-mails que pedires para ver são enviados ao modelo escolhido. Enviar pede sempre confirmação.</small>
      </section>
        </>
      )}
    </>
  )
}
