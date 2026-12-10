import type { Command } from '../../shared/types.ts'
import { Icon } from './Icon.tsx'

export function CommandsCard({ commands, onChange }: { commands: Command[]; onChange: (next: Command[]) => void }) {
  const patch = (i: number, value: Partial<Command>) => onChange(commands.map((c, j) => (i === j ? { ...c, ...value } : c)))

  return (
    <section className="card">
      <p className="hint">Escreve "/" na caixa de texto para usar um destes pedidos.</p>
      {commands.map((c, i) => (
        <div key={`${i}-${commands.length}`} className="row command">
          <input
            aria-label="Nome do comando"
            placeholder="nome"
            defaultValue={c.name}
            onBlur={(e) => patch(i, { name: e.target.value.replace(/[\s/]/g, '').toLowerCase() })}
          />
          <input aria-label="Pedido" placeholder="O que o comando pede" defaultValue={c.prompt} onBlur={(e) => patch(i, { prompt: e.target.value })} />
          <button className="ghost" onClick={() => onChange(commands.filter((_, j) => j !== i))} aria-label="Remover comando">
            <Icon name="trash" />
          </button>
        </div>
      ))}
      <div className="row">
        <button onClick={() => onChange([...commands, { name: '', prompt: '' }])}>Novo comando</button>
      </div>
    </section>
  )
}
