import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/types.ts'
import { Icon } from './Icon.tsx'

/** Estado das atualizações; null no browser, onde não há atualizador. */
function useUpdate() {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    if (!window.olivia) return
    void window.olivia.update.status().then(setStatus)
    return window.olivia.update.onStatus(setStatus)
  }, [])
  return status
}

/** Aviso na barra lateral quando há uma versão nova. */
export function UpdateNotice() {
  const status = useUpdate()
  if (!status?.version) return null
  return (
    <div className="update" role="status">
      <span>
        {status.state === 'downloading' ? `A atualizar… ${status.percent}%` : `Versão ${status.version} disponível`}
        {status.state === 'error' && <small className="error">{status.message}</small>}
      </span>
      {status.state !== 'downloading' && (
        <button className="primary" onClick={() => window.olivia!.update.install()}>
          Atualizar
        </button>
      )}
    </div>
  )
}

/** Botão do rodapé para procurar atualizações à mão, com a resposta por cima. */
export function UpdateButton() {
  const status = useUpdate()
  const [asked, setAsked] = useState(false)
  const done = status?.state === 'latest' || status?.state === 'error'
  useEffect(() => {
    if (!asked || !done) return
    const timer = setTimeout(() => setAsked(false), 6000)
    return () => clearTimeout(timer)
  }, [asked, done])
  if (!status) return null
  const checking = status.state === 'checking'
  return (
    <>
      <button
        className={checking ? 'checking' : ''}
        disabled={checking || status.state === 'downloading'}
        onClick={() => {
          setAsked(true)
          void window.olivia!.update.check()
        }}
        title="Procurar atualizações"
        aria-label="Procurar atualizações"
      >
        <Icon name="refresh" />
      </button>
      {asked && done && !status.version && (
        <div className="checked" role="status">
          {status.state === 'latest' ? `Já tens a versão mais recente (${status.current}).` : `Não consegui verificar: ${status.message}`}
        </div>
      )}
    </>
  )
}

export function UpdateCard() {
  const status = useUpdate()
  if (!status) return null
  const text = {
    idle: '',
    checking: 'A procurar…',
    latest: 'Tens a versão mais recente.',
    available: `Há uma versão nova: ${status.version}.`,
    downloading: `A descarregar… ${status.percent}%`,
    error: `Não consegui verificar: ${status.message}`,
  }[status.state]
  return (
    <>
      <h3>Atualizações</h3>
      <section className="card">
        <div className="row">
          <span className="spacer">
            Versão {status.current}
            <small className="hint"> {text}</small>
          </span>
          {status.state === 'available' && (
            <button className="primary" onClick={() => window.olivia!.update.install()}>
              Atualizar
            </button>
          )}
          <button onClick={() => window.olivia!.update.check()}>Procurar atualizações</button>
        </div>
      </section>
    </>
  )
}
