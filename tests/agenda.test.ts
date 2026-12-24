import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { AgendaItem, Lesson, Notice } from '../shared/types.ts'

process.env.OLIVIA_DATA = mkdtempSync(join(tmpdir(), 'olivia-agenda-'))
const { dayEntries, findItems, holiday, inDays, readDate, readDay, readLessons, readTime, warningFor } = await import('../shared/agenda.ts')
const { runAction, actionsNote } = await import('../server/actions.ts')
const { agendaText, warnAhead } = await import('../server/agenda.ts')
const { briefing } = await import('../server/briefing.ts')
const { agendaItems, breaks, lessons } = await import('../server/db.ts')
const { summarize } = await import('../shared/daySummary.ts')

const TIMETABLE = [
  { dia: 'Segunda-feira', inicio: '8h30', fim: '9h20', disciplina: 'Português', sala: 'B12' },
  { dia: '6ª', inicio: '10:05', fim: '11:35', disciplina: 'Matemática A', sala: 'C3' },
]
const yes = async () => true
const run = (call: object, approve: (tool: string, detail: string) => Promise<boolean> = yes, watched = false) => runAction(call, 'app', watched, approve)
const clear = () => {
  lessons.replace([])
  for (const i of agendaItems.list()) agendaItems.remove(i.id)
  for (const b of breaks.list()) breaks.remove(b.id)
}
const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({ id: 'a', kind: 'teste', title: 'Teste de Matemática', subject: 'Matemática', date: '2027-01-15', start: '10:05', end: '11:35', place: '', ...over })

test('agenda: lê dias, horas e datas como vêm num horário', () => {
  assert.deepEqual(['segunda', 'Terça-feira', '4ª', '5.ª feira', 'SEX', 'sábado', 0].map(readDay), [1, 2, 3, 4, 5, 6, 0])
  assert.deepEqual(['', 'x', '7ª', 9].map(readDay), [-1, -1, -1, -1])
  assert.deepEqual(['8h30', '08:30', '8.30', '9h', '25:00', 'manhã'].map(readTime), ['08:30', '08:30', '08:30', '09:00', '', ''])
  assert.equal(readDate('2027-02-30'), '')
  assert.equal(readDate('2027-01-15T10:00'), '2027-01-15')
})

test('agenda: um horário mal lido é recusado, com a razão', () => {
  assert.throws(() => readLessons([]), /não tem aulas/)
  assert.throws(() => readLessons([{ dia: 'segunda', inicio: '10:00', fim: '09:00', disciplina: 'Física' }]), /Física, segunda: as horas/)
  assert.throws(() => readLessons([{ inicio: '10:00', fim: '11:00', disciplina: 'Física' }]), /falta o dia/)
})

test('agenda: feriados nacionais, com os que dependem da Páscoa', () => {
  assert.equal(holiday('2026-12-25'), 'Natal')
  assert.equal(holiday('2027-03-26'), 'Sexta-feira Santa')
  assert.equal(holiday('2027-05-27'), 'Corpo de Deus')
  assert.equal(holiday('2027-01-15'), '')
})

test('agenda: o teste ocupa a aula, e nas férias não há aulas mas há testes', () => {
  const own = { lessons: [{ id: 'l', day: 5, start: '10:05', end: '11:35', subject: 'Matemática A', place: '' }, { id: 'm', day: 5, start: '12:00', end: '12:50', subject: 'Inglês', place: '' }] as Lesson[], items: [item()], breaks: [] }
  assert.deepEqual(dayEntries(own, '2027-01-15').map((e) => e.title), ['Teste de Matemática', 'Inglês'])
  assert.deepEqual(dayEntries(own, '2027-01-22').map((e) => e.title), ['Matemática A', 'Inglês'])
  const off = { ...own, breaks: [{ id: 'b', from: '2027-01-10', to: '2027-01-22', name: 'Pausa' }] }
  assert.deepEqual(dayEntries(off, '2027-01-15').map((e) => e.title), ['Teste de Matemática'])
  assert.deepEqual(dayEntries(off, '2027-01-22'), [])
})

test('agenda: avisa na véspera à tarde e na manhã do dia, uma vez cada', () => {
  const at = (t: string) => new Date(`${t}:00`)
  assert.equal(warningFor(item(), at('2027-01-14T17:59')), undefined)
  assert.equal(warningFor(item(), at('2027-01-14T18:00')), 'vespera')
  assert.equal(warningFor(item({ warned: 'vespera' }), at('2027-01-14T19:00')), undefined)
  assert.equal(warningFor(item({ warned: 'vespera' }), at('2027-01-15T07:30')), 'dia')
  assert.equal(warningFor(item({ warned: 'vespera' }), at('2027-01-15T10:30')), undefined)
  assert.equal(warningFor(item({ kind: 'evento' }), at('2027-01-14T19:00')), undefined)
  agendaItems.save(item())
  const said: Notice[] = []
  for (const t of ['2027-01-14T18:00', '2027-01-14T18:01', '2027-01-15T08:00', '2027-01-15T08:01']) warnAhead((n) => said.push(n), at(t))
  assert.deepEqual(said.map((n) => n.title), ['Amanhã tens teste', 'Hoje tens teste'])
  assert.match(said[0].text, /Teste de Matemática, às 10:05/)
  clear()
})

