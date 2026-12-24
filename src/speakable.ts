const MONTHS = 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ')
const ORDINALS = 'primeir segund terceir quart quint sext sétim oitav non décim'.split(' ')
/** «Hora» e «minuto» pedem géneros diferentes: uma, duas, vinte e uma. */
const HOURS: Record<string, string> = { '1': 'uma', '2': 'duas', '21': 'vinte e uma', '22': 'vinte e duas' }
const ABBREVIATIONS: [RegExp, string][] = [
  [/\bDra\./g, 'doutora'],
  [/\bDr\./g, 'doutor'],
  [/\bSra\./g, 'senhora'],
  [/\bSr\./g, 'senhor'],
  [/\bn\.º\s?/gi, 'número '],
  [/\b(?:p\. ?ex\.|e\.g\.|ex\.:)/gi, 'por exemplo'],
]
const hour = (h: string) => HOURS[String(Number(h))] ?? String(Number(h))
const euros = (whole: string, cents = '') =>
  `${whole} ${whole === '1' ? 'euro' : 'euros'}${Number(cents) ? ` e ${Number(cents)}` : ''}`

/** Escreve horas, datas, preços e abreviaturas como se dizem em Portugal. */
export function pronounceable(text: string) {
  for (const [short, long] of ABBREVIATIONS) text = text.replace(short, long)
  return text
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (all, d, m, y) => (MONTHS[m - 1] ? `${Number(d)} de ${MONTHS[m - 1]} de ${y}` : all))
    .replace(/\b([01]?\d|2[0-3])[:h]([0-5]\d)\b/g, (_, h, m) =>
      m === '00' ? `${hour(h)} ${Number(h) === 1 ? 'hora' : 'horas'}` : `${hour(h)} e ${Number(m)}`)
    .replace(/\b(\d{1,2})h\b/g, (_, h) => `${hour(h)} ${Number(h) === 1 ? 'hora' : 'horas'}`)
    .replace(/€\s?(\d+)(?:,(\d{2}))?/g, (_, w, c) => euros(w, c))
    .replace(/(\d+)(?:,(\d{2}))?\s?€/g, (_, w, c) => euros(w, c))
    .replace(/(?<![\p{L}\d])(10|[1-9])\.?([ºª])/gu, (_, n, g) => ORDINALS[n - 1] + (g === 'º' ? 'o' : 'a'))
    .replace(/(?<![\d.,/-])(\d{1,3})\s?[-–]\s?(\d{1,3})(?![\d/-])/g, '$1 a $2')
    .replace(/~\s?(?=\d)/g, 'cerca de ')
    .replace(/(\d)\s?min\b/g, '$1 minutos')
    .replace(/(\d)\s*°C/g, '$1 graus')
    .replace(/(\d)\s*km\/h/g, '$1 quilómetros por hora')
}

/** Transforma uma resposta em texto que soa bem lido em voz alta. */
export function speakable(markdown: string) {
  return pronounceable(
    markdown
      .replace(/```acao[\s\S]*?(```|$)/g, '')
      // Dos questionários leem-se só as perguntas.
      .replace(/```perguntas([\s\S]*?)```/g, (_, json: string) => [...json.matchAll(/"pergunta"\s*:\s*"([^"]*)"/g)].map((m) => m[1]).join(' '))
      .replace(/```teste[\s\S]*?(```|$)/g, ' O questionário está no ecrã. ')
      .replace(/```cartoes[\s\S]*?(```|$)/g, ' Os cartões estão no ecrã. ')
      .replace(/```[\s\S]*?```/g, ' O código está no ecrã. ')
      // Tabelas não se leem: ficam no ecrã.
      .replace(/(^\|.*\|[ \t]*$\n?)+/gm, ' A tabela está no ecrã.\n')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      // O «~» é markdown, mas antes de um número quer dizer «cerca de».
      .replace(/~\s?(?=\d)/g, 'cerca de ')
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
      // Um título ou item sem pontuação leva uma pausa.
      .replace(/^#{1,6}\s*(.*?)[.:]?\s*$/gm, '$1.')
      .replace(/\p{Extended_Pictographic}|️/gu, '')
      .replace(/[*_#`>|~]/g, '')
      .replace(/\s[—–]\s/g, ', ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n\s*/g, '\n')
      .trim()
  )
}
