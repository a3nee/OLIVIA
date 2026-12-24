import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createProjectFolder, projectFolder, extractMemories, inVault, listNotes, loadMemory, saveFacts, saveNote } from '../server/memory.ts'
import { claudeArgs, imageInput, splitForProxy } from '../server/providers/claude.ts'
import { codexArgs } from '../server/providers/codex.ts'
import { transcript } from '../server/providers/types.ts'
import { parseChoice, type Choice } from '../server/router.ts'
import type { Settings } from '../shared/types.ts'

const vault = () => mkdtempSync(join(tmpdir(), 'olivia-vault-'))
const settings = (vaultPath: string): Settings => ({
  commands: [],
  assistant: { pcControl: true, documentsFolder: '', googleClientId: '', phone: false, startup: false, briefing: false, place: '', importantSenders: '', disabledPlugins: [], skills: [] },
  pxpipe: { enabled: false, path: '', port: 0 },
  providers: [], models: [], vaultPath, memoryFolder: 'Mem', autoMemory: true, userInstructions: '',
})

test('não deixa sair da vault', () => {
  const v = vault()
  assert.throws(() => inVault(v, '..', 'x.md'))
  assert.throws(() => inVault(v, 'C:\\Windows'))
  assert.equal(inVault(v, 'a/b.md'), join(v, 'a', 'b.md'))
})

test('separa os factos da resposta e ignora segredos', () => {
  const r = extractMemories('Feito.\n<memoria>Gosta de café</memoria><memoria>password: abc123</memoria>')
  assert.equal(r.visible, 'Feito.')
  assert.deepEqual(r.facts, ['Gosta de café'])
})

test('guarda e volta a ler a memória sem duplicar', async () => {
  const v = vault()
  await saveFacts(settings(v), undefined, ['Gosta de café'])
  await saveFacts(settings(v), undefined, ['Gosta de café'])
  const note = readFileSync(join(v, 'Mem', 'Memória geral.md'), 'utf8')
  assert.equal(note.split('Gosta de café').length, 2)
  assert.match(await loadMemory(settings(v), undefined), /Gosta de café/)
})

test('o modo chat não dá ferramentas; ficheiros e web nunca juntos', () => {
  const chat = claudeArgs({ model: 'opus', effort: 'high', mode: 'chat', web: false }, 's')
  assert.equal(chat[chat.indexOf('--tools') + 1], '')
  const flags = (mode: 'ask' | 'auto' | 'full') => claudeArgs({ model: 'opus', effort: null, mode, web: true }, 's').join(' ')
  assert.match(flags('ask'), /--permission-mode manual --permission-prompt-tool stdio/)
  assert.match(flags('auto'), /--permission-mode auto --permission-prompt-tool stdio/)
  assert.match(flags('full'), /--permission-mode bypassPermissions/)
  assert.ok(!flags('full').includes('permission-prompt-tool'))
  assert.ok(codexArgs({ model: 'm', effort: null, mode: 'full', web: false }).includes('--dangerously-bypass-approvals-and-sandbox'))
  assert.ok(codexArgs({ model: 'm', effort: null, mode: 'ask', web: true }).join(' ').includes('-s read-only'))
  const codexChat = codexArgs({ model: 'm', effort: 'low', mode: 'chat', web: false })
  assert.ok(codexChat.includes('shell_tool'))
  assert.equal(codexChat[codexChat.indexOf('-s') + 1], 'read-only')
  assert.ok(codexArgs({ model: 'm', effort: null, mode: 'auto', web: true }).includes('web_search="disabled"'))
})

test('o histórico vai na transcrição', () => {
  assert.equal(transcript([{ role: 'user', content: 'olá' }]), 'olá')
  const t = transcript([
    { role: 'user', content: 'a' },
    { role: 'assistant', content: 'b' },
    { role: 'user', content: 'c' },
  ])
  assert.match(t, /<assistente>\nb\n<\/assistente>/)
  assert.ok(t.endsWith('c'))
})

