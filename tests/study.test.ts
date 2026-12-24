import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { check, parseQuiz, shuffled, studyPrompt } from '../shared/study.ts'
import { speakable } from '../src/speakable.ts'

process.env.OLIVIA_DATA = mkdtempSync(join(tmpdir(), 'olivia-data-'))
const { STYLE } = await import('../server/prompt.ts')
const { parseGrades } = await import('../server/study.ts')
const { artifactsFrom, studyFrom } = await import('../server/artifacts.ts')
const { textFrom } = await import('../server/documents.ts')

const source = JSON.stringify({
  titulo: 'T',
  perguntas: [
    { tipo: 'escolha', pergunta: 'A?', opcoes: ['um', 'dois', 'três'], certa: 'Dois.', porque: 'sim', erradas: { UM: 'não' } },
    { tipo: 'varias', pergunta: 'B?', opcoes: ['a', 'b', 'c'], certa: ['a', 'c'] },
    { tipo: 'vf', pergunta: 'C?', certa: false },
    { tipo: 'curta', pergunta: 'D?', certa: 'Dióxido de carbono' },
    { tipo: 'escolha', pergunta: 'sem certa', opcoes: ['x', 'y'], certa: 'z' },
  ],
})

test('o exemplo dado ao modelo é um questionário válido', () => {
  const quiz = parseQuiz(/```teste\n([\s\S]*?)```/.exec(STYLE)![1])!
  assert.deepEqual(quiz.perguntas.map((q) => q.tipo), ['escolha', 'escolha', 'curta'])
  assert.equal(Object.keys(quiz.perguntas[0].erradas).length, 3)
})

test('lê o questionário e deixa de fora perguntas sem resposta certa', () => {
  const quiz = parseQuiz(source)!
  assert.equal(quiz.perguntas.length, 4)
  assert.deepEqual(quiz.perguntas[0].certas, ['dois'])
  assert.deepEqual(quiz.perguntas[0].erradas, { um: 'não' })
  assert.deepEqual(quiz.perguntas[2].certas, ['Falso'])
  assert.equal(parseQuiz(source.slice(0, -5)), null)
  assert.ok(parseQuiz('[{"tipo":"vf","pergunta":"x","certa":"Verdadeiro",},]'))
})

test('corrige as respostas; as escritas só quando não há dúvida', () => {
  const [a, b, , d] = parseQuiz(source)!.perguntas
  assert.deepEqual(check(a, ['dois']), { certa: true })
  assert.deepEqual(check(a, []), { certa: false })
  assert.deepEqual(check(b, ['c', 'a']), { certa: true })
  assert.deepEqual(check(b, ['a']), { certa: false })
  assert.deepEqual(check(d, ['dioxido de carbono.']), { certa: true })
  assert.equal(check(d, ['CO2']), null)
  assert.deepEqual([...shuffled(a)].sort(), [...a.opcoes].sort())
  assert.deepEqual(shuffled(a), shuffled(a))
})

test('a correção do modelo só vale se trouxer todas as respostas', () => {
  assert.deepEqual(parseGrades('Aqui: [{"certa":true,"nota":""}]', 1), [{ certa: true, nota: '' }])
  assert.throws(() => parseGrades('[{"certa":true}]', 2))
  assert.throws(() => parseGrades('não sei', 1))
})

test('o pedido leva a disciplina e a matéria', () => {
  const text = studyPrompt({ kind: 'teste', subject: 'Biologia', year: '10.º ano', matter: 'células', count: 5, level: 'média', written: false, files: 1 })
  assert.match(text, /^Questionário sobre Biologia \(10\.º ano\)/)
  assert.match(text, /5 perguntas[\s\S]*células[\s\S]*anexei/)
})

test('questionários ficam em Estudar, não em Artifacts, e não se leem em voz alta', () => {
  const content = 'Aqui está.\n\n```teste\n' + JSON.stringify(JSON.parse(source), null, 1) + '\n```\n\n```cartoes\na :: b\n```'
  const message = { id: 'm', conversationId: 'c', role: 'assistant' as const, content, attachments: [], activity: [], saved: [], modelLabel: '', effort: null, error: '', createdAt: 1 }
  assert.deepEqual(studyFrom({ id: 'c', title: 'x' }, [message]).map((s) => [s.kind, s.title, s.count]), [['teste', 'T', 4], ['cartoes', 'x', 1]])
  assert.equal(artifactsFrom({ id: 'c', title: 'x' }, [message]).length, 0)
  assert.doesNotMatch(speakable(content), /pergunta"|dois/)
})

test('lê o texto de um PDF anexado', async () => {
  const stream = 'BT /F1 24 Tf 72 700 Td (Fotossintese) Tj ET'
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
  let pdf = '%PDF-1.4\n'
  const at = parts.map((p, i) => {
    const start = pdf.length
    pdf += `${i + 1} 0 obj${p}endobj\n`
    return start
  })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`
  assert.match(await textFrom('a.pdf', Buffer.from(pdf)), /Fotossintese/)
})
