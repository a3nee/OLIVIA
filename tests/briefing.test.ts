import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Briefing } from '../shared/types.ts'
import { summarize } from '../shared/daySummary.ts'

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
