import { flushSync } from 'react-dom'

/** Muda de ecrã com uma passagem suave (ver «Passagens» em polish.css). Sem ela, muda na mesma. */
export function transition(change: () => void) {
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const passage = document.startViewTransition(() => flushSync(change))
  // Uma passagem interrompida por outra não é um erro.
  passage.ready.catch(() => {})
  passage.finished.catch(() => {})
}
