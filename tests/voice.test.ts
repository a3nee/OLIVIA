import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { azureSpeech, split } from '../server/tts.ts'
import { pronounceable, speakable } from '../src/speakable.ts'
import { createSpeaker, sentenceEnd, stopSpeaking } from '../src/speech.ts'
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


test('prepara o texto para ser dito e protege a chave do Azure', async () => {
  const said = speakable('## Resumo\n- **Hoje** estão 20 °C 😀\n- Vê [aqui](http://x.pt)\n| a | b |\n|---|---|\n| 1 | 2 |\n')
  assert.match(said, /^Resumo\./)
  assert.match(said, /20 graus/)
  assert.match(said, /A tabela está no ecrã/)
  assert.ok(!/[*#|]|http|😀/.test(said), said)
  await assert.rejects(azureSpeech('olá', { key: 'k', region: 'mau.sitio/x?' }), /Região/)
})

test('a pronúncia mantém a pontuação e não parte os números', async () => {
  process.env.OLIVIA_DATA ??= join(tmpdir(), 'olivia-test-voz')
  const { phonemize, wav } = await import('../server/piper.ts')
  const said = await phonemize('Olá, são 3,5 graus. Está bem?')
  assert.match(said, /^\S+, .*\. .*\?$/)
  assert.equal(said.match(/,/g)!.length, 1)
  assert.equal(wav([new Float32Array(10)], 22050).length, 64)
})

test('diz horas, datas e preços como se fala', () => {
  assert.equal(pronounceable('Às 15:30 ou às 1h, dia 10/12/2026.'), 'Às 15 e 30 ou às uma hora, dia 10 de dezembro de 2026.')
  assert.equal(pronounceable('Custa 3,50 € ao Dr. Silva, 1.º andar.'), 'Custa 3 euros e 50 ao doutor Silva, primeiro andar.')
  assert.equal(pronounceable('Demora 10-15 min, ~20 °C, 1.500 pessoas.'), 'Demora 10 a 15 minutos, cerca de 20 graus, 1.500 pessoas.')
})

test('só fala frases que já estão completas', () => {
  const upTo = (text: string) => text.slice(0, sentenceEnd(text))
  assert.equal(upTo('Olá. Estão 3.5 graus'), 'Olá.')
  assert.equal(upTo('Fala com o Dr. Sil'), '')
  assert.equal(upTo('Vê isto.\n```js\na. b'), 'Vê isto.\n')
})

/** Um browser a fingir: regista o que é pedido ao servidor de voz. */
function fakeAudio() {
  const asked: string[] = []
  Object.assign(globalThis, {
    speechSynthesis: { cancel() {}, getVoices: () => [] },
    fetch: async (_: string, { body }: { body: string }) => (asked.push(JSON.parse(body).text), { ok: true, blob: async () => new Blob() }),
    Audio: class {
      onended = () => {}
      play = async () => void setImmediate(() => this.onended())
      pause() {}
    },
  })
  return asked
}

test('começa a falar antes de a resposta acabar, sem repetir nada', async () => {
  const asked = fakeAudio()
  let ended = () => {}
  const done = new Promise<void>((resolve) => (ended = resolve))
  const speaker = createSpeaker(ended)
  speaker.add('Claro. Hoje estão')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(asked, ['Claro.'])
  speaker.end('Claro. Hoje estão 14 graus. Leva casaco.<memoria>gosta de frio</memoria>')
  await done
  assert.equal(asked.join(' '), 'Claro. Hoje estão 14 graus. Leva casaco.')
})

test('uma resposta longa é cortada, e calar acaba logo', async () => {
  const asked = fakeAudio()
  await new Promise<void>((resolve) => createSpeaker(resolve, undefined, 40).end('Uma frase para ler. '.repeat(20)))
  assert.match(asked.join(' '), /O resto está no ecrã\.$/)
  assert.ok(asked.join(' ').length < 120)
  let ended = false
  createSpeaker(() => (ended = true)).add('Uma. ')
  stopSpeaking()
  assert.ok(ended)
})
