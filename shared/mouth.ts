/** Os sons da fala, com o seu tempo, e a forma que a boca toma em cada um. */

/** Um som da voz (alfabeto fonético; vazio é silêncio) e quando acaba, em milissegundos desde o início do áudio. */
export interface Sound {
  sound: string
  end: number
}

/** Cabeçalho da resposta de /api/speak onde vão os sons; só a voz F07 os tem. */
export const SOUNDS_HEADER = 'X-Olivia-Sounds'
/** Um cabeçalho maior do que isto pode ser recusado pelo caminho. Sem ele a boca segue o volume. */
const MAX_HEADER = 12_000

/** Os sons num cabeçalho, que só aceita ASCII; vazio se não houver ou se não couberem. */
export function encodeSounds(sounds: Sound[] = []) {
  const text = encodeURI(sounds.map(({ sound, end }) => `${sound}:${end}`).join(','))
  return text.length > MAX_HEADER ? '' : text
}

export function decodeSounds(header: string | null): Sound[] {
  if (!header) return []
  try {
    const sounds = decodeURI(header)
      .split(',')
      .map((part) => ({ sound: part.split(':')[0], end: Number(part.split(':')[1]) }))
    return sounds.every(({ end }) => Number.isFinite(end)) ? sounds : []
  } catch {
    return []
  }
}

export type MouthShape = 'rest' | 'closed' | 'teeth' | 'tongue' | 'mid' | 'wide' | 'open' | 'round' | 'pucker'

export interface Mouth {
  shape: MouthShape
  /** De 0 (fechada) a 1 (toda aberta). */
  open: number
  /** De 0 (lábios em bico) a 1 (lábios esticados); 0,5 é o normal. */
  width: number
}

const SHAPES: Record<MouthShape, Omit<Mouth, 'shape'>> = {
  rest: { open: 0, width: 0.5 },
  closed: { open: 0, width: 0.5 },
  teeth: { open: 0.12, width: 0.55 },
  tongue: { open: 0.25, width: 0.6 },
  mid: { open: 0.4, width: 0.5 },
  wide: { open: 0.35, width: 0.95 },
  open: { open: 1, width: 0.65 },
  round: { open: 0.6, width: 0.25 },
  pucker: { open: 0.25, width: 0.05 },
}

/** Os sons da F07 (os «symbols» de server/lisboa/tabelas.json) por forma da boca. */
const SOUNDS: [MouthShape, string[]][] = [
  ['closed', ['p', 'b', 'm']],
  ['teeth', ['f', 'v']],
  ['tongue', ['t', 'd', 's', 'z', 'n', 'ɲ', 'l', 'ʎ', 'ɾ']],
  ['mid', ['k', 'ɡ', 'ʁ', 'ɐ', 'ɨ', 'ɐ̃']],
  ['wide', ['i', 'e', 'j', 'ĩ', 'ẽ']],
  ['open', ['a', 'ɛ']],
  ['round', ['ɔ', 'o', 'õ']],
  ['pucker', ['u', 'w', 'ũ', 'ʃ', 'ʒ']],
]
/** O til pode vir junto à letra ou à parte (o modelo usa as duas formas): compara-se sempre à parte. */
const plain = (sound: string) => sound.normalize('NFD')
const SHAPE_OF = new Map(SOUNDS.flatMap(([shape, sounds]) => sounds.map((sound) => [plain(sound), shape] as const)))

/** O «ão» é um som só na voz, mas a boca começa aberta e acaba em bico. */
const DIPHTHONG = plain('ɐ̃ʊ̃')

/** A forma de um som; um som desconhecido fica com a boca entreaberta. */
export const shapeOf = (sound: string): MouthShape => (sound ? (SHAPE_OF.get(plain(sound)) ?? 'mid') : 'rest')

export interface MouthMove {
  shape: MouthShape
  end: number
}

/** Os sons passados a formas da boca, com as iguais seguidas juntas. */
export function mouthMoves(sounds: Sound[]): MouthMove[] {
  const moves: MouthMove[] = []
  const add = (shape: MouthShape, end: number) => {
    const last = moves.at(-1)
    if (last?.shape === shape) last.end = end
    else if (end > (last?.end ?? 0)) moves.push({ shape, end })
  }
  let start = 0
  for (const { sound, end } of sounds) {
    if (plain(sound) === DIPHTHONG) {
      add('mid', (start + end) / 2)
      add('pucker', end)
    } else add(shapeOf(sound), end)
    start = end
  }
  return moves
}

/** Metade do tempo que a boca leva a passar de uma forma para a seguinte, em milissegundos. */
const BLEND = 40

/** A boca num instante do áudio. Passa de uma forma para a outra sem saltos, mas chega sempre a cada uma. */
export function mouthAt(moves: MouthMove[], ms: number): Mouth {
  const i = moves.findIndex((move) => ms < move.end)
  if (i < 0 || ms < 0) return { shape: 'rest', ...SHAPES.rest }
  const { shape, end } = moves[i]
  const length = (k: number) => moves[k].end - (moves[k - 1]?.end ?? 0)
  const here = SHAPES[shape]
  /** Mistura com a forma do lado: metade na fronteira, nada a partir de «reach». */
  const toward = (k: number, distance: number): Mouth | undefined => {
    if (!moves[k]) return
    const reach = Math.min(BLEND, length(i) / 2, length(k) / 2)
    if (distance >= reach) return
    const part = 0.5 * (1 - distance / reach)
    const there = SHAPES[moves[k].shape]
    return { shape, open: here.open + (there.open - here.open) * part, width: here.width + (there.width - here.width) * part }
  }
  return toward(i - 1, ms - (end - length(i))) ?? toward(i + 1, end - ms) ?? { shape, ...here }
}

/** A boca quando só se sabe o volume, de 0 a 1. */
export const mouthFromLevel = (level: number): Mouth =>
  level < 0.05 ? { shape: 'rest', ...SHAPES.rest } : { shape: level < 0.5 ? 'mid' : 'open', open: level, width: 0.5 }
