import { applyAccent } from './accent.ts'
import { transition } from './transition.ts'

/** Tema claro, escuro ou o do Windows. É uma preferência deste ecrã, por isso fica no browser. */
export type Theme = 'sistema' | 'escuro' | 'claro'

const light = window.matchMedia('(prefers-color-scheme: light)')

export const getTheme = (): Theme => {
  const saved = localStorage.getItem('theme')
  return saved === 'claro' || saved === 'escuro' ? saved : 'sistema'
}

function apply() {
  const theme = getTheme()
  const isLight = theme === 'claro' || (theme === 'sistema' && light.matches)
  document.documentElement.dataset.theme = isLight ? 'light' : 'dark'
  // Os botões da janela do Windows são desenhados fora da página.
  window.olivia?.theme?.(isLight)
}

export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  transition(apply)
}

export function startTheme() {
  apply()
  applyAccent()
  // As outras janelas (a rápida, a ilha) acompanham a mudança.
  window.addEventListener('storage', () => (apply(), applyAccent()))
  light.addEventListener('change', apply)
}
