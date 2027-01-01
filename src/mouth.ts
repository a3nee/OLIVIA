/** A forma da boca, à parte do desenho da cara. Aqui segue o volume da voz; com a F07 segue cada som (ver shared/sounds.ts). */
export interface Mouth {
  /** De 0 (fechada) a 1 (bem aberta). */
  open: number
  /** De 0 (redonda, como num «u») a 1 (esticada, como num «i»). */
  width: number
}

export const REST: Mouth = { open: 0, width: 0.62 }

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** A boca para este volume (0 a 1). Uma voz normal anda à volta de 0,3. */
export function mouthFor(level: number, seconds: number): Mouth {
  // O ruído de fundo da gravação não abre a boca.
  const open = clamp((level - 0.05) * 1.9)
  if (!open) return REST
  // Só com o volume não se sabe que som é: a largura vai variando, para não abrir sempre igual.
  return { open, width: clamp(0.5 + 0.26 * Math.sin(seconds * 7.3) + 0.14 * Math.sin(seconds * 12.1)) }
}

/** Volume a fingir, com o ritmo de sílabas, para as vozes que não se conseguem medir. */
export const pretendLevel = (seconds: number) =>
  Math.max(0, 0.3 * Math.sin(seconds * 15) + 0.16 * Math.sin(seconds * 9.1) + 0.08)

/** Aproxima-se da forma pedida: abre depressa e fecha um pouco mais devagar. */
export function follow(now: Mouth, target: Mouth, elapsed: number): Mouth {
  const step = (rate: number) => 1 - Math.exp(-elapsed * rate)
  const open = now.open + (target.open - now.open) * step(target.open > now.open ? 34 : 20)
  return { open: open < 0.004 && !target.open ? 0 : open, width: now.width + (target.width - now.width) * step(14) }
}

/** O contorno dos lábios, centrado em (0, 0). Fechada, é um sorriso numa só linha. */
export function mouthPath({ open, width }: Mouth) {
  const half = 19 + width * 15 - open * 4
  const corner = -3 * (1 - open)
  const top = 6 - open * 15
  const bottom = 6 + open * 30
  const n = (v: number) => v.toFixed(1)
  const c = n(half * 0.55)
  return `M${n(-half)} ${n(corner)}C-${c} ${n(top)} ${c} ${n(top)} ${n(half)} ${n(corner)}C${c} ${n(bottom)} -${c} ${n(bottom)} ${n(-half)} ${n(corner)}Z`
}
