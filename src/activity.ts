/** As atividades que vivem na ilha: foco com pausas, cronómetro e respiração. */
export type Activity =
  /** «paused» é o tempo que faltava quando parou; null enquanto conta. */
  | { kind: 'foco'; phase: 'foco' | 'pausa'; round: number; minutes: number; endsAt: number; paused: number | null }
  /** «before» é o tempo já contado antes da última vez que arrancou. */
  | { kind: 'cronometro'; since: number | null; before: number; laps: number[] }
  | { kind: 'respirar'; from: number; endsAt: number }

const MIN = 60_000
/** De quatro em quatro voltas a pausa é maior. */
export const ROUNDS = 4
/** Inspirar 4 s, segurar 4 s, expirar 6 s. */
export const BREATH = 14_000

export function start(kind: Activity['kind'], now: number, minutes = 0): Activity {
  if (kind === 'cronometro') return { kind, since: now, before: 0, laps: [] }
  if (kind === 'respirar') return { kind, from: now, endsAt: now + BREATH * Math.max(1, Math.round(((minutes || 1) * MIN) / BREATH)) }
  const m = Math.min(180, Math.max(1, Math.round(minutes) || 25))
  return { kind, phase: 'foco', round: 1, minutes: m, endsAt: now + m * MIN, paused: null }
}

/** Quanto dura a fase, em ms: a pausa é um quinto do foco, ou três quintos ao fim de quatro voltas. */
export function phaseLength(a: Extract<Activity, { kind: 'foco' }>) {
  if (a.phase === 'foco') return a.minutes * MIN
  return Math.max(1, Math.round((a.minutes * (a.round % ROUNDS === 0 ? 3 : 1)) / 5)) * MIN
}

/** O que falta (foco, respirar) ou o que já passou (cronómetro). */
export function timeOf(a: Activity, now: number) {
  if (a.kind === 'cronometro') return a.before + (a.since === null ? 0 : now - a.since)
  if (a.kind === 'foco' && a.paused !== null) return a.paused
  return Math.max(0, a.endsAt - now)
}

export const running = (a: Activity) => (a.kind === 'cronometro' ? a.since !== null : a.kind === 'foco' ? a.paused === null : true)

/** Parar ou continuar. */
export function toggle(a: Activity, now: number): Activity {
  if (a.kind === 'cronometro') return a.since === null ? { ...a, since: now } : { ...a, since: null, before: timeOf(a, now) }
  if (a.kind === 'foco') return a.paused === null ? { ...a, paused: timeOf(a, now) } : { ...a, paused: null, endsAt: now + a.paused }
  return a
}

/** Passa do foco à pausa, ou da pausa à volta seguinte. */
export function skip(a: Activity, now: number): Activity {
  if (a.kind !== 'foco') return a
  const next = a.phase === 'foco' ? { ...a, phase: 'pausa' as const } : { ...a, phase: 'foco' as const, round: a.round + 1 }
  return { ...next, paused: null, endsAt: now + phaseLength(next) }
}

export const lap = (a: Activity, now: number): Activity => (a.kind === 'cronometro' ? { ...a, laps: [...a.laps, timeOf(a, now)].slice(-20) } : a)

/** O que muda por passar o tempo: a fase seguinte, ou null quando acabou. Devolve o mesmo objeto se nada mudou. */
export function advance(a: Activity, now: number): Activity | null {
  if (a.kind === 'cronometro' || !running(a) || a.endsAt > now) return a
  return a.kind === 'respirar' ? null : skip(a, now)
}

export function breathStep(a: Extract<Activity, { kind: 'respirar' }>, now: number) {
  const t = (now - a.from) % BREATH
  return t < 4000 ? 'Inspira' : t < 8000 ? 'Segura' : 'Expira'
}

export const phaseName = (a: Extract<Activity, { kind: 'foco' }>) => (a.phase === 'foco' ? 'Foco' : a.round % ROUNDS === 0 ? 'Pausa grande' : 'Pausa')
