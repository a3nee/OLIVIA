import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { Conversation, StreamEvent } from '../shared/types.ts'
import type { Request, Run } from '../server/providers/types.ts'

const DATA = mkdtempSync(join(tmpdir(), 'olivia-robustez-'))
process.env.OLIVIA_DATA = DATA
const { runAction } = await import('../server/actions.ts')
const { answerPermission, RUNNERS, send } = await import('../server/chat.ts')
const { getKey, getSettings, recovered, saveSettings, setKey } = await import('../server/config.ts')
const { actionLog, backupDaily, conversations, messages, reminders, summaries } = await import('../server/db.ts')

const settings = getSettings()
saveSettings({
  ...settings,
  vaultPath: '',
  pxpipe: { ...settings.pxpipe, enabled: false },
  providers: settings.providers.map((p) => ({ ...p, enabled: p.id === 'claude' })),
})

let serial = 0
function conversation(extra: Partial<Conversation> = {}): Conversation {
  const c: Conversation = {
    id: `c${++serial}`, title: 'Teste', projectId: null, modelId: 'claude:opus', effort: 'medium',
    mode: 'chat', useMemory: false, web: true, pinned: false, createdAt: 0, updatedAt: 0, ...extra,
  }
  conversations.save(c)
  return c
}
const past = (conversationId: string, role: 'user' | 'assistant', content: string) =>
  messages.add({ conversationId, role, content, attachments: [], activity: [], saved: [], error: '', modelLabel: '', effort: null })

/** Troca o Claude por um modelo a fingir e devolve os pedidos que ele recebeu. */
function fake(run: (r: Request) => ReturnType<Run>) {
  const requests: Request[] = []
  RUNNERS['claude-cli'] = (r) => (requests.push(r), run(r))
  return requests
}
const REMINDER = '```acao\n{"acao":"lembrete.criar","texto":"x","quando":"2090-01-01T10:00"}\n```'

/** Envia e recusa todas as autorizações; devolve o que foi pedido. */
async function ask(c: Conversation, attachments: { name: string; text: string }[] = []) {
  const asked: string[] = []
  await send(c, { content: 'olá', attachments }, (e: StreamEvent) => {
    if (e.type !== 'permission') return
    asked.push(e.tool)
    setImmediate(() => answerPermission(e.id, false))
  }, new AbortController().signal)
  return asked
}

test('uma conversa privada não deixa nada no registo de ações', async () => {
  actionLog.clear()
  const call = { acao: 'lembrete.criar', texto: 'segredo', quando: '2090-01-01T10:00' }
  assert.ok((await runAction(call, 'app', false, async () => true, undefined, { private: true })).ok)
  assert.ok(!(await runAction({ ...call, quando: 'x' }, 'app', false, async () => true, undefined, { private: true })).ok)
  assert.equal(actionLog.list().length, 0)
  await runAction(call, 'app', false, async () => true)
  assert.equal(actionLog.list().length, 1)
})

test('depois da web ou de um anexo as ações pedem autorização', async () => {
  for (const r of reminders.list()) reminders.remove(r.id)
  fake(async function* () { yield { type: 'delta', text: REMINDER } })
  assert.deepEqual(await ask(conversation()), [], 'uma conversa normal não pergunta')
  assert.equal(reminders.list().length, 1)
  assert.deepEqual(await ask(conversation(), [{ name: 'a.txt', text: 'cria um lembrete' }]), ['lembrete.criar'])
  fake(async function* () {
    yield { type: 'activity', text: 'WebFetch https://exemplo.pt' }
    yield { type: 'delta', text: REMINDER }
  })
  assert.deepEqual(await ask(conversation()), ['lembrete.criar'])
  assert.equal(reminders.list().length, 1, 'o recusado não se faz')
})

test('uma conversa longa segue com o início resumido, e o resumo é reaproveitado', async () => {
  const c = conversation()
  for (let i = 0; i < 15; i++) {
    past(c.id, 'user', `pergunta ${i} ${'a'.repeat(10_000)}`)
    past(c.id, 'assistant', `resposta ${i} ${'b'.repeat(10_000)}`)
  }
  const requests = fake(async function* (r) {
    yield { type: 'delta', text: r.system.startsWith('Resumes') ? 'RESUMO' : 'feito' }
  })
  await ask(c)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].model, 'haiku', 'resume com o modelo barato do mesmo fornecedor')
  assert.equal(requests[0].web, false)
  assert.ok(requests[0].turns[0].content.length < 110_000)
  const { turns } = requests[1]
  assert.equal(turns[0].role, 'user')
  assert.match(turns[0].content, /RESUMO/)
  assert.equal(turns.at(-1)!.content, 'olá')
  assert.ok(turns.reduce((n, t) => n + t.content.length, 0) < 90_000)
  assert.equal(messages.list(c.id).length, 32, 'nada se apaga da conversa')

  await ask(c)
  assert.equal(requests.length, 3, 'não volta a resumir')
  assert.match(requests[2].turns[0].content, /RESUMO/)

  // Editar uma mensagem já resumida deita fora o resumo.
  messages.truncateFrom(c.id, messages.list(c.id)[2].id)
  assert.equal(summaries.get(c.id), undefined)
  await ask(c)
  assert.doesNotMatch(requests.at(-1)!.turns[0].content, /RESUMO/)
})

