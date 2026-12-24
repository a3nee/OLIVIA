/** O que se faz ao som antes de o transcrever e ao texto depois. Sem browser, para se poder testar. */
const RATE = 16_000
/** Pedaços maiores do que isto gastam memória sem ganhar certeza. */
const WINDOW = 28

/** O que um modelo de fala inventa quando ouve ruído: vem das legendas com que se treinam. */
const INVENTED =
  /^(legendas? (pela|por|da)\b.*|.*amara\.org.*|(muito )?obrigad[oa] por (assistir|verem?|terem assistido).*|inscreva-se no canal.*|\W*(m[uú]sica|aplausos|sil[eê]ncio|risos|e a[ií])\W*|\W+)$/i

export const clean = (text: string) => (INVENTED.test(text.trim()) ? '' : text.trim())

/** Tira os «hum» e os «ãh» e faz as mudanças de linha que se pedem a ditar. */
export function tidy(text: string) {
  const out = text
    .replace(/(^|[\s,])(?:h+u+m+|hã+|ã+h+|e+h+|a+h+n+|u+h+)(?:\.{3}|…|,)?(?=\s|[.!?]|$)/giu, '$1')
    .replace(/[\s,]*(?<!\p{L})(?:novo par[aá]grafo|par[aá]grafo novo)(?!\p{L})[\s,.:]*/giu, '\n\n')
    .replace(/[\s,]*(?<!\p{L})(?:nova linha|muda de linha)(?!\p{L})[\s,.:]*/giu, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.!?])/g, '$1')
    .replace(/^[\s,]+|\s+$/g, '')
  return out.replace(/(^|\n)(\p{Ll})/gu, (all, start, letter) => (start || out !== text ? start + letter.toUpperCase() : all))
}

/** Quem fala baixo chega ao modelo com o volume de quem fala bem, mesmo que haja um estalido alto. */
export function normalize(audio: Float32Array) {
  const loud = Float32Array.from({ length: Math.min(audio.length, 8000) }, (_, i) =>
    Math.abs(audio[Math.floor((i * audio.length) / Math.min(audio.length, 8000))])).sort()
  const peak = loud[Math.floor(loud.length * 0.995)] ?? 0
  if (!peak || peak >= 0.4) return
  const gain = Math.min(40, 0.7 / peak)
  for (let i = 0; i < audio.length; i++) audio[i] = Math.max(-1, Math.min(1, audio[i] * gain))
}

/** Parte uma gravação longa nos momentos mais calados, para nenhuma palavra ficar ao meio. */
export function pieces(audio: Float32Array): Float32Array[] {
  const out: Float32Array[] = []
  const block = RATE / 50
  let from = 0
  while (audio.length - from > WINDOW * RATE) {
    let best = from + WINDOW * RATE
    let least = Infinity
    for (let at = from + (WINDOW - 10) * RATE; at + 10 * block <= from + WINDOW * RATE; at += block) {
      let sum = 0
      for (let i = at; i < at + 10 * block; i++) sum += audio[i] * audio[i]
      if (sum < least) [least, best] = [sum, at + 5 * block]
    }
    out.push(audio.slice(from, best))
    from = best
  }
  out.push(audio.slice(from))
  return out
}

/** Pares que só mudam na escrita ou na forma: a palavra dita é a mesma. */
const SPELLING: [RegExp, string][] = [
  [/(?<!\p{L})(d|n)e fato(?!\p{L})/giu, '$1e facto'],
  [/(?<!\p{L})(o|os|esse|este|um) fato (de|que) (?=é|ser|ter|não|a |o |eu|ele|ela)/giu, '$1 facto $2 '],
  [/(?<!\p{L})(e)quipe(s?)(?!\p{L})/giu, '$1quipa$2'],
  [/(?<!\p{L})(c)ontato(s?)(?!\p{L})/giu, '$1ontacto$2'],
  [/(?<!\p{L})(r)egistro(s?)(?!\p{L})/giu, '$1egisto$2'],
  [/(?<!\p{L})(b)ebê(s?)(?!\p{L})/giu, '$1ebé$2'],
]
/** Estas escrevem-se com circunflexo também em Portugal. */
const KEEP = /^(estômago|fêmea|sêmola)s?$/i

/** O modelo também aprendeu com brasileiros: «econômico» passa a «económico». */
export function european(text: string) {
  for (const [from, to] of SPELLING) text = text.replace(from, to)
  return text.replace(/\p{L}+/gu, (word) =>
    KEEP.test(word) ? word : word.replace(/[êô](?=[mn][aeiou])/gi, (v) => ({ ê: 'é', ô: 'ó', Ê: 'É', Ô: 'Ó' })[v]!))
}
