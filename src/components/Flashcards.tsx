import { useContext, useState } from 'react'
import { parseCards, type Card } from '../../shared/study.ts'
import { keepProgress, Study } from '../study.ts'

/** Cartões de estudo: vira-se o cartão, diz-se se se soube, e repetem-se os que falharam. */
export function Flashcards({ source }: { source: string }) {
  const all = parseCards(source)
  const { ask, keep, live } = useContext(Study)
  const [deck, setDeck] = useState(all)
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const [missed, setMissed] = useState<Card[]>([])
  const [knew, setKnew] = useState(0)
  if (live) return <div className="quiz waiting">A preparar os cartões… {all.length > 0 && <small>{all.length}</small>}</div>
  if (!all.length) return null

  const answer = (right: boolean) => {
    if (right) setKnew((n) => n + 1)
    else setMissed((m) => [...m, deck[at]])
    setShown(false)
    // Só conta a volta completa: repetir os que falharam é treino.
    if (keep && at + 1 === deck.length && deck.length === all.length) keepProgress(source, { given: {}, score: [knew + (right ? 1 : 0), deck.length] })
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
          {missed.length > 0 && <button className="primary" onClick={() => again(missed)}>{missed.length === 1 ? 'Repetir o que falhei' : `Repetir os ${missed.length} que falhei`}</button>}
          <button onClick={() => again(all)}>Recomeçar tudo</button>
          {ask && missed.length > 0 && (
            <button onClick={() => ask(`Explica-me, com exemplos, o que falhei nos cartões:\n${missed.map((c) => `- ${c.front} (${c.back})`).join('\n')}`)}>Explica-me o que falhei</button>
          )}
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
