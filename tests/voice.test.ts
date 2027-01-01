import { clean, european, normalize, pieces, tidy } from '../shared/hearing.ts'
import { agreement, createLive, findCut, voiced } from '../src/live.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { azureSpeech, split } from '../server/tts.ts'
import { pronounceable, speakable } from '../src/speakable.ts'
import { createSpeaker, sentenceEnd, stopSpeaking } from '../src/speech.ts'
import { follow, mouthFor, mouthPath, REST } from '../src/mouth.ts'
import { createSegmenter } from '../src/segmenter.ts'
import { corrections } from '../src/vocabulary.ts'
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
    fetch: async (_: string, { body }: { body: string }) => (asked.push(JSON.parse(body).text), { ok: true, headers: new Headers(), blob: async () => new Blob() }),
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

// Ditado ao vivo: blocos de 512 amostras, ~31 por segundo.
const sound = (seconds: number, amplitude: number) =>
  Array.from({ length: Math.round((seconds * 16_000) / 512) }, () => new Float32Array(512).fill(amplitude))

test('o ditado fecha o texto nas pausas e não corta a meio da fala', () => {
  assert.equal(findCut(sound(6, 0.2)), 0)
  assert.equal(findCut([...sound(1, 0.2), ...sound(0.6, 0)]), 0)
  const cut = findCut([...sound(4, 0.2), ...sound(0.8, 0), ...sound(2, 0.2)])
  assert.ok(cut > sound(4, 0.2).length && cut < sound(4.8, 0).length, String(cut))
  // Sem pausas nenhumas, corta antes dos 30 s do Whisper.
  const long = findCut(sound(32, 0.2))
  assert.ok(long > sound(19, 0).length && long < sound(25, 0).length, String(long))
})

test('o ditado mostra texto antes de a pessoa acabar e fica com a versão final', async () => {
  const shown: string[] = []
  let calls = 0
  const live = createLive(async () => `t${++calls}`, (text) => shown.push(text))
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  for (const f of sound(1, 0.2)) live.push(f)
  await settle()
  assert.ok(shown.length > 0)
  for (const f of [...sound(3, 0.2), ...sound(0.8, 0), ...sound(1.5, 0.2)]) live.push(f)
  await settle()
  live.finish()
  const { text } = await live.done
  assert.equal(text, `t${calls}`)
  assert.equal(shown.at(-1), text)
})

test('o ditado cancelado não escreve mais nada e o silêncio não vai ao Whisper', async () => {
  let calls = 0
  const silent = createLive(async () => `t${++calls}`, () => {})
  for (const f of sound(5, 0.001)) silent.push(f)
  silent.finish()
  assert.deepEqual(await silent.done, { text: '', heard: false })
  assert.equal(calls, 0)

  const shown: string[] = []
  let release = (_: string) => {}
  const live = createLive(() => new Promise((resolve) => (release = resolve)), (text) => shown.push(text))
  for (const f of sound(1, 0.2)) live.push(f)
  await new Promise((resolve) => setTimeout(resolve, 20))
  live.cancel()
  release('tarde demais')
  await live.done
  assert.deepEqual(shown, [])
})

test('uma palavra só fica fechada quando duas tentativas seguidas concordam', () => {
  assert.equal(agreement([], ['Olá']), 0)
  assert.equal(agreement(['Olá,', 'tenho', 'uma'], ['olá', 'tenho', 'um', 'jantar']), 2)
  assert.equal(agreement(['amanhã'], ['amanhã', 'cedo']), 1)
})

test('as frases que o Whisper inventa no ruído não entram no texto', () => {
  assert.equal(clean('Legendas pela comunidade Amara.org'), '')
  assert.equal(clean(' Obrigado por assistir! '), '')
  assert.equal(clean('[Música]'), '')
  assert.equal(clean('...'), '')
  assert.equal(clean('Obrigado por teres vindo ontem.'), 'Obrigado por teres vindo ontem.')
  assert.equal(clean('Põe música calma.'), 'Põe música calma.')
})

test('fala baixa conta como fala; um zumbido baixo e o silêncio não', () => {
  assert.ok(voiced([...sound(1, 0.001), ...sound(2, 0.008), ...sound(1, 0.001)]))
  assert.ok(!voiced(sound(4, 0.008)))
  assert.ok(!voiced(sound(4, 0.001)))
})

test('ao parar, o texto final vem da gravação inteira e não dos pedaços', async () => {
  const lengths: number[] = []
  const live = createLive(async (audio) => (lengths.push(audio.length), `t${lengths.length}`), () => {})
  const frames = [...sound(4, 0.2), ...sound(0.8, 0), ...sound(3, 0.2)]
  for (const f of frames) live.push(f)
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.ok(lengths.length > 0)
  live.finish()
  const { text } = await live.done
  assert.equal(lengths.at(-1), frames.length * 512)
  assert.equal(text, `t${lengths.length}`)
})

