import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanArea, overIsland } from '../shared/islandArea.ts'
import { advance, BREATH, breathStep, lap, phaseLength, phaseName, skip, start, timeOf, toggle, type Activity } from '../src/activity.ts'
import { cleanConfig, ISLAND_DEFAULTS } from '../src/islandConfig.ts'

const MIN = 60_000
type Focus = Extract<Activity, { kind: 'foco' }>

test('foco: passa sozinho à pausa e à volta seguinte, e a quarta pausa é maior', () => {
  let a = start('foco', 0, 25) as Focus
  assert.equal(advance(a, 25 * MIN - 1), a, 'antes do fim nada muda')
  a = advance(a, 25 * MIN) as Focus
  assert.deepEqual([a.phase, a.round, phaseLength(a)], ['pausa', 1, 5 * MIN])
  a = advance(a, 30 * MIN) as Focus
  assert.deepEqual([a.phase, a.round, timeOf(a, 30 * MIN)], ['foco', 2, 25 * MIN])
  a = skip({ ...a, round: 4 }, 0) as Focus
  assert.deepEqual([phaseName(a), phaseLength(a)], ['Pausa grande', 15 * MIN])
})

test('foco: em pausa o tempo não anda nem muda de fase', () => {
  const paused = toggle(start('foco', 0, 10), 4 * MIN)
  assert.equal(timeOf(paused, 60 * MIN), 6 * MIN)
  assert.equal(advance(paused, 60 * MIN), paused)
  assert.equal(timeOf(toggle(paused, 60 * MIN), 61 * MIN), 5 * MIN)
})

test('foco: minutos sem sentido ficam entre 1 e 180', () => {
  const minutes = (n: number) => (start('foco', 0, n) as Focus).minutes
  assert.deepEqual([minutes(NaN), minutes(-3), minutes(999)], [25, 1, 180])
})

test('cronómetro: para, continua e guarda voltas', () => {
  let a = toggle(start('cronometro', 0), 1000)
  assert.equal(timeOf(a, 9000), 1000)
  a = lap(toggle(a, 9000), 9500)
  assert.equal(timeOf(a, 10_000), 2000)
  assert.deepEqual(a.kind === 'cronometro' && a.laps, [1500])
})

test('respirar: segue o ciclo e acaba numa respiração inteira', () => {
  const a = start('respirar', 0, 1) as Extract<Activity, { kind: 'respirar' }>
  assert.deepEqual([breathStep(a, 0), breathStep(a, 5000), breathStep(a, 9000), breathStep(a, BREATH)], ['Inspira', 'Segura', 'Expira', 'Inspira'])
  assert.equal(a.endsAt % BREATH, 0)
  assert.equal(advance(a, a.endsAt), null)
})

test('escolhas da ilha: o que não existe volta ao que é de origem', () => {
  assert.deepEqual(cleanConfig(null), ISLAND_DEFAULTS)
  assert.deepEqual(cleanConfig({ fundo: 'claro', forma: 'triângulo', outra: 1 }), { ...ISLAND_DEFAULTS, fundo: 'claro' })
})

test('ilha: apanha o rato só quando ele está em cima dela', () => {
  const area = { x: 150, y: 10, width: 560, height: 208 }
  const corner = { x: 530, y: 0 }
  // A cruz do resumo do dia.
  assert.equal(overIsland({ x: 1208, y: 38 }, corner, area, 1, false), true)
  assert.equal(overIsland({ x: 600, y: 38 }, corner, area, 1, false), false)
  assert.equal(overIsland({ x: 1208, y: 300 }, corner, area, 1, false), false)
  // Por cima dela só conta para quem já lá estava (a arrastar para cima).
  assert.equal(overIsland({ x: 1208, y: 3 }, corner, area, 1, false), false)
  assert.equal(overIsland({ x: 1208, y: 3 }, corner, area, 1, true), true)
  // Um ecrã à esquerda do principal, e a página ampliada.
  assert.equal(overIsland({ x: -800, y: 250 }, { x: -1390, y: 0 }, area, 1.25, false), true)
  assert.equal(cleanArea({ x: 1, y: 2, width: NaN, height: 4 }), null)
  assert.equal(cleanArea(null), null)
})
