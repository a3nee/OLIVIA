import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { dayLabel, duration, occurrences, quote, traceLabel, working } from '../shared/chatText.ts'

process.env.OLIVIA_DATA = mkdtempSync(join(tmpdir(), 'olivia-data-'))
const { runOpenAI } = await import('../server/providers/openai.ts')

test('enquanto trabalha diz o que está a fazer', () => {
  assert.equal(working({ seconds: 0, phase: 'think' }), 'A pensar')
  assert.notEqual(working({ seconds: 6, phase: 'think' }), 'A pensar')
  assert.equal(working({ seconds: 3, phase: 'step', last: 'WebSearch preços' }), 'A pesquisar preços')
  assert.equal(working({ seconds: 3, phase: 'write', last: 'WebSearch preços' }), 'A escrever')
  assert.equal(working({ seconds: 3, phase: 'step', last: 'Read C:\\a\\b.txt', waiting: true }), 'À espera da tua autorização')
  // Um passo que já acabou não é o que está a fazer agora.
  assert.equal(working({ seconds: 0, phase: 'step', last: '✓ calendario.ver' }), 'A pensar')
})

test('a resposta acabada diz quanto pensou e quantos passos deu', () => {
  assert.equal(duration(400), '1 s')
  assert.equal(duration(65_000), '1 min 5 s')
  assert.equal(traceLabel('x', 12_000, 3), 'Pensou 12 s · 3 passos')
  assert.equal(traceLabel(undefined, 12_000, 1), '1 passo')
  assert.equal(traceLabel(undefined, 12_000, 0), '')
})

test('os dias da conversa contam-se pelo calendário', () => {
  const now = new Date(2026, 2, 10, 0, 30).getTime()
  assert.equal(dayLabel(new Date(2026, 2, 10, 0, 5).getTime(), now), 'Hoje')
  assert.equal(dayLabel(new Date(2026, 2, 9, 23, 50).getTime(), now), 'Ontem')
  assert.match(dayLabel(new Date(2026, 2, 3).getTime(), now), /3 de março$/)
  assert.match(dayLabel(new Date(2025, 2, 3).getTime(), now), /2025/)
})

test('procura sem ligar a acentos e com as posições certas', () => {
  assert.deepEqual(occurrences('Memória e memoria', 'MEMÓRIA'), [0, 10])
  assert.deepEqual(occurrences('👍 ação', 'acao'), [3])
  assert.deepEqual(occurrences('abc', '  '), [])
  assert.equal(quote('um\n\ndois'), '> um\n> dois')
})

test('o pensamento dos fornecedores compatíveis com OpenAI chega à parte do texto', async () => {
  const real = globalThis.fetch
  const line = (delta: object) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`
  globalThis.fetch = async () => new Response(line({ reasoning_content: 'hm' }) + line({ reasoning: ' sim', content: '' }) + line({ content: 'Olá' }))
  const got = []
  try {
    for await (const chunk of runOpenAI({
      provider: { id: 'x', name: 'X', kind: 'openai', enabled: true, allowMemory: false, baseUrl: 'http://x/v1' },
      model: 'm', effort: null, system: '', turns: [{ role: 'user', content: 'u' }], mode: 'chat', web: false, cwd: '.', signal: new AbortController().signal,
    })) got.push(`${chunk.type}:${chunk.text}`)
  } finally {
    globalThis.fetch = real
  }
  assert.deepEqual(got, ['thinking:hm', 'thinking: sim', 'delta:Olá'])
})
