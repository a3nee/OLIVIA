import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

process.env.OLIVIA_DATA = mkdtempSync(join(tmpdir(), 'olivia-assistente-'))
const { actionsNote, extractActions, runAction } = await import('../server/actions.ts')
const { addReminder, addRoutine, isDue, nextTime, takeNotices, tick } = await import('../server/schedule.ts')
const { reminders, routines } = await import('../server/db.ts')
const { searchDocuments } = await import('../server/documents.ts')
const { mimeMessage } = await import('../server/google.ts')
const { findApp, openSite } = await import('../server/pc.ts')
const { createPhoneServer } = await import('../server/phone.ts')
const { getKey } = await import('../server/config.ts')

const yes = async () => true
const no = async () => false

test('separa as ações do texto e recusa as que não existem', async () => {
  const { visible, calls } = extractActions('Marcado.\n```acao\n{"acao":"lembrete.criar","texto":"x"}\n```')
  assert.equal(visible, 'Marcado.')
  assert.equal(calls[0].texto, 'x')
  assert.equal((await runAction({ acao: 'apagar.tudo' }, 'app', false, yes)).ok, false)
  assert.equal((await runAction({ acao: 'constructor' }, 'app', false, yes)).ok, false)
})

test('cria um lembrete, avisa à hora e apaga-o', async () => {
  const soon = new Date(Date.now() + 60_000).toISOString()
  assert.equal((await runAction({ acao: 'lembrete.criar', texto: 'Ligar', quando: soon }, 'app', false, no)).ok, true)
  assert.equal((await runAction({ acao: 'lembrete.criar', texto: 'x', quando: '2001-01-01T10:00' }, 'app', false, no)).ok, false)
  tick(async () => '', new Date(Date.now() + 120_000))
  assert.deepEqual(takeNotices(), [{ title: 'Lembrete', text: 'Ligar' }])
  assert.equal(reminders.list().length, 0)
})

test('um lembrete repetido salta para a próxima vez, sem fim de semana nos dias úteis', () => {
  const friday = new Date(2026, 11, 11, 9, 0).getTime()
  assert.equal(new Date(nextTime(friday, 'util', friday)).getDay(), 1)
  addReminder('Água', new Date(Date.now() - 1000), 'dia')
  tick(async () => '')
  assert.ok(reminders.list()[0].at > Date.now())
  takeNotices()
})

test('a rotina corre uma vez por dia, à hora certa', () => {
  const routine = addRoutine('Manhã', 'Resume', '08:30', [5])
  const friday = (h: number, m: number) => new Date(2026, 11, 11, h, m)
  assert.equal(isDue(routine, friday(8, 29)), false)
  assert.equal(isDue(routine, friday(8, 31)), true)
  assert.equal(isDue(routine, friday(14, 0)), false)
  tick(async () => 'feito', friday(8, 31))
  assert.equal(isDue(routines.list()[0], friday(8, 32)), false)
  assert.throws(() => addRoutine('x', 'y', '25:00', []))
})

test('depois de ler texto de outros, qualquer alteração pede autorização', async () => {
  const asked: string[] = []
  const call = { acao: 'lembrete.apagar', id: 'x' }
  await runAction(call, 'app', false, async (tool) => (asked.push(tool), true))
  assert.equal(asked.length, 0)
  assert.equal((await runAction(call, 'app', true, async (tool) => (asked.push(tool), false))).ok, false)
  assert.deepEqual(asked, ['lembrete.apagar'])
})

test('pelo telemóvel só há lembretes', async () => {
  assert.equal((await runAction({ acao: 'pc.bloquear' }, 'phone', false, yes)).ok, false)
  assert.ok(!actionsNote('phone').includes('pc.abrir'))
})

test('só abre aplicações instaladas e páginas web', () => {
  const apps = [{ Name: 'Spotify Uninstall', AppID: '1' }, { Name: 'Spotify', AppID: '2' }, { Name: 'Calculadora', AppID: '3' }]
  assert.equal(findApp(apps, 'spotify')!.AppID, '2')
  assert.equal(findApp(apps, 'cmd /c del'), undefined)
  assert.throws(() => openSite('file:///c:/windows'))
})

test('um e-mail não deixa acrescentar cabeçalhos', () => {
  assert.throws(() => mimeMessage('a@b.pt\r\nBcc: x@y.pt', 'Olá', 'x'))
  assert.ok(!mimeMessage('a@b.pt', 'Olá\r\nBcc: x@y.pt', 'x').includes('Bcc'))
})

test('procura nos documentos da pasta', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'olivia-docs-'))
  writeFileSync(join(folder, 'contrato.txt'), 'O prazo de entrega do contrato é 30 dias.')
  writeFileSync(join(folder, 'lista.md'), 'Compras: leite e pão.')
  const found = await searchDocuments(folder, 'prazo do contrato')
  assert.match(found, /contrato\.txt/)
  assert.ok(!found.includes('lista.md'))
})

test('o telemóvel precisa do código', async () => {
  const server = createPhoneServer()
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  assert.equal((await fetch(url)).status, 200)
  const post = (auth: string) => fetch(`${url}/send`, { method: 'POST', headers: { Authorization: auth }, body: '{"text":""}' })
  assert.equal((await post('Bearer errado')).status, 401)
  assert.equal((await post(`Bearer ${getKey('phone')}`)).status, 400)
  server.close()
  server.closeAllConnections()
})

test('vigiar: no máximo de hora a hora, e só avisa com ALERTA', async () => {
  const { addWatch, alertFrom, watchDue } = await import('../server/schedule.ts')
  const watch = addWatch('bilhetes', 0.1)
  assert.equal(watch.hours, 6)
  assert.equal(addWatch('x', -3).hours, 1)
  assert.equal(watchDue(watch, Date.now()), true)
  assert.equal(watchDue({ ...watch, last: Date.now() }, Date.now()), false)
  assert.equal(alertFrom('**ALERTA:** já há bilhetes.'), 'já há bilhetes.')
  assert.equal(alertFrom('AINDA NÃO'), null)
  // Uma vigia lê a web: não pode fazer ações.
  assert.equal(actionsNote('watch'), '')
  assert.equal((await runAction({ acao: 'lembrete.criar' }, 'watch', false, yes)).ok, false)
})

test('os remetentes não alteram a pesquisa do Gmail', async () => {
  const { senderList } = await import('../server/google.ts')
  assert.deepEqual(senderList('ana@x.pt, João Silva; a) OR in:anywhere ('), ['ana@x.pt', 'João Silva', 'a OR inanywhere'])
})

test('gera uma imagem, guarda-a e junta-a à resposta', async () => {
  const { setKey } = await import('../server/config.ts')
  setKey('nvidia', 'chave-de-teste')
  const real = globalThis.fetch
  let sent: any
  globalThis.fetch = (async (_: string, init: any) => {
    sent = JSON.parse(init.body)
    return Response.json({ artifacts: [{ base64: Buffer.from('jpg').toString('base64'), finishReason: 'SUCCESS' }] })
  }) as typeof fetch
  try {
    const done = await runAction({ acao: 'imagem.gerar', descricao: 'a cat', formato: 'horizontal' }, 'app', false, no)
    assert.match(done.show!, /^!\[Imagem gerada\]\(\/api\/images\/[\w-]+\.jpg\)$/)
    assert.deepEqual([sent.width, sent.height], [1344, 768])
  } finally {
    globalThis.fetch = real
    setKey('nvidia', '')
  }
})