test('limpa hesitações e muda de linha quando se pede', () => {
  assert.equal(tidy('Hum, amanhã tenho, ãh, teste.'), 'Amanhã tenho, teste.')
  assert.equal(tidy('Olá Rita. Novo parágrafo. Queria marcar a reunião'), 'Olá Rita.\n\nQueria marcar a reunião')
  assert.equal(tidy('Comprei um álbum e uma humidade.'), 'Comprei um álbum e uma humidade.')
  assert.equal(tidy('o parágrafo três'), 'o parágrafo três')
})

test('a gravação longa é cortada no silêncio e não perde som', () => {
  const audio = new Float32Array(40 * 16_000).fill(0.2)
  audio.fill(0, 24 * 16_000, 24.5 * 16_000)
  const parts = pieces(audio)
  assert.equal(parts.length, 2)
  assert.ok(Math.abs(parts[0].length / 16_000 - 24.25) < 0.4, String(parts[0].length / 16_000))
  assert.equal(parts[0].length + parts[1].length, audio.length)
})

test('um estalido não impede a fala baixa de subir de volume', () => {
  const audio = new Float32Array(16_000).fill(0.02)
  audio[5000] = 1
  normalize(audio)
  assert.ok(audio[0] > 0.5)
  assert.ok(audio[5000] <= 1)
})

test('escreve como em Portugal, sem trocar palavras que já estão certas', () => {
  assert.equal(european('De fato, a equipe econômica fez o registro.'), 'De facto, a equipa económica fez o registo.')
  assert.equal(european('O Antônio foi ao gênio do acadêmico.'), 'O António foi ao génio do académico.')
  assert.equal(european('O fato de não vires é mau.'), 'O facto de não vires é mau.')
  assert.equal(european('Comprei um fato azul; dói-me o estômago; eles têm fome.'), 'Comprei um fato azul; dói-me o estômago; eles têm fome.')
})

test('aprende as palavras que a pessoa emenda, e só essas', () => {
  assert.deepEqual(corrections('Fala com a gunça ao vez amanhã.', 'Fala com a Gonçalves amanhã.'), ['gunça ao vez = Gonçalves'])
  assert.deepEqual(corrections('o prospeitor está pronto', 'O Prospetor está pronto.'), ['prospeitor = Prospetor'])
  assert.deepEqual(corrections('vou a casa', 'vou à casa'), [])
  assert.deepEqual(corrections('tudo igual', 'tudo igual'), [])
})

test('as vozes do Azure levam o nome e a velocidade certos', async () => {
  const real = globalThis.fetch
  let sent = ''
  globalThis.fetch = (async (_: string, { body }: { body: string }) => ((sent = body), new Response('x'))) as never
  try {
    await azureSpeech('Olá & adeus', { key: 'k', region: 'westeurope', voice: 'fernanda', speed: 1.15 })
    assert.match(sent, /pt-PT-FernandaNeural"><prosody rate="15%">Olá &amp; adeus</)
  } finally {
    globalThis.fetch = real
  }
})

test('a voz de Lisboa lê com a pronúncia de Portugal e corta as frases compridas', async () => {
  process.env.OLIVIA_DATA ??= join(tmpdir(), 'olivia-test-voz')
  const { fit } = await import('../server/lisboa.ts')
  const { default: tables } = await import('../server/lisboa/tabelas.json', { with: { type: 'json' } })
  const read = (text: string) => fit(text).flatMap((p) => p.ids.map((id) => tables.config.symbols[id])).join('')
  // «este» com ʃ e «e» final quase mudo, e não «esti» à brasileira.
  assert.match(read('Este teste.'), /eʃtɨ/)
  const long = fit('A professora falou da matéria do teste, '.repeat(40) + 'e acabou.')
  assert.ok(long.length > 1 && long.every((p) => p.ids.length <= tables.config.max_tokens))
})

test('a boca abre com a voz, fecha no silêncio e não mexe com ruído', () => {
  assert.deepEqual(mouthFor(0, 3), REST)
  assert.deepEqual(mouthFor(0.03, 3), REST)
  assert.ok(mouthFor(0.5, 1).open > mouthFor(0.2, 1).open)
  let mouth = REST
  for (let i = 0; i < 6; i++) mouth = follow(mouth, mouthFor(0.5, i / 60), 1 / 60)
  assert.ok(mouth.open > 0.5, 'acompanha a voz em menos de um décimo de segundo')
  for (let i = 0; i < 30; i++) mouth = follow(mouth, mouthFor(0, i / 60), 1 / 60)
  assert.equal(mouth.open, 0)
  assert.doesNotMatch(mouthPath(mouthFor(1, 2)) + mouthPath(REST), /NaN|--/)
})