test('o modo Auto só aceita modelos da lista e ajusta o esforço', () => {
  const c = [{ model: { id: 'a:x', efforts: ['low', 'medium'] }, provider: {}, effort: 'medium' }] as unknown as Choice[]
  assert.equal(parseChoice('claro: {"model":"a:x","effort":"max"}', c)?.effort, 'medium')
  assert.equal(parseChoice('{"model":"outro","effort":"low"}', c), null)
  assert.equal(parseChoice('não sei', c), null)
})

test('o PxPipe só é usado pelo Codex quando há endereço', () => {
  const base = { model: 'm', effort: null, mode: 'chat', web: false } as const
  assert.ok(!codexArgs(base).join(' ').includes('pxpipe'))
  assert.match(codexArgs({ ...base, proxy: 'http://127.0.0.1:1' }).join(' '), /127\.0\.0\.1:1\/backend-api\/codex.*supports_websockets=false/)
})

test('com PxPipe o histórico antigo vai nas instruções e o pedido atual fica em texto', () => {
  const turns = ['a1', 'b1', 'a2', 'b2', 'a3'].map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }) as const)
  const split = splitForProxy('S', [...turns], true)
  assert.match(split.system, /a1[\s\S]*b1/)
  assert.ok(!split.system.includes('a3') && split.prompt.endsWith('a3') && !split.prompt.includes('a1'))
  assert.equal(splitForProxy('S', [...turns], false).system, 'S')
})

test('as imagens chegam ao Claude e ao Codex; dados inválidos são recusados', () => {
  const line = JSON.parse(imageInput('olha', ['data:image/png;base64,AAAA']))
  assert.equal(line.message.content[0].source.media_type, 'image/png')
  assert.throws(() => imageInput('x', ['data:text/html;base64,AAAA']))
  const args = codexArgs({ model: 'm', effort: null, mode: 'chat', web: false }, ['a.png'])
  assert.equal(args[args.indexOf('--image') + 1], 'a.png')
  assert.ok(args[args.indexOf('--image') + 2].startsWith('--'))
  assert.equal(args.at(-1), '-')
})

test('o editor de memória lê, grava e não sai da pasta', async () => {
  const s = settings(vault())
  await saveNote(s, { name: 'Mem/Memória geral.md', content: '- facto' })
  assert.deepEqual(await listNotes(s), [{ name: 'Mem/Memória geral.md', content: '- facto' }])
  await assert.rejects(saveNote(s, { name: '../../fora.md', content: 'x' }))
  await assert.rejects(saveNote(s, { name: 'x.txt', content: 'x' }))
})

test('um projeto novo ganha a sua pasta junto da memória, só pelo nome', async () => {
  const v = vault()
  const s = { ...settings(v), memoryFolder: 'Other Projects/OLIVIA/Memória do chat' }
  const project = { id: '1', name: 'Loja/Nova', instructions: '', vaultFolder: '', workdir: '', createdAt: 0 }
  assert.equal(projectFolder(s, project), 'Other Projects/OLIVIA/Loja-Nova')
  await createProjectFolder(s, project)
  await saveFacts(s, project, ['Vende café'])
  assert.match(readFileSync(join(v, 'Other Projects', 'OLIVIA', 'Loja-Nova', 'Memória — Loja-Nova.md'), 'utf8'), /Vende café/)
  assert.match(await loadMemory(s, project), /Vende café/)
})

test('o modo Auto não escolhe modelos que não conversam', async () => {
  const model = (id: string) => ({ id, providerId: 'x', model: id, label: id, efforts: [], enabled: true })
  const provider = { id: 'x', name: 'X', kind: 'openai' as const, enabled: true, allowMemory: false }
  const candidates = ['nvidia/embed-qa-4', 'nvidia/ai-synthetic-video-detector', 'nvidia/nemotron-3-ultra'].map((id) => ({
    model: model(id),
    provider,
    effort: null,
  }))
  const { route } = await import('../server/router.ts')
  const chosen = await route(candidates, [], {}, '.', new AbortController().signal)
  assert.equal(chosen.model.id, 'nvidia/nemotron-3-ultra')
})
