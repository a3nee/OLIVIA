import { createContext, useContext, useState } from 'react'

/** Envia as respostas; null quando o questionário já não está ativo. */
export const Answer = createContext<((text: string) => void) | null>(null)

interface Question {
  pergunta: string
  opcoes: string[]
  varias?: boolean
}

function parse(source: string): Question[] | null {
  try {
    const list = JSON.parse(source)
    const valid = Array.isArray(list) && list.every((q) => typeof q?.pergunta === 'string' && Array.isArray(q.opcoes))
    return valid && list.length ? list : null
  } catch {
    return null
  }
}

/** Perguntas com opções clicáveis, escritas pelo modelo num bloco ```perguntas. */
export function Questions({ source }: { source: string }) {
  const answer = useContext(Answer)
  const [chosen, setChosen] = useState<Record<number, string[]>>({})
  const [other, setOther] = useState<Record<number, string>>({})
  const questions = parse(source)
  // Enquanto a resposta chega, o bloco ainda está incompleto.
  if (!questions) return <div className="questions">A preparar perguntas…</div>

  const answers = questions.map((_, i) => [...(chosen[i] ?? []), ...(other[i]?.trim() ? [other[i].trim()] : [])])
  const pick = (i: number, option: string, many?: boolean) => {
    const current = chosen[i] ?? []
    const next = current.includes(option) ? current.filter((o) => o !== option) : many ? [...current, option] : [option]
    setChosen({ ...chosen, [i]: next })
    if (!many) setOther({ ...other, [i]: '' })
  }

  return (
    <div className="questions">
      {questions.map((q, i) => (
        <fieldset key={i} disabled={!answer}>
          <legend>{q.pergunta}</legend>
          <div className="options">
            {q.opcoes.map((option) => (
              <button key={option} type="button" aria-pressed={chosen[i]?.includes(option) ?? false} onClick={() => pick(i, String(option), q.varias)}>
                {option}
              </button>
            ))}
          </div>
          <input
            placeholder="Outra resposta…"
            value={other[i] ?? ''}
            onChange={(e) => {
              setOther({ ...other, [i]: e.target.value })
              if (!q.varias) setChosen({ ...chosen, [i]: [] })
            }}
          />
        </fieldset>
      ))}
      {answer && (
        <button
          className="primary"
          disabled={answers.every((a) => !a.length)}
          onClick={() =>
            answer(questions.map((q, i) => `${q.pergunta} ${answers[i].join(', ') || '(decide tu)'}`).join('\n'))
          }
        >
          Enviar respostas
        </button>
      )}
    </div>
  )
}
