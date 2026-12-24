/** Os atalhos da OLIVIA. Os «globais» funcionam em qualquer programa; os outros, só na janela da app. */
export interface ShortcutDef {
  id: string
  label: string
  keys: string
  global: boolean
}

export const SHORTCUTS: readonly ShortcutDef[] = [
  { id: 'nova', label: 'Nova conversa', keys: 'Ctrl+N', global: false },
  { id: 'procurar', label: 'Procurar', keys: 'Ctrl+K', global: false },
  { id: 'barra', label: 'Barra lateral', keys: 'Ctrl+B', global: false },
  { id: 'definicoes', label: 'Definições', keys: 'Ctrl+,', global: false },
  { id: 'paleta', label: 'Paleta de comandos', keys: 'Ctrl+Shift+P', global: false },
  { id: 'janela', label: 'Mostrar ou esconder a OLIVIA', keys: 'Ctrl+Alt+O', global: true },
  { id: 'ouvir', label: 'Falar sem dizer «Olivia»', keys: 'Ctrl+Alt+J', global: true },
  { id: 'rapida', label: 'Perguntar de qualquer lado, numa janela pequena', keys: 'Ctrl+Alt+K', global: true },
  { id: 'ilha', label: 'Abrir a ilha', keys: 'Ctrl+Alt+I', global: true },
  { id: 'selecao', label: 'Traduzir, corrigir ou resumir o texto selecionado noutro programa', keys: 'Ctrl+Alt+L', global: true },
]

/** Uma combinação válida: pelo menos Ctrl ou Alt, e uma tecla (letra, número, vírgula, ponto ou F1–F12). */
export const COMBO = /^(?:(?:Ctrl|Alt|Shift)\+){1,3}(?:[A-Z0-9,.]|F(?:[1-9]|1[0-2]))$/

export function validCombo(combo: string): boolean {
  if (!COMBO.test(combo)) return false
  const parts = combo.split('+')
  return new Set(parts).size === parts.length && (parts.includes('Ctrl') || parts.includes('Alt'))
}

/** A combinação de cada atalho, com as escolhas da pessoa por cima das de origem. */
export function resolveShortcuts(custom: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const s of SHORTCUTS) {
    const wanted = custom?.[s.id]
    out[s.id] = typeof wanted === 'string' && validCombo(wanted) ? wanted : s.keys
  }
  return out
}

/** O que a tecla carregada diz, no mesmo formato («Ctrl+Shift+P»); null se for só um modificador. */
export function comboOf(e: { key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  const key = e.key.length === 1 ? e.key.toUpperCase() : /^F\d+$/.test(e.key) ? e.key : ''
  if (!key) return null
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+')
}

/** Para o Electron: «Ctrl+Alt+O» → «Control+Alt+O». */
export const accelerator = (combo: string) => combo.replace(/^Ctrl|(?<=\+)Ctrl/g, 'Control')
