import { useEffect, useRef, useState } from 'react'
import type { Head, Mood } from '../head.ts'
import { createLips } from '../lipsync.ts'
import { FlatFace } from './FlatFace.tsx'

const still = matchMedia('(prefers-reduced-motion: reduce)')

/** A cara da Olivia em 3D. A boca segue a voz; a cabeça e os olhos seguem o rato e o que ela está a fazer. */
export function Face({ mood }: { mood: Mood }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(mood)
  latest.current = mood
  const [flat, setFlat] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (flat) return
    const el = canvas.current!
    let head: Head | undefined
    let gone = false
    let frame = 0
    const look = { x: 0, y: 0 }
    const size = new ResizeObserver(() => head?.resize(el.clientWidth, el.clientHeight))
    const paint = () => head?.accent(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
    // O tema e a cor de destaque mudam nos atributos do <html>.
    const theme = new MutationObserver(paint)
    const follow = (e: PointerEvent) => {
      const at = el.getBoundingClientRect()
      const within = (v: number) => Math.min(1, Math.max(-1, v))
      look.x = still.matches ? 0 : within((e.clientX - at.left - at.width / 2) / 600)
      look.y = still.matches ? 0 : within((e.clientY - at.top - at.height / 2) / 400)
    }
    const fail = (e: unknown) => {
      if (gone) return
      console.warn('Sem 3D, fica a cara desenhada:', e)
      setFlat(true)
    }
    const lost = () => fail('a placa gráfica deixou de responder')
    el.addEventListener('webglcontextlost', lost)

    // O 3D só é carregado quando se abre esta aba.
    import('../head.ts')
      .then(({ createHead }) => {
        if (gone) return
        head = createHead(el)
        head.resize(el.clientWidth, el.clientHeight)
        paint()
        size.observe(el)
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] })
        window.addEventListener('pointermove', follow)
        const lips = createLips()
        let since = 0
        let drawn = 0
        const loop = (now: number) => {
          // Menos de 20 imagens por segundo: a boca já não acompanhava a voz.
          if (now - since > 1500) {
            // Um intervalo enorme é a janela ter estado escondida, não lentidão.
            if (since && now - since < 3000 && drawn < 30) head!.lighter()
            since = now
            drawn = 0
          }
          drawn++
          const mouth = lips(now / 1000)
          el.dataset.open = mouth.open.toFixed(2)
          head!.render(now / 1000, mouth, latest.current, look, still.matches)
          frame = requestAnimationFrame(loop)
        }
        frame = requestAnimationFrame(loop)
        setReady(true)
      })
      .catch(fail)

    return () => {
      gone = true
      cancelAnimationFrame(frame)
      size.disconnect()
      theme.disconnect()
      window.removeEventListener('pointermove', follow)
      el.removeEventListener('webglcontextlost', lost)
      head?.dispose()
    }
  }, [flat])

  if (flat) return <FlatFace mood={mood} />
  return <canvas ref={canvas} className={`face-3d ${mood}${ready ? ' ready' : ''}`} role="img" aria-label="Cara da Olivia" />
}
