import { useState } from 'react'
import { parseCards, type Card } from '../cards.ts'

/** Cartões de estudo: vira-se o cartão, diz-se se se soube, e repetem-se os que falharam. */
export function Flashcards({ source }: { source: string }) {
  const all = parseCards(source)
  const [deck, setDeck] = useState(all)
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const [missed, setMissed] = useState<Card[]>([])
  const [knew, setKnew] = useState(0)
  if (!all.length) return null

  const answer = (right: boolean) => {
    if (right) setKnew((n) => n + 1)
    else setMissed((m) => [...m, deck[at]])
    setShown(false)
    setAt((i) => i + 1)
  }
  const again = (cards: Card[]) => {
    setDeck(cards)
    setAt(0)
    setMissed([])
    setKnew(0)
    setShown(false)
  }

  if (at >= deck.length) {
    return (
      <div className="flashcards done" role="group" aria-label="Cartões de estudo">
        <strong>
          Soubeste {knew} de {deck.length}
        </strong>
        <div className="row">
          {missed.length > 0 && <button className="primary" onClick={() => again(missed)}>Repetir as {missed.length} que falhei</button>}
          <button onClick={() => again(all)}>Recomeçar tudo</button>
        </div>
      </div>
    )
  }

  const card = deck[at]
  return (
    <div className="flashcards" role="group" aria-label="Cartões de estudo">
      <small>
        {at + 1} / {deck.length}
      </small>
      <button className={shown ? 'face back' : 'face'} onClick={() => setShown(!shown)} aria-label={shown ? 'Ver a pergunta' : 'Ver a resposta'}>
        {shown ? card.back : card.front}
      </button>
      {shown ? (
        <div className="row">
          <button className="primary" onClick={() => answer(true)}>Soube</button>
          <button onClick={() => answer(false)}>Ainda não</button>
        </div>
      ) : (
        <small className="hint">Toca no cartão para ver a resposta.</small>
      )}
    </div>
  )
}