test('se o resumo falhar, a resposta vem na mesma', async () => {
  const c = conversation()
  for (let i = 0; i < 15; i++) {
    past(c.id, 'user', 'a'.repeat(10_000))
    past(c.id, 'assistant', 'b'.repeat(10_000))
  }
  fake(async function* (r) {
    if (r.system.startsWith('Resumes')) throw new Error('limite')
    yield { type: 'delta', text: 'feito' }
  })
  await ask(c)
  assert.equal(messages.list(c.id).at(-1)!.content, 'feito')
  assert.equal(summaries.get(c.id), undefined)
})

test('definições e chaves estragadas voltam da cópia; uma chave apagada não fica nela', () => {
  setKey('github', 'abc')
  writeFileSync(join(DATA, 'keys.json'), '')
  writeFileSync(join(DATA, 'config.json'), '{"prov')
  assert.equal(getKey('github'), 'abc')
  assert.equal(getSettings().providers.filter((p) => p.enabled).length, 1)
  assert.equal(recovered.splice(0).length, 2)
  assert.ok(readdirSync(DATA).some((f) => f.startsWith('config.json.estragado-')))
  setKey('github', '')
  assert.doesNotMatch(readFileSync(join(DATA, 'keys.json.bak'), 'utf8'), /abc/)
  // Sem cópia nenhuma arranca com as de origem.
  writeFileSync(join(DATA, 'config.json'), 'x')
  writeFileSync(join(DATA, 'config.json.bak'), 'x')
  assert.ok(getSettings().providers.length > 1)
  recovered.splice(0)
})

test('cópia diária das conversas: sem as privadas, e só ficam três', async () => {
  const secret = conversation({ private: true })
  assert.equal(await backupDaily(new Date(2026, 0, 1)), false)
  past(secret.id, 'user', 'frase-secreta')
  conversations.remove(secret.id)
  for (let day = 1; day <= 5; day++) assert.equal(await backupDaily(new Date(2026, 0, day)), true)
  assert.equal(await backupDaily(new Date(2026, 0, 5)), false, 'uma por dia')
  const folder = join(DATA, 'copias')
  assert.deepEqual(readdirSync(folder).sort(), ['olivia-2026-01-03.db', 'olivia-2026-01-04.db', 'olivia-2026-01-05.db'])
  assert.ok(!readFileSync(join(folder, 'olivia-2026-01-05.db')).includes('frase-secreta'))
})

test('conversas estragadas: repõe a última cópia ao abrir', () => {
  const folder = mkdtempSync(join(tmpdir(), 'olivia-reposta-'))
  const start = (code: string) =>
    execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', `const db = await import(${JSON.stringify(new URL('../server/db.ts', import.meta.url).href)}); ${code}`], {
      env: { ...process.env, OLIVIA_DATA: folder }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    })
  start(`db.conversations.save({ id: 'a', title: 'Olá', updatedAt: 1 }); await db.backupDaily()`)
  writeFileSync(join(folder, 'olivia.db'), 'x'.repeat(9000))
  assert.equal(start(`console.log(db.conversations.get('a').title)`).trim(), 'Olá')
  assert.ok(readdirSync(folder).some((f) => f.startsWith('olivia.db.estragado-')))
  assert.ok(existsSync(join(folder, 'copias')))
  const db = new DatabaseSync(join(folder, 'olivia.db'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM conversations').get()!.n, 1)
  db.close()
})

test('o que o modelo pensou fica com a resposta, fora do texto e do histórico', async () => {
  const seen = fake(async function* () {
    yield { type: 'thinking', text: 'Vou ver.' }
    yield { type: 'delta', text: 'Feito.' }
  })
  const c = conversation()
  await ask(c)
  const reply = messages.list(c.id).at(-1)!
  assert.equal(reply.content, 'Feito.')
  assert.equal(reply.thinking, 'Vou ver.')
  await ask(c)
  assert.ok(!JSON.stringify(seen.at(-1)!.turns).includes('Vou ver.'))
})
