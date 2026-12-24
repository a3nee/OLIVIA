import { useContext, useMemo, useState } from 'react'
import { check, parseQuiz, shuffled, type Question, type Quiz as Parsed, type Verdict } from '../../shared/study.ts'
import { api } from '../api.ts'
import { keepProgress, progressOf, Study } from '../study.ts'
import { Icon } from './Icon.tsx'

const HINT = { escolha: '', varias: 'Pode haver mais do que uma certa.', curta: 'Escreve por palavras tuas.' }

/** Um questionário para estudar, escrito pelo modelo num bloco ```teste: responde-se, corrige-se e explica-se. */
export function Quiz({ source }: { source: string }) {
  const { live } = useContext(Study)
  const quiz = useMemo(() => parseQuiz(source), [source])
  if (live) {
    const ready = source.split('"pergunta"').length - 1
    return <div className="quiz waiting">A preparar o questionário… {ready > 0 && <small>{ready === 1 ? '1 pergunta' : `${ready} perguntas`}</small>}</div>
  }
  if (!quiz) return <div className="quiz waiting">Este questionário veio mal feito. Carrega em «Repetir» para o fazer outra vez.</div>
  return <Run source={source} quiz={quiz} />
}

function Run({ source, quiz }: { source: string; quiz: Parsed }) {
  const { ask, keep } = useContext(Study)
  const all = quiz.perguntas.map((_, i) => i)
  const [saved] = useState(() => (keep ? progressOf(source) : undefined))
  const [given, setGiven] = useState<Record<number, string[]>>(saved?.given ?? {})
  const [verdicts, setVerdicts] = useState<Record<number, Verdict> | undefined>(saved?.verdicts)
  const [score, setScore] = useState(saved?.score)
  /** As perguntas desta volta: todas, ou só as que falharam. */
  const [deck, setDeck] = useState(all)
  const [at, setAt] = useState(() => Math.max(0, all.findIndex((i) => !saved?.given[i]?.length)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Respostas escritas que o modelo não conseguiu corrigir: decide a própria pessoa. */
  const [unsure, setUnsure] = useState<number[]>([])

  const whole = deck.length === all.length
  const answered = (i: number) => Boolean(given[i]?.some((g) => g.trim()))
  const missing = deck.filter((i) => !answered(i)).length

  const give = (i: number, value: string[]) => {
    const next = { ...given, [i]: value }
    setGiven(next)
    // Só se guarda a volta completa: repetir as erradas é treino.
    if (keep && whole) keepProgress(source, { given: next, score })
  }

  const finish = (found: Record<number, Verdict>) => {
    setVerdicts(found)
    setUnsure([])
    if (!whole) return
    const result: [number, number] = [deck.filter((i) => found[i].certa).length, deck.length]
    setScore(result)
    if (keep) keepProgress(source, { given, verdicts: found, score: result })
  }

  const correct = async () => {
    setBusy(true)
    setError('')
    const found: Record<number, Verdict> = {}
    const written: number[] = []
    for (const i of deck) {
      const verdict = check(quiz.perguntas[i], given[i] ?? [])
      if (verdict) found[i] = verdict
      else written.push(i)
    }
    try {
      if (written.length) {
        const grades = await api<Verdict[]>('study/grade', 'POST', {
          items: written.map((i) => ({ pergunta: quiz.perguntas[i].pergunta, esperada: quiz.perguntas[i].certas.join(' ou '), resposta: given[i][0] })),
        })
        written.forEach((i, n) => (found[i] = grades[n]))
      }
      finish(found)
    } catch {
      setError('Não consegui corrigir agora as respostas escritas. Compara-as tu com a esperada.')
      setVerdicts(found)
      setUnsure(written)
    }
    setBusy(false)
  }

  const decide = (i: number, certa: boolean) => {
    const found = { ...verdicts, [i]: { certa } }
    const rest = unsure.filter((x) => x !== i)
    if (rest.length) {
      setVerdicts(found)
      setUnsure(rest)
    } else {
      setError('')
      finish(found)
    }
  }

  const start = (next: number[]) => {
    const kept = { ...given }
    for (const i of next) delete kept[i]
    setGiven(kept)
    setVerdicts(undefined)
    setDeck(next)
    setAt(0)
    if (keep && next.length === all.length) keepProgress(source, { given: {}, score })
  }

  if (verdicts) {
    const wrong = deck.filter((i) => verdicts[i] && !verdicts[i].certa)
    const right = deck.filter((i) => verdicts[i]?.certa)
    const list = wrong.map((i) => `- ${quiz.perguntas[i].pergunta} (respondi: ${given[i]?.join(', ') || 'nada'}; a certa era: ${quiz.perguntas[i].certas.join(', ')})`).join('\n')
    return (
      <section className="quiz" aria-label="Correção do questionário">
        <header className="quiz-score">
          <strong>
            {right.length} <small>de {deck.length}</small>
          </strong>
          <div>
            <b>{unsure.length ? 'Falta decidir' : verdictText(right.length, deck.length)}</b>
            <div className="quiz-bar" aria-hidden="true">
              <i style={{ width: `${(right.length / deck.length) * 100}%` }} />
            </div>
          </div>
        </header>
        {error && <p className="error">{error}</p>}
        {unsure.map((i) => (
          <div key={i} className="quiz-item">
            <h4>{quiz.perguntas[i].pergunta}</h4>
            <p>A tua resposta: {given[i][0]}</p>
            <p>Resposta esperada: {quiz.perguntas[i].certas.join(' ou ')}</p>
            <div className="row">
              <button onClick={() => decide(i, true)}>Acertei</button>
              <button onClick={() => decide(i, false)}>Errei</button>
            </div>
          </div>
        ))}
        {wrong.length > 0 && <h3>{wrong.length === 1 ? 'A que erraste' : `As ${wrong.length} que erraste`}</h3>}
        {wrong.map((i) => (
          <Corrected key={i} number={i + 1} question={quiz.perguntas[i]} given={given[i] ?? []} verdict={verdicts[i]} onAsk={ask && (() => ask(`Não percebi esta pergunta do questionário: «${quiz.perguntas[i].pergunta}». Respondi «${given[i]?.join(', ') || 'nada'}» e a certa é «${quiz.perguntas[i].certas.join(', ')}». Explica-me de outra maneira, com um exemplo.`))} />
        ))}
        {right.length > 0 && (
          <details className="quiz-right">
            <summary>
              {right.length === 1 ? 'A que acertaste' : `As ${right.length} que acertaste`} <Icon name="chevron" />
            </summary>
            {right.map((i) => (
              <Corrected key={i} number={i + 1} question={quiz.perguntas[i]} given={given[i] ?? []} verdict={verdicts[i]} />
            ))}
          </details>
        )}
        <div className="row quiz-next">
          {wrong.length > 0 && (
            <button className="primary" onClick={() => start(wrong)}>
              {wrong.length === 1 ? 'Repetir a que errei' : `Repetir as ${wrong.length} que errei`}
            </button>
          )}
          <button onClick={() => start(all)}>Repetir tudo</button>
          {ask && wrong.length > 0 && (
            <button onClick={() => ask(`Faz-me um questionário novo só sobre o que errei neste, com perguntas diferentes:\n${list}`)}>Questionário novo sobre o que errei</button>
          )}
        </div>
      </section>
    )
  }

  const i = deck[at]
  const q = quiz.perguntas[i]
  const last = at === deck.length - 1
  return (
    <section className="quiz" aria-label={quiz.titulo || 'Questionário'}>
      <header className="quiz-head">
        <b>{whole ? quiz.titulo || 'Questionário' : 'Repetir as que erraste'}</b>
        <small>
          {at + 1} de {deck.length}
        </small>
      </header>
      <nav className="quiz-dots" aria-label="Perguntas">
        {deck.map((n, k) => (
          <button key={n} className={answered(n) ? 'answered' : undefined} aria-current={k === at ? 'step' : undefined} aria-label={`Pergunta ${k + 1}${answered(n) ? ', respondida' : ''}`} onClick={() => setAt(k)} />
        ))}
      </nav>
      <fieldset key={i} disabled={busy}>
        <legend>{q.pergunta}</legend>
        {HINT[q.tipo] && <small className="hint">{HINT[q.tipo]}</small>}
        {q.tipo === 'curta' ? (
          <textarea rows={2} placeholder="A tua resposta…" aria-label="A tua resposta" value={given[i]?.[0] ?? ''} onChange={(e) => give(i, [e.target.value])} />
        ) : (
          <div className="quiz-options" role={q.tipo === 'escolha' ? 'radiogroup' : 'group'} aria-label={q.pergunta}>
            {shuffled(q).map((option) => {
              const on = given[i]?.includes(option) ?? false
              return (
                <button
                  key={option}
                  type="button"
                  role={q.tipo === 'escolha' ? 'radio' : 'checkbox'}
                  aria-checked={on}
                  onClick={() => give(i, q.tipo === 'escolha' ? [option] : on ? given[i].filter((o) => o !== option) : [...(given[i] ?? []), option])}
                >
                  <i aria-hidden="true">{on && <Icon name="check" />}</i>
                  {option}
                </button>
              )
            })}
          </div>
        )}
      </fieldset>
      <div className="row quiz-next">
        <button disabled={at === 0 || busy} onClick={() => setAt(at - 1)}>
          Anterior
        </button>
        <span className="spacer" />
        {last && missing > 0 && <small>{missing === 1 ? 'Falta 1 resposta' : `Faltam ${missing} respostas`}</small>}
        {last ? (
          <button className="primary" disabled={busy || missing === deck.length} onClick={() => void correct()}>
            {busy ? 'A corrigir…' : 'Corrigir'}
          </button>
        ) : (
          <button className={answered(i) ? 'primary' : undefined} onClick={() => setAt(at + 1)}>
            {answered(i) ? 'Seguinte' : 'Saltar'}
          </button>
        )}
      </div>
    </section>
  )
}

const verdictText = (right: number, total: number) =>
  right === total ? 'Tudo certo.' : right / total >= 0.7 ? 'Quase tudo. Vê o que falhou.' : right / total >= 0.5 ? 'Passaste, mas há matéria a rever.' : 'Ainda não está. Vê as explicações e repete.'

/** Uma pergunta corrigida: o que se respondeu, a certa, e porquê. */
function Corrected({ number, question: q, given, verdict, onAsk }: { number: number; question: Question; given: string[]; verdict: Verdict; onAsk?: (() => void) | null }) {
  const answers = given.filter((g) => g.trim())
  const mistakes = q.tipo === 'curta' ? answers : answers.filter((a) => !q.certas.includes(a))
  const forgotten = q.tipo === 'varias' && answers.length > 0 && !verdict.certa ? q.certas.filter((c) => !answers.includes(c)) : []
  return (
    <div className="quiz-item">
      <h4>
        <small>{number}.</small> {q.pergunta}
      </h4>
      {!verdict.certa && (
        <>
          {!answers.length && <p className="quiz-line">Não respondeste.</p>}
          {mistakes.map((a) => {
            const why = q.erradas[a] || verdict.nota
            return (
              <p key={a} className="quiz-line bad">
                <Icon name="x" />
                <span>
                  <small>A tua resposta</small>
                  <b>{a}</b>
                  {why && <em>{why}</em>}
                </span>
              </p>
            )
          })}
          {forgotten.length > 0 && <p className="quiz-line">Faltou escolher: {forgotten.join(', ')}.</p>}
        </>
      )}
      <p className="quiz-line good">
        <Icon name="check" />
        <span>
          <small>{verdict.certa ? 'Acertaste' : q.certas.length > 1 && q.tipo === 'varias' ? 'Respostas certas' : 'Resposta certa'}</small>
          <b>{q.certas.join(q.tipo === 'curta' ? ' ou ' : ', ')}</b>
          {q.porque && <em>{q.porque}</em>}
        </span>
      </p>
      {onAsk && (
        <button className="link" onClick={onAsk}>
          Ainda não percebi
        </button>
      )}
    </div>
  )
}
