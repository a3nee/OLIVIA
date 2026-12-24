import { useEffect, useState } from 'react'

/** As escolhas da ilha. Como o tema, são preferências deste ecrã e ficam no browser. */
export const ISLAND_OPTIONS = [
  {
    key: 'repouso',
    label: 'Quando não há nada para mostrar',
    options: [
      { id: 'topo', label: 'Aparece ao encostar o rato ao topo' },
      { id: 'sempre', label: 'Sempre à vista' },
      { id: 'nunca', label: 'Escondida' },
    ],
  },
  {
    key: 'forma',
    label: 'Forma',
    options: [
      { id: 'solta', label: 'Solta' },
      { id: 'encostada', label: 'Encostada ao topo' },
    ],
  },
  {
    key: 'fundo',
    label: 'Fundo',
    options: [
      { id: 'preto', label: 'Preto' },
      { id: 'translucido', label: 'Translúcido' },
      { id: 'claro', label: 'Claro' },
      { id: 'cor', label: 'Cor' },
    ],
  },
  {
    key: 'tamanho',
    label: 'Tamanho',
    options: [
      { id: 'pequena', label: 'Pequena' },
      { id: 'normal', label: 'Normal' },
      { id: 'grande', label: 'Grande' },
    ],
  },
  {
    key: 'posicao',
    label: 'Posição',
    options: [
      { id: 'esquerda', label: 'Esquerda' },
      { id: 'centro', label: 'Centro' },
      { id: 'direita', label: 'Direita' },
    ],
  },
  {
    key: 'duracao',
    label: 'Tempo dos cartões',
    options: [
      { id: 'curto', label: 'Curto' },
      { id: 'normal', label: 'Normal' },
      { id: 'longo', label: 'Longo' },
    ],
  },
  {
    key: 'som',
    label: 'Som',
    options: [
      { id: 'sino', label: 'Sino' },
      { id: 'suave', label: 'Suave' },
      { id: 'nenhum', label: 'Sem som' },
    ],
  },
] as const

type Option = (typeof ISLAND_OPTIONS)[number]
export type IslandConfig = { [O in Option as O['key']]: O['options'][number]['id'] }

export const ISLAND_DEFAULTS: IslandConfig = { repouso: 'topo', forma: 'solta', fundo: 'preto', tamanho: 'normal', posicao: 'centro', duracao: 'normal', som: 'sino' }

/** Quanto se multiplica o tempo de cada cartão, e o tamanho de tudo. */
export const DURATION = { curto: 0.6, normal: 1, longo: 2 }
export const ZOOM = { pequena: 0.88, normal: 1, grande: 1.15 }

/** Aceita só escolhas que existem; o resto volta ao que é de origem. */
export function cleanConfig(saved: unknown): IslandConfig {
  const from = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>
  const out: Record<string, string> = { ...ISLAND_DEFAULTS }
  for (const o of ISLAND_OPTIONS) if (o.options.some((x) => x.id === from[o.key])) out[o.key] = from[o.key] as string
  return out as IslandConfig
}

export function getIslandConfig(): IslandConfig {
  try {
    return cleanConfig(JSON.parse(localStorage.getItem('ilha') ?? '{}'))
  } catch {
    return ISLAND_DEFAULTS
  }
}

/** As escolhas e como mudá-las. A ilha e as Definições são janelas diferentes: cada uma segue as mudanças da outra. */
export function useIslandConfig() {
  const [config, setConfig] = useState(getIslandConfig)
  useEffect(() => {
    const read = () => setConfig(getIslandConfig())
    window.addEventListener('storage', read)
    return () => window.removeEventListener('storage', read)
  }, [])
  const set = (key: string, id: string) => {
    const next = cleanConfig({ ...getIslandConfig(), [key]: id })
    localStorage.setItem('ilha', JSON.stringify(next))
    setConfig(next)
  }
  return [config, set] as const
}
