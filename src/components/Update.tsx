import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/types.ts'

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
