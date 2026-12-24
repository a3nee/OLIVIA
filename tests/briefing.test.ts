import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Briefing } from '../shared/types.ts'
import { nextOf, summarize, timeline, until } from '../shared/daySummary.ts'

const day = (over: Partial<Briefing> = {}): Briefing => ({ weather: null, events: null, unread: null, reminders: [], routines: [], ...over })

test('resumo do dia: próximo compromisso, chuva e e-mails', () => {
  const text = summarize(
    day({
      events: [
        { time: '09:00', title: 'Ginásio', place: '', past: true },
        { time: '15:30', title: 'Dentista', place: '', past: false },
      ],
      weather: { place: 'Lisboa', now: 12, feels: 10, code: 61, min: 9, max: 15, rain: 80 },
      unread: 3,
      reminders: [{ time: '18:00', text: 'Ligar ao João' }],
    }),
    9,
  )
  assert.match(text, /Tens 1 compromisso hoje, o próximo às 15:30: Dentista\./)
  assert.match(text, /Há 1 coisa para fazer\./)
  assert.match(text, /Máxima de 15° e mínima de 9°, e vai chover \(80%\): leva guarda-chuva\./)
  assert.match(text, /Tens 3 e-mails por ler\./)
})

test('resumo do dia: agenda livre, à tarde diz a temperatura de agora', () => {
  const text = summarize(day({ events: [], weather: { place: 'Porto', now: 31, feels: 33, code: 0, min: 20, max: 34, rain: 0 } }), 16)
  assert.equal(text, 'Tens a agenda livre hoje. Agora estão 31°: vai estar calor, bebe água.')
})

test('resumo do dia: sem nada ligado fica vazio', () => {
  assert.equal(summarize(day(), 9), '')
})

test('resumo do dia: uma rotina que já passou não está por fazer', () => {
  const data = day({ routines: [{ time: '08:00', text: 'Resumo da manhã' }, { time: '21:00', text: 'Diário' }] })
  assert.match(summarize(data, 13), /Há 1 coisa para fazer\./)
  assert.equal(summarize(data, 21, 30), '')
})

test('resumo do dia: ao fim do dia fala de amanhã', () => {
  const at = (label: string, min: number, max: number, rain: number) => ({ label, code: 3, min, max, rain })
  const text = summarize(
    day({
      tomorrow: [{ time: 'Dia inteiro', text: 'Feriado' }, { time: '09:30', text: 'Reunião' }],
      weather: { place: 'Porto', now: 12, feels: 11, code: 3, min: 9, max: 16, rain: 0, days: [at('Hoje', 9, 16, 0), at('Amanhã', 3, 11, 10)] },
    }),
    21,
  )
  assert.equal(text, 'Amanhã começas às 09:30: Reunião. Amanhã, máxima de 11° e mínima de 3°: vai estar frio, agasalha-te.')
})

test('linha do tempo: junta tudo por horas, e o seguinte é o primeiro que ainda não passou', () => {
  const list = timeline(
    day({
      events: [
        { time: '09:00', title: 'Reunião', place: '', past: true },
        { time: '15:30', title: 'Dentista', place: 'Baixa', past: false },
        { time: 'Dia inteiro', title: 'Anos da Rita', place: '', past: false },
      ],
      reminders: [{ time: '14:00', text: 'Ligar ao João' }],
      routines: [{ time: '08:00', text: 'Resumo da manhã' }],
    }),
    '13:05',
  )
  assert.deepEqual(list.map((m) => m.time), ['Dia inteiro', '08:00', '09:00', '14:00', '15:30'])
  assert.equal(nextOf(list)?.text, 'Ligar ao João')
  assert.equal(until('14:00', '13:05'), 'daqui a 55 min')
  assert.equal(until('15:30', '13:25'), 'daqui a 2 h 05')
  assert.equal(until('15:05', '13:05'), 'daqui a 2 h')
  assert.equal(until('13:05', '13:05'), 'agora')
})
