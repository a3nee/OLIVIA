export interface Card {
  front: string
  back: string
}

/** Uma linha por cartão, «pergunta :: resposta». Linhas sem «::» são ignoradas. */
export function parseCards(source: string): Card[] {
  return source
    .split('\n')
    .map((line) => line.split('::').map((s) => s.trim()))
    .filter((parts) => parts.length >= 2 && parts[0] && parts[1])
    .map(([front, ...rest]) => ({ front, back: rest.join(' :: ') }))
}
