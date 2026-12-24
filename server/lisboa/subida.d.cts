export function simNao(texto: string): boolean
export function desvioSubida(
  saida: { pitch: Float32Array; voicing: Float32Array; energy: Float32Array; voice_ratio: Float32Array; durations: number[] },
  ids: number[],
  acento: number[],
  config: object,
): { desvio: Float32Array } | null
