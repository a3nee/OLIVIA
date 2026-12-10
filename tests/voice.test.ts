import assert from 'node:assert/strict'
import { test } from 'node:test'
import { split } from '../server/tts.ts'
import { createSegmenter } from '../src/segmenter.ts'
import { isDismissal, matchWake, seemsUnfinished } from '../src/wake.ts'

test('só responde quando é chamada pelo nome', () => {
  assert.equal(matchWake('Olivia, que horas são?'), 'que horas são?')
  assert.equal(matchWake(' Olá Olívia! Abre a agenda.'), 'Abre a agenda.')
  assert.equal(matchWake('O Lívia, escreve um poema'), 'escreve um poema')
  assert.equal(matchWake('Olivia.'), '')
  assert.equal(matchWake('Bolívia, que horas são?'), 'que horas são?')
  assert.equal(matchWake('Oliva que dia é hoje'), 'que dia é hoje')
  assert.equal(matchWake('A Lívia, ajuda-me'), 'ajuda-me')
  assert.equal(matchWake('O que é isso?'), null)
  assert.equal(matchWake('O livro está na mesa'), null)
  assert.equal(matchWake('Ontem falei com a Olivia'), null)
  assert.equal(matchWake('Oliveiras ao sol'), null)
  assert.ok(isDismissal('Esquece.'))
  assert.ok(!isDismissal('para que serve isto?'))
})

test('corta uma frase quando há voz, e ignora barulhos e silêncio', () => {
  const phrases: number[] = []
  const segmenter = createSegmenter((audio) => phrases.push(audio.length / 16_000))
  const feed = (seconds: number, level: number, speech: number) => {
    for (let i = 0; i < seconds * 100; i++) segmenter.push(new Float32Array(160).fill(level), speech)
  }
  feed(2, 0.3, 0.1) // barulho alto que não é voz
  feed(0.1, 0.2, 0.9) // estalido
  feed(1, 0.001, 0)
  feed(1, 0.002, 0.9) // voz longe demais
  feed(1, 0.001, 0)
  assert.equal(phrases.length, 0)
  feed(1.5, 0.1, 0.9)
  feed(2, 0.001, 0)
  assert.equal(phrases.length, 1)
  assert.ok(phrases[0] > 3 && phrases[0] < 4.2, String(phrases[0]))
})

test('parte o texto a ler em pedaços curtos, sem perder nada', () => {
  const parts = split('Uma frase. '.repeat(60) + '\nFim')
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 200))
  assert.equal(parts.join(' ').match(/frase/g)?.length, 60)
  assert.ok(parts.at(-1)!.endsWith('Fim'))
})

test('não dá a fala por acabada numa pausa, e espera mais se a frase vai a meio', () => {
  assert.ok(seemsUnfinished('Olivia, pesquisa sobre tubarões no.'))
  assert.ok(seemsUnfinished('Pesquisa sobre tubarões e'))
  assert.ok(seemsUnfinished('Olha,'))
  assert.ok(!seemsUnfinished('Olivia, que horas são?'))
  assert.ok(!seemsUnfinished('Diz-me alguma coisa sobre tubarões.'))

  for (const [unfinished, gap, expected] of [
    [false, 1.4, 1], // pausa para respirar: é a mesma frase
    [false, 2.4, 2],
    [true, 2.4, 1],
  ] as const) {
    let phrases = 0
    const segmenter = createSegmenter<void>(
      () => phrases++,
      (_, verdict) => verdict(unfinished),
    )
    const feed = (seconds: number, speech: number) => {
      for (let i = 0; i < Math.round(seconds * 100); i++) segmenter.push(new Float32Array(160).fill(speech ? 0.1 : 0.001), speech)
    }
    feed(1, 0.9)
    feed(gap, 0)
    feed(1, 0.9)
    feed(4, 0)
    assert.equal(phrases, expected, `${unfinished} ${gap}`)
  }
})

