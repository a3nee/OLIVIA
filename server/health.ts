/** O estado de cada fornecedor ligado: vê-se de uma vez o que está pronto e o que não está. */
import type { Health } from '../shared/types.ts'
import { getSettings } from './config.ts'
import { findCli } from './providers/process.ts'
import { limitsIn, usage } from './usage.ts'

const CLI = { 'claude-cli': 'claude', 'codex-cli': 'codex', 'antigravity-cli': 'agy' } as const

export async function health(): Promise<Health[]> {
  const settings = getSettings()
  const readings = await usage().catch(() => [])
  const limits = limitsIn(readings, 90)
  return Promise.all(
    settings.providers
      .filter((p) => p.enabled)
      .map(async (p): Promise<Health> => {
        const base = { id: p.id, name: p.name }
        if (p.kind !== 'openai') {
          if (!findCli(CLI[p.kind])) return { ...base, state: 'down', note: 'O programa não está instalado.' }
          const reading = readings.find((r) => r.id === p.id)
          if (reading?.error) return { ...base, state: 'warn', note: reading.error.slice(0, 160) }
          const near = limits.get(p.id)
          if (near) return { ...base, state: 'warn', note: `Já gastaste ${near.percent}% do limite.` }
          return { ...base, state: 'ok', note: 'Pronto.' }
        }
        // Modelos locais não têm chave: vê-se se respondem.
        if (!p.hasKey && /127\.0\.0\.1|localhost/.test(p.baseUrl ?? '')) {
          try {
            const r = await fetch(`${p.baseUrl}/models`, { signal: AbortSignal.timeout(1500) })
            return r.ok ? { ...base, state: 'ok', note: 'Pronto.' } : { ...base, state: 'down', note: `Respondeu ${r.status}.` }
          } catch {
            return { ...base, state: 'down', note: 'Não está a correr neste PC.' }
          }
        }
        return p.hasKey ? { ...base, state: 'ok', note: 'Chave guardada.' } : { ...base, state: 'down', note: 'Falta a chave.' }
      }),
  )
}
