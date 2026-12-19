import { useEffect, useRef } from 'react'

const RATIOS: Record<string, number> = { quadrado: 1, horizontal: 1344 / 768, vertical: 768 / 1344, retrato: 4 / 5, banner: 3, panoramico: 21 / 9 }
/** Distância entre pontos, em píxeis de ecrã. */
const GAP = 5

/** O que aparece no lugar da imagem enquanto ela é feita: uma malha de pontos irisados a ondular. */
function Dots({ shape }: { shape: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    const size = () => {
      const ratio = window.devicePixelRatio || 1
      width = el.clientWidth
      height = el.clientHeight
      el.width = Math.round(width * ratio)
      el.height = Math.round(height * ratio)
      g.setTransform(ratio, 0, 0, ratio, 0, 0)
    }

    const draw = (time: number) => {
      const t = time / 1000
      const light = document.documentElement.dataset.theme === 'light'
      g.clearRect(0, 0, width, height)
      for (let row = 0, y = GAP / 2; y < height; row++, y += GAP) {
        for (let x = (row % 2) * (GAP / 2) + GAP / 2; x < width; x += GAP) {
          const u = x / width
          const v = y / height
          // A maré: sobe e desce devagar, mais alta num lado do que no outro.
          const crest = 0.5 + 0.13 * Math.sin(u * 3.1 + t * 0.9) + 0.09 * Math.sin(u * 6.7 - t * 0.6)
          const depth = (v - crest + 0.22) / (1.22 - crest)
          if (depth <= 0) continue
          const ripple = 0.62 + 0.38 * Math.sin(u * 9 + v * 7 - t * 1.4 + 2 * Math.sin(v * 4 + t * 0.5))
          const alpha = Math.min(1, depth * depth * (3 - 2 * Math.min(depth, 1))) * ripple * 0.75
          if (alpha < 0.03) continue
          const hue = (u * 150 + v * 110 + t * 28 + (((x + y * 2) / GAP) % 3) * 105) % 360
          g.fillStyle = `hsla(${hue}, ${light ? 55 : 38}%, ${light ? 48 : 60}%, ${alpha})`
          g.fillRect(x - 1, y - 1, 2, 2)
        }
      }
    }

    let frame = 0
    const loop = (time: number) => {
      draw(time)
      frame = requestAnimationFrame(loop)
    }
    const watch = new ResizeObserver(() => {
      size()
      draw(still ? 0 : performance.now())
    })
    watch.observe(el)
    if (!still) frame = requestAnimationFrame(loop)
    // Com a conversa já no fim, o quadrado novo tem de ficar à vista.
    el.scrollIntoView({ block: 'nearest' })
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
    }
  }, [])

  const ratio = RATIOS[shape] ?? 1
  return (
    <div className="generating" role="status" aria-label="A criar a imagem" style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  )
}

/** Uma malha por cada imagem que vai ser feita. */
export function Generating({ shape, count = 1 }: { shape: string; count?: number }) {
  const ratio = RATIOS[shape] ?? 1
  return (
    <div className={count > 1 ? 'generating-set many' : 'generating-set'} style={{ maxWidth: count > 1 ? 560 : Math.min(380, 420 * ratio) * (ratio > 1 ? 1.25 : 1) }}>
      {Array.from({ length: count }, (_, i) => (
        <Dots key={i} shape={shape} />
      ))}
    </div>
  )
}
