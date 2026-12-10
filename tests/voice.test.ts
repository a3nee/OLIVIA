import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSegmenter } from '../src/segmenter.ts'
import { isDismissal, matchWake } from '../src/wake.ts'

test('só responde quando é chamada pelo nome', () => {
  assert.equal(matchWake('Olivia, que horas são?'), 'que horas são?')
  assert.equal(matchWake(' Olá Olívia! Abre a agenda.'), 'Abre a agenda.')
  assert.equal(matchWake('O Lívia, escreve um poema'), 'escreve um poema')
  assert.equal(matchWake('Olivia.'), '')
  assert.equal(matchWake('Ontem falei com a Olivia'), null)
  assert.equal(matchWake('Oliveiras ao sol'), null)
  assert.ok(isDismissal('Esquece.'))
  assert.ok(!isDismissal('para que serve isto?'))
})

test('corta uma frase depois do silêncio e ignora estalidos', () => {
  const phrases: number[] = []
  const segmenter = createSegmenter((audio) => phrases.push(audio.length / 16_000))
  const feed = (seconds: number, level: number) => {
    for (let i = 0; i < seconds * 100; i++) segmenter.push(new Float32Array(160).fill(level))
  }
  feed(1, 0.001)
  feed(0.1, 0.2) // estalido
  feed(1, 0.001)
  assert.equal(phrases.length, 0)
  feed(1.5, 0.2)
  feed(1, 0.001)
  assert.equal(phrases.length, 1)
  assert.ok(phrases[0] > 2 && phrases[0] < 3, String(phrases[0]))
})
