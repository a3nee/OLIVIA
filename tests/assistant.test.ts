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

test('com a Cloudflare ligada, gera por ela e usa o formato pedido', async () => {
  const { setKey } = await import('../server/config.ts')
  setKey('cloudflare', 'token-de-teste')
  setKey('cloudflare-account', 'a'.repeat(32))
  const real = globalThis.fetch
  let url = ''
  let sent: any
  globalThis.fetch = (async (to: string, init: any) => {
    url = to
    sent = init.body
    return Response.json({ success: true, result: { image: Buffer.from('jpg').toString('base64') } })
  }) as typeof fetch
  try {
    const done = await runAction({ acao: 'imagem.gerar', descricao: 'a cat', formato: 'vertical' }, 'app', false, no)
    assert.equal(done.ok, true)
    assert.match(url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/a{32}\/ai\/run\//)
    assert.deepEqual([sent.get('width'), sent.get('height')], ['768', '1344'])
  } finally {
    globalThis.fetch = real
    setKey('cloudflare', '')
    setKey('cloudflare-account', '')
  }
})

test('um plugin desligado deixa de ser usado', async () => {
  const { getSettings, saveSettings } = await import('../server/config.ts')
  const set = (disabledPlugins: string[]) => saveSettings({ ...getSettings(), assistant: { ...getSettings().assistant, disabledPlugins } })
  set(['lembretes'])
  assert.ok(!actionsNote('app').includes('- lembrete.criar'))
  assert.equal((await runAction({ acao: 'lembrete.listar' }, 'app', false, yes)).ok, false)
  set([])
  assert.equal((await runAction({ acao: 'lembrete.listar' }, 'app', false, yes)).ok, true)
})

test('os artefactos são o que foi criado, sem os blocos da app', async () => {
  const { artifactsFrom } = await import('../server/artifacts.ts')
  const message = (role: string, content: string) => ({ id: role, role, content, createdAt: 1 }) as any
  const reply = '```html\n<title>Loja</title>\n```\n```js\nx\n```\n```acao\n1\n2\n3\n4\n5\n6\n```\n```py\na\nb\nc\nd\ne\n```\n![Imagem gerada](/api/images/ab-1.jpg) ![x](http://fora/y.jpg)'
  const found = artifactsFrom({ id: 'c', title: 't' }, [message('user', 'faz um site'), message('assistant', reply)])
  assert.deepEqual(found.map((a) => a.kind), ['pagina', 'codigo', 'imagem'])
  assert.equal(found[0].title, 'Loja')
  assert.equal(found[2].content, '/api/images/ab-1.jpg')
})

test('as skills entram nas instruções e podem desligar-se', async () => {
  const { getSettings, saveSettings } = await import('../server/config.ts')
  assert.match(actionsNote('app'), /«Professor»/)
  const used = await runAction({ acao: 'skill.usar', nome: 'professor' }, 'app', false, no)
  assert.ok(used.ok && used.guide && /exemplo/.test(used.text))
  saveSettings({ ...getSettings(), assistant: { ...getSettings().assistant, disabledPlugins: ['skill:professor'] } })
  assert.ok(!actionsNote('app').includes('«Professor»'))
  saveSettings({ ...getSettings(), assistant: { ...getSettings().assistant, disabledPlugins: [] } })
})

test('a meteorologia junta o local e a previsão', async () => {
  const { weather } = await import('../server/services.ts')
  const real = globalThis.fetch
  globalThis.fetch = (async (url: string) =>
    Response.json(
      String(url).includes('geocoding')
        ? { results: [{ name: 'Porto', country: 'Portugal', latitude: 41, longitude: -8 }] }
        : {
            current: { temperature_2m: 14, apparent_temperature: 13, precipitation: 0, wind_speed_10m: 9 },
            daily: { time: ['2026-12-11'], temperature_2m_min: [8], temperature_2m_max: [16], precipitation_probability_max: [30] },
          },
    )) as typeof fetch
  try {
    assert.match(await weather('porto'), /Porto, Portugal[\s\S]*8 a 16 °C, chuva 30%/)
  } finally {
    globalThis.fetch = real
  }
})

test('só apaga instaladores antigos', async () => {
  const { staleInstallers } = await import('../server/versions.ts')
  const files = ['OLIVIA-Setup-0.5.3.exe', 'OLIVIA-Setup-0.9.0.exe', 'OLIVIA-Setup-0.10.0.exe', 'outro.exe']
  assert.deepEqual(staleInstallers(files, '0.9.0'), ['OLIVIA-Setup-0.5.3.exe', 'OLIVIA-Setup-0.9.0.exe'])
})

test('o Auto conhece o custo dos modelos e não gasta uma escolha num olá', async () => {
  const { costOf, isSmallTalk } = await import('../server/router.ts')
  assert.equal(costOf('haiku'), 'barato')
  assert.equal(costOf('gpt-6-luna'), 'barato')
  assert.equal(costOf('sonnet'), 'médio')
  assert.equal(costOf('opus'), 'caro')
  assert.equal(costOf('gpt-6.2-sol'), 'caro')
  assert.equal(costOf('fable'), 'muito caro')
  assert.equal(costOf('nvidia/nemotron-3-ultra-550b-a55b:free'), 'barato')
  assert.equal(isSmallTalk('Olá Olivia!'), true)
  assert.equal(isSmallTalk('obrigado'), true)
  assert.equal(isSmallTalk('ok, agora refaz o login'), false)
  assert.equal(isSmallTalk('Faz-me um site'), false)
})

test('um projeto novo fica sempre numa pasta nova, com um nome seguro', async () => {
  const { folderName, freeFolder } = await import('../server/build.ts')
  const { mkdirSync, mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  assert.equal(folderName('Loja de Ténis'), 'loja-de-tenis')
  assert.equal(folderName('../../Windows'), 'windows')
  assert.equal(folderName('CON'), 'projeto-con')
  assert.equal(folderName('!!!'), 'projeto')
  const base = mkdtempSync(join(tmpdir(), 'olivia-projetos-'))
  try {
    assert.equal(freeFolder('Jogo', base), join(base, 'jogo'))
    mkdirSync(join(base, 'jogo'))
    assert.equal(freeFolder('Jogo', base), join(base, 'jogo-2'))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('só se oferece criar projetos quando há alguém para o autorizar', () => {
  assert.match(actionsNote('app', true), /projeto\.criar/)
  assert.doesNotMatch(actionsNote('app'), /projeto\.criar/)
})

test('lê os limites de utilização do Claude e do Codex', async () => {
  const { parseClaude, parseCodex, parseReset } = await import('../server/usage.ts')
  const now = new Date(2026, 11, 17, 13, 48)
  const report = [
    'You are currently using your subscription to power your Claude Code usage',
    '',
    'Current session: 59% used · resets Dec 17, 2:20pm (Europe/Lisbon)',
    'Current week (all models): 14% used · resets Dec 21, 11pm (Europe/Lisbon)',
    'Current week (Opus): 3% used',
    '  87% of your usage came from subagent-heavy sessions',
  ].join('\n')
  assert.deepEqual(parseClaude(report, now), [
    { label: 'Sessão (5 horas)', weekly: false, percent: 59, resetsAt: new Date(2026, 11, 17, 14, 20).getTime() },
    { label: 'Semanal', weekly: true, percent: 14, resetsAt: new Date(2026, 11, 21, 23, 0).getTime() },
    { label: 'Semanal · Opus', weekly: false, percent: 3, resetsAt: null },
  ])
  assert.equal(parseReset('Jan 2, 9am', now), new Date(2027, 0, 2, 9, 0).getTime())
  assert.equal(parseReset('1am', now), new Date(2026, 11, 18, 1, 0).getTime())
  assert.equal(parseReset('brevemente', now), null)
  assert.deepEqual(
    parseCodex({ rateLimits: { primary: { usedPercent: 41.6, windowDurationMins: 300, resetsAt: 100 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: null } } }),
    [
      { label: 'Sessão (5 horas)', weekly: false, percent: 42, resetsAt: 100_000 },
      { label: 'Semanal', weekly: true, percent: 7, resetsAt: null },
    ],
  )
  assert.deepEqual(parseCodex({}), [])
})

test('o Gemini por subscrição conversa sem ferramentas nem acesso a ficheiros', async () => {
  const { antigravityArgs, antigravityFailure, antigravitySettings } = await import('../server/providers/antigravity.ts')
  const { worksOnFiles } = await import('../shared/types.ts')
  const { getSettings } = await import('../server/config.ts')
  const { candidatesFor, costOf } = await import('../server/router.ts')
  for (const rule of ['command(*)', 'read_file(*)', 'write_file(*)', 'mcp(*)', 'read_url(*)']) assert.ok(antigravitySettings(false).permissions.deny.includes(rule), rule)
  assert.ok(!antigravitySettings(true).permissions.deny.includes('read_url(*)'))
  const args = antigravityArgs({ model: 'gemini-4-neon', effort: 'high' }, 'x.json')
  assert.equal(args[args.indexOf('--model') + 1], 'gemini-4-neon-high')
  assert.ok(!args.includes('-p') && !args.some((a) => /dangerously/.test(a)))
  assert.match(antigravityFailure('authentication required').message, /agy login/)
  assert.equal(worksOnFiles('antigravity-cli'), false)
  assert.equal(costOf('gemini-4-hydrogen'), 'barato')
  assert.equal(costOf('gemini-4-neon'), 'caro')
  const settings = getSettings()
  const provider = settings.providers.find((p) => p.kind === 'antigravity-cli')!
  provider.enabled = true
  assert.ok(candidatesFor(settings, false).some((c) => c.provider.kind === 'antigravity-cli'))
  assert.ok(!candidatesFor(settings, true).some((c) => c.provider.kind === 'antigravity-cli'))
})

test('a utilização do Gemini vem do grupo do Gemini', async () => {
  const { parseAntigravity } = await import('../server/usage.ts')
  const bucket = (window: string, left: number) => ({ window, remaining_fraction: left, reset_time: '2026-12-24T14:34:38Z' })
  const groups = [
    { name: 'Claude and GPT models', buckets: [bucket('weekly', 0)] },
    { name: 'Gemini Models', buckets: [bucket('weekly', 0.24), bucket('5h', 1)] },
  ]
  assert.deepEqual(
    parseAntigravity({ command: { data: { groups } } }).map((w) => [w.label, w.weekly, w.percent]),
    [['Semanal', true, 76], ['Sessão (5 horas)', false, 0]],
  )
  assert.deepEqual(parseAntigravity({}), [])
})

test('só dá por cheia uma subscrição no limite da sessão ou da semana', async () => {
  const { limitsIn } = await import('../server/usage.ts')
  const w = (label: string, weekly: boolean, percent: number, resetsAt: number | null = null) => ({ label, weekly, percent, resetsAt })
  const found = limitsIn(
    [
      { id: 'claude', name: 'Claude', error: '', windows: [w('Sessão (5 horas)', false, 97), w('Semanal', true, 40)] },
      { id: 'codex', name: 'ChatGPT', error: '', windows: [w('Semanal · Opus', false, 100), w('Semanal', true, 94)] },
      { id: 'antigravity', name: 'Gemini', error: '', windows: [w('Semanal', true, 99, 1000)] },
    ],
    95,
    5000,
  )
  assert.deepEqual([...found], [['claude', { name: 'Claude', percent: 97 }]])
})

test('a pré-visualização só serve ficheiros de dentro da pasta do projeto', async () => {
  const { entryOf, fileIn, previewUrl } = await import('../server/preview.ts')
  const root = mkdtempSync(join(tmpdir(), 'olivia-site-'))
  writeFileSync(join(root, 'index.html'), '<h1>Olá</h1>')
  writeFileSync(join(root, '.env'), 'X=1')
  assert.equal(entryOf(root), 'index.html')
  assert.ok(fileIn(root, 'index.html'))
  assert.equal(fileIn(root, '.env'), null)
  assert.equal(fileIn(root, '../index.html'), null)
  assert.equal(fileIn(join(root, 'nada'), 'index.html'), null)
  const url = (await previewUrl(root))!
  assert.equal(await (await fetch(url)).text(), '<h1>Olá</h1>')
  assert.equal((await fetch(new URL('/outro/index.html', url))).status, 404)
  assert.equal((await fetch(new URL('.env', url))).status, 404)
})

test('uma tarefa em segundo plano só se cria a partir da app', async () => {
  assert.match(actionsNote('app'), /tarefa\.criar/)
  assert.doesNotMatch(actionsNote('routine'), /tarefa\.criar/)
  assert.equal((await runAction({ acao: 'tarefa.criar', pedido: 'x' }, 'routine', false, yes)).ok, false)
})

test('na conversa contínua, o eco dela não a interrompe e a pessoa sim', async () => {
  const { isInterruption } = await import('../src/wake.ts')
  const saying = 'Amanhã no Porto vão estar quinze graus, com chuva fraca durante a tarde.'
  assert.equal(isInterruption('vão estar quinze graus', saying), false)
  assert.equal(isInterruption('estar quinze grau com chuva', saying), false)
  assert.equal(isInterruption('espera', saying), false)
  assert.equal(isInterruption('espera, e em Lisboa?', saying), true)
})

test('no Auto, uma subscrição a 97% passa a vez à outra', async () => {
  const { createServer } = await import('node:http')
  const asked: string[] = []
  const api = createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d)).on('end', () => {
      asked.push(JSON.parse(raw).model)
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end('data: {"choices":[{"delta":{"content":"feito"}}]}\n\ndata: [DONE]\n\n')
    })
  })
  await new Promise<void>((done) => api.listen(0, '127.0.0.1', done))
  const baseUrl = `http://127.0.0.1:${(api.address() as { port: number }).port}/v1`
  const { getSettings, saveSettings, setKey } = await import('../server/config.ts')
  const { conversations } = await import('../server/db.ts')
  const { send } = await import('../server/chat.ts')
  const { rememberUsage } = await import('../server/usage.ts')
  const before = getSettings()
  const provider = (id: string) => ({ id, name: id, kind: 'openai' as const, baseUrl, enabled: true, allowMemory: false })
  const model = (id: string) => ({ id: `${id}:${id}-chat`, providerId: id, model: `${id}-chat`, label: id, efforts: [], enabled: true })
  saveSettings({ ...before, pxpipe: { ...before.pxpipe, enabled: false }, providers: [provider('cheia'), provider('livre')], models: [model('cheia'), model('livre')] })
  setKey('cheia', 'teste')
  setKey('livre', 'teste')
  const ask = async () => {
    const conversation = { id: crypto.randomUUID(), title: 't', projectId: null, modelId: 'auto', effort: 'medium' as const, mode: 'chat' as const, useMemory: false, web: false, pinned: false, createdAt: 0, updatedAt: 0 }
    conversations.save(conversation)
    await send(conversation, { content: 'olha', attachments: [] }, () => {}, AbortSignal.timeout(10_000))
    conversations.remove(conversation.id)
  }
  try {
    rememberUsage([])
    await ask()
    rememberUsage([{ id: 'cheia', name: 'Cheia', error: '', windows: [{ label: 'Semanal', weekly: true, percent: 97, resetsAt: null }] }])
    await ask()
    assert.deepEqual(asked, ['cheia-chat', 'livre-chat'])
  } finally {
    rememberUsage([])
    setKey('cheia', '')
    setKey('livre', '')
    saveSettings(before)
    api.close()
  }
})

test('o aviso de que uma ação começou só chega se ela for mesmo correr', async () => {
  const started: string[] = []
  const note = (name: string) => void started.push(name)
  const soon = new Date(Date.now() + 3_600_000).toISOString().slice(0, 16)
  const call = { acao: 'lembrete.criar', texto: 'Regar', quando: soon }
  assert.equal((await runAction(call, 'app', true, async () => false, note)).ok, false)
  assert.deepEqual(started, [])
  assert.equal((await runAction(call, 'app', true, async () => (assert.deepEqual(started, []), true), note)).ok, true)
  assert.deepEqual(started, ['lembrete.criar'])
})

test('a imagem do Nano Banana só é lida da pasta da própria conversa', async () => {
  const { imageFrom } = await import('../server/images.ts')
  const { mkdirSync } = await import('node:fs')
  const brain = mkdtempSync(join(tmpdir(), 'olivia-brain-'))
  const id = '5b972bd9-796c-456f-9126-3cc01d402a0d'
  mkdirSync(join(brain, id))
  writeFileSync(join(brain, id, 'notas.txt'), 'nada')
  await assert.rejects(imageFrom(id, brain), /nenhuma imagem/)
  writeFileSync(join(brain, id, 'banana.jpg'), 'jpg')
  assert.equal((await imageFrom(id, brain)).toString(), 'jpg')
  await assert.rejects(imageFrom('../../outra', brain), /nenhuma imagem/)
  await assert.rejects(imageFrom('', brain), /nenhuma imagem/)
})
