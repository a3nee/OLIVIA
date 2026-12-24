/** Como se veem as atividades na ilha: uma linha quando estão a contar, com os botões ao passar o rato. */
import { breathStep, lap, phaseLength, phaseName, ROUNDS, running, skip, timeOf, toggle, type Activity } from './activity.ts'
import { clock } from './islandParts.tsx'

export function Ring({ progress }: { progress: number }) {
  const length = 2 * Math.PI * 26
  return (
    <svg viewBox="0 0 64 64" className="card-ring" aria-hidden="true">
      <circle cx="32" cy="32" r="26" className="track" />
      <circle cx="32" cy="32" r="26" className="bar" strokeDasharray={length} strokeDashoffset={length * (1 - progress)} />
    </svg>
  )
}

/** Com décimos, para o cronómetro. */
export const precise = (ms: number) => {
  const whole = Math.floor(ms / 1000)
  return `${clock(whole * 1000)},${Math.floor((ms % 1000) / 100)}`
}

interface Props {
  activity: Activity
  now: number
  set: (next: Activity | null) => void
}

export function ActivityView({ activity: a, now, set }: Props) {
  if (a.kind === 'respirar')
    return (
      <div className="isle-breathe">
        <div className="isle-lung">
          <i />
          <i />
          <p key={breathStep(a, now)}>{breathStep(a, now)}</p>
        </div>
        <button onClick={() => set(null)}>Terminar</button>
      </div>
    )
  const on = running(a)
  const time = timeOf(a, now)
  return (
    <div className={`card-timer isle-activity ${on ? '' : 'paused'}`}>
      {a.kind === 'foco' ? <Ring progress={time / phaseLength(a)} /> : <Ring progress={(time % 60_000) / 60_000} />}
      <span>
        {a.kind === 'foco' ? phaseName(a) : 'Cronómetro'}
        {a.kind === 'foco' && (
          <em className="isle-rounds" role="img" aria-label={`Volta ${a.round}`}>
            {Array.from({ length: ROUNDS }, (_, i) => (
              <i key={i} className={i <= (a.round - 1) % ROUNDS ? 'on' : ''} />
            ))}
          </em>
        )}
        {a.kind === 'cronometro' && a.laps.length > 0 && (
          <small>
            Volta {a.laps.length}: {precise(a.laps.at(-1)! - (a.laps.at(-2) ?? 0))}
          </small>
        )}
      </span>
      <strong>{a.kind === 'foco' ? clock(time) : precise(time)}</strong>
      <div className="card-timer-actions">
        <button onClick={() => set(toggle(a, Date.now()))}>{on ? 'Pausar' : 'Continuar'}</button>
        {a.kind === 'foco' ? <button onClick={() => set(skip(a, Date.now()))}>Saltar</button> : on && <button onClick={() => set(lap(a, Date.now()))}>Volta</button>}
        <button onClick={() => set(null)}>Parar</button>
      </div>
    </div>
  )
}
