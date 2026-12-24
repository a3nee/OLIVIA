import { transition } from './transition.ts'

/** A cor de destaque. Como o tema, é uma preferência deste ecrã. */
export const ACCENTS = [
  { id: 'azeitona', label: 'Azeitona' },
  { id: 'mar', label: 'Mar' },
  { id: 'coral', label: 'Coral' },
  { id: 'neutro', label: 'Preto e branco' },
] as const
export type Accent = (typeof ACCENTS)[number]['id']

export const getAccent = (): Accent => ACCENTS.find((a) => a.id === localStorage.getItem('accent'))?.id ?? 'azeitona'

export function applyAccent() {
  document.documentElement.dataset.accent = getAccent()
}

export function setAccent(accent: Accent) {
  localStorage.setItem('accent', accent)
  transition(applyAccent)
}
