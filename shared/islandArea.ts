/** Onde está a ilha dentro da janela dela, em píxeis da página. */
export interface Area {
  x: number
  y: number
  width: number
  height: number
}

/** Só aceita medidas verdadeiras, vindas da página. */
export function cleanArea(value: unknown): Area | null {
  const v = (value ?? {}) as Record<string, unknown>
  const ok = [v.x, v.y, v.width, v.height].every((n) => typeof n === 'number' && Number.isFinite(n))
  return ok ? { x: v.x, y: v.y, width: v.width, height: v.height } as Area : null
}

/**
 * Se o rato está em cima da ilha. Quem já lá está pode subir até ao topo do ecrã sem sair,
 * para se poder arrastar a ilha para cima.
 */
export function overIsland(point: { x: number; y: number }, corner: { x: number; y: number }, area: Area, zoom: number, inside: boolean) {
  const x = (point.x - corner.x) / zoom
  const y = (point.y - corner.y) / zoom
  return x >= area.x && x < area.x + area.width && y >= (inside ? 0 : area.y) && y < area.y + area.height
}
