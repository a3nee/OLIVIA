import { Component, type ReactNode } from 'react'

/** Um erro ao desenhar a interface apagava tudo e deixava a janela preta: mostra o que se passou e como voltar. */
export class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Algo correu mal neste ecrã</h1>
        <p>As tuas conversas estão guardadas. Recarrega para continuar.</p>
        <button className="primary" autoFocus onClick={() => location.reload()}>
          Recarregar
        </button>
        <details>
          <summary>Pormenores</summary>
          <pre>{error.stack ?? error.message}</pre>
        </details>
      </div>
    )
  }
}