test('agenda: o horário só se guarda depois de a pessoa confirmar a lista', async () => {
  let shown = ''
  const no = await run({ acao: 'horario.guardar', aulas: TIMETABLE }, async (_, detail) => ((shown = detail), false))
  assert.equal(no.ok, false)
  assert.equal(shown, 'Segunda\n08:30–09:20 Português (B12)\n\nSexta\n10:05–11:35 Matemática A (C3)')
  assert.equal(lessons.list().length, 0)
  assert.equal((await run({ acao: 'horario.guardar', aulas: TIMETABLE })).ok, true)
  assert.equal(lessons.list().length, 2)
  // Um horário novo troca o antigo; um estragado deixa-o como estava.
  assert.equal((await run({ acao: 'horario.guardar', aulas: [{}] })).ok, false)
  assert.equal(lessons.list().length, 2)
  clear()
})

test('agenda: um teste dito na conversa fica à hora da aula, muda de dia e apaga-se', async () => {
  await run({ acao: 'horario.guardar', aulas: TIMETABLE })
  const friday = new Date()
  friday.setDate(friday.getDate() + ((5 - friday.getDay() + 7) % 7) + 14)
  const key = friday.toLocaleDateString('sv-SE')
  const made = await run({ acao: 'agenda.criar', tipo: 'teste', disciplina: 'Matemática', dia: key })
  assert.match(made.show!, /Teste de Matemática, sexta-feira, .* às 10:05 \(C3\)/)
  await run({ acao: 'agenda.criar', tipo: 'teste', disciplina: 'Matemática', dia: key })
  assert.equal(agendaItems.list().length, 1)
  const monday = new Date(friday)
  monday.setDate(monday.getDate() + 3)
  const moved = await run({ acao: 'agenda.mudar', sobre: 'teste de matemática', dia: monday.toLocaleDateString('sv-SE') })
  assert.equal(moved.ok, true)
  assert.equal(agendaItems.list()[0].start, '')
  assert.equal((await run({ acao: 'agenda.criar', tipo: 'teste', disciplina: 'Física', dia: '2020-01-01' })).ok, false)
  await run({ acao: 'agenda.criar', tipo: 'teste', dia: key })
  await run({ acao: 'agenda.criar', tipo: 'teste', dia: key, disciplina: 'Inglês' })
  assert.equal(agendaItems.list().filter((i) => i.date === key).length, 1)
  const named = await run({ acao: 'agenda.mudar', sobre: 'teste', em: key, disciplina: 'Português' })
  assert.match(named.show!, /Teste de Português/)
  await run({ acao: 'agenda.apagar', sobre: 'português' })
  assert.equal((await run({ acao: 'agenda.apagar', sobre: 'inglês' })).ok, false)
  assert.equal((await run({ acao: 'agenda.apagar', sobre: 'matemática' })).ok, true)
  assert.equal(agendaItems.list().length, 0)
  clear()
})

test('agenda: sem Google aparece no resumo do dia e nas respostas', async () => {
  const now = new Date('2027-01-15T08:00:00')
  assert.equal((await briefing('', now)).events, null)
  await run({ acao: 'horario.guardar', aulas: TIMETABLE })
  assert.match(summarize(await briefing('', now), 8), /Tens 1 aula hoje, às 10:05: Matemática A\./)
  agendaItems.save(item())
  agendaItems.save(item({ id: 'b', title: 'Teste de Física', subject: 'Física', date: '2027-01-16', start: '' }))
  const text = summarize(await briefing('', now), 8)
  assert.match(text, /^Hoje tens teste de Matemática às 10:05\./)
  assert.match(text, /Teste de Física é amanhã\./)
  const read = await agendaText('2027-01-15', '2027-01-18', false)
  assert.match(read, /10:05 Teste de Matemática \[teste\]/)
  assert.match(read, /18 de janeiro: 08:30 Português \[aula\] \(B12\)/)
  assert.match(actionsNote('app'), /horario\.guardar/)
  assert.doesNotMatch(actionsNote('phone'), /horario\.guardar/)
  clear()
})

test('agenda: encontra pelo que a pessoa disser, e nada quando não diz nada', () => {
  const list = [item(), item({ id: 'b', title: 'Trabalho de Filosofia', subject: 'Filosofia', kind: 'trabalho', date: '2027-01-20' })]
  assert.deepEqual(findItems(list, 'o teste de matematica').map((i) => i.id), ['a'])
  assert.deepEqual(findItems(list, '', '2027-01-20').map((i) => i.id), ['b'])
  assert.deepEqual(findItems(list, ''), [])
  assert.deepEqual([0, 1, 3].map(inDays), ['hoje', 'amanhã', 'daqui a 3 dias'])
})
