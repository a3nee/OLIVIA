import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import tables from '../server/lisboa/tabelas.json' with { type: 'json' }
import { decodeSounds, encodeSounds, mouthAt, mouthMoves, shapeOf, SOUNDS_HEADER } from '../shared/sounds.ts'
import { createLips } from '../src/lipsync.ts'
import { REST } from '../src/mouth.ts'
import { createSpeaker, mouthNow, stopSpeaking } from '../src/speech.ts'

process.env.OLIVIA_DATA ??= join(tmpdir(), 'olivia-test-boca')
const { symbols, hop, sample_rate } = tables.config

test('cada som fica com o tempo certo, e a pontuação é silêncio', async () => {
  const { soundsOf } = await import('../server/lisboa.ts')
  const ids = ['<bos>', 'm', 'ɐ̃', '<sp>', ',', 'p', 'a', '<eos>'].map((s) => symbols.indexOf(s))
  const ms = (frames: number) => Math.round((frames * hop * 1000) / sample_rate)
  const sounds = soundsOf(ids, [2, 5, 10, 0, 4, 5, 12, 3])
  assert.deepEqual(sounds.map((s) => s.sound), ['', 'm', 'ɐ̃', '', 'p', 'a', ''])
  assert.deepEqual(sounds.map((s) => s.end), [2, 7, 17, 21, 26, 38, 41].map(ms))
  // A parte seguinte começa onde a anterior acabou.
  assert.equal(soundsOf(ids, [2, 5, 10, 0, 4, 5, 12, 3], sample_rate)[0].end, 1000 + ms(2))
})

test('os sons passam inteiros no cabeçalho, e ficam de fora se não couberem', () => {
  const sounds = symbols.slice(17).map((sound, i) => ({ sound, end: (i + 1) * 50 }))
  const header = encodeSounds([{ sound: '', end: 20 }, ...sounds])
  assert.match(header, /^[\x21-\x7e]+$/)
  assert.deepEqual(decodeSounds(header), [{ sound: '', end: 20 }, ...sounds])
  assert.equal(encodeSounds(Array(5000).fill(sounds[0])), '')
  assert.equal(encodeSounds(undefined), '')
  assert.deepEqual(decodeSounds(null), [])
  assert.deepEqual(decodeSounds('%E0%A4%A:x'), [])
})

test('todos os sons da F07 têm uma forma da boca', () => {
  // Um som desconhecido fica «mid»: fora esses, nenhum som da voz pode faltar na tabela.
  const mid = symbols.slice(17).filter((s: string) => shapeOf(s) === 'mid')
  assert.deepEqual(mid, ['k', 'ɡ', 'ʁ', 'ɐ', 'ɨ', 'ɐ̃', 'ɐ̃ʊ̃'])
  assert.equal(shapeOf(''), 'rest')
})

test('a boca da voz e a do volume descansam na mesma forma', () => {
  const { open, width } = mouthAt([], 0)
  assert.deepEqual({ open, width }, REST)
})

test('a boca fecha no «p», abre no «a» e não dá saltos', () => {
  const moves = mouthMoves([
    { sound: '', end: 50 },
    { sound: 'p', end: 110 },
    { sound: 'a', end: 300 },
    { sound: 'ɐ̃ʊ̃', end: 500 },
  ])
  assert.deepEqual(moves.map((m) => m.shape), ['rest', 'closed', 'open', 'mid', 'pucker'])
  assert.deepEqual(mouthAt(moves, 80), { shape: 'closed', open: 0, width: 0.5 })
  assert.equal(mouthAt(moves, 200).open, 1)
  assert.ok(mouthAt(moves, 480).width < 0.1)
  assert.equal(mouthAt(moves, 600).shape, 'rest')
  for (let ms = 1; ms < 500; ms++) {
    assert.ok(Math.abs(mouthAt(moves, ms).open - mouthAt(moves, ms - 1).open) < 0.05, `salto aos ${ms} ms`)
  }
})

/** Um browser a fingir em que o áudio fica parado a meio, no instante que o teste escolher. */
function fakeAudio(headers: Record<string, string>) {
  const audios: { currentTime: number }[] = []
  Object.assign(globalThis, {
    speechSynthesis: { cancel() {}, getVoices: () => [] },
    fetch: async () => new Response('x', { headers }),
    Audio: class {
      currentTime = 0
      onpause = () => {}
      constructor() {
        audios.push(this)
      }
      async play() {}
      pause() {
        this.onpause()
      }
    },
  })
  return audios
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

test('enquanto fala, a boca segue o tempo do áudio e larga-o quando se cala', async () => {
  const audios = fakeAudio({ [SOUNDS_HEADER]: encodeSounds([{ sound: 'm', end: 100 }, { sound: 'a', end: 300 }]) })
  createSpeaker(() => {}).end('Má.')
  await settle()
  audios[0].currentTime = 0.04
  assert.equal(mouthNow()?.shape, 'closed')
  audios[0].currentTime = 0.2
  assert.deepEqual(mouthNow(), { shape: 'open', open: 1, width: 0.65 })
  // A cara recebe a boca do som, sem atraso.
  const lips = createLips()
  assert.equal(lips(1).open, 1)
  stopSpeaking()
  await settle()
  assert.equal(mouthNow(), undefined)
  // Interrompida a meio, a boca fecha aos poucos até à forma de repouso.
  const closing = lips(1.016).open
  assert.ok(closing > 0 && closing < 1)
  for (let i = 2; i < 100; i++) lips(1 + i * 0.016)
  assert.equal(lips(3).open, REST.open)
})

test('sem os sons, a cara fica a saber que tem de seguir o volume', async () => {
  const audios = fakeAudio({})
  createSpeaker(() => {}).end('Má.')
  await settle()
  audios[0].currentTime = 0.2
  assert.equal(mouthNow(), undefined)
  stopSpeaking()
})
