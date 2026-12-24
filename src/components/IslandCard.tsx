import { ISLAND_OPTIONS, useIslandConfig } from '../islandConfig.ts'

/** As escolhas da ilha, com uma amostra. */
export function IslandCard() {
  const [config, set] = useIslandConfig()
  return (
    <>
      <div className="isle-preview" data-fundo={config.fundo} data-forma={config.forma} data-posicao={config.posicao} data-tamanho={config.tamanho} aria-hidden="true">
        <div>
          <img src="/logo.png" alt="" />
          <b>14:05</b>
          <span>15:30 Dentista</span>
        </div>
      </div>
      <section className="card isle-options">
        {ISLAND_OPTIONS.map((o) => (
          <div key={o.key} role="group" aria-label={o.label}>
            <strong>{o.label}</strong>
            <div className="row">
              {o.options.map((x) => (
                <button key={x.id} aria-pressed={config[o.key] === x.id} onClick={() => set(o.key, x.id)}>
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
      {window.olivia?.openIsland && (
        <button className="primary isle-open" onClick={() => window.olivia?.openIsland?.()}>
          Abrir a ilha
        </button>
      )}
      <small className="hint">A ilha também abre com o atalho «Abrir a ilha», que podes mudar em Geral.</small>
    </>
  )
}
