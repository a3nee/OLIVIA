export const SIMBOLOS: string[]
export function definirAbertas(texto: string): void
export function definirTabelas(tabelas: Record<'pronunciadas' | 'brpt' | 'trema' | 'ao90' | 'acentos', string>): void
export function fichas(texto: string): { ids: number[]; acento: number[] } | null
