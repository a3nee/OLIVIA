import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

process.env.OLIVIA_DATA = mkdtempSync(join(tmpdir(), 'olivia-data-'))
const { setKey } = await import('../server/config.ts')
const { runOpenAI } = await import('../server/providers/openai.ts')

test('API compatível com OpenAI: envia a chave e junta o texto em streaming', async () => {
  let auth = ''
  let sent: any
  const server = createServer(async (req, res) => {
    auth = req.headers.authorization ?? ''
    let raw = ''
    for await (const c of req) raw += c
    sent = JSON.parse(raw)
    res.write('data: {"choices":[{"delta":{"content":"Olá"}}]}\n\ndata: {"choi')
    res.end('ces":[{"delta":{"content":" mundo"}}]}\n\ndata: [DONE]\n\n')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  setKey('falso', 'chave-de-teste')
  let text = ''
  for await (const chunk of runOpenAI({
    provider: { id: 'falso', name: 'F', kind: 'openai', enabled: true, allowMemory: false, baseUrl: `http://127.0.0.1:${(server.address() as any).port}/v1/` },
    model: 'm', effort: 'max', system: 's', turns: [{ role: 'user', content: 'u' }],
    mode: 'chat', web: false, cwd: '.', signal: new AbortController().signal,
  })) {
    if (chunk.type === 'delta') text += chunk.text
  }
  server.close()
  assert.equal(text, 'Olá mundo')
  assert.equal(auth, 'Bearer chave-de-teste')
  assert.equal(sent.reasoning_effort, 'high')
  assert.equal(sent.messages[0].role, 'system')
})
