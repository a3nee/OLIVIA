import { useEffect, useRef } from 'react'
import { follow, mouthFor, mouthPath, pretendLevel, REST } from '../mouth.ts'
import { nowSaying, speakingLevel, unmeasured } from '../speech.ts'

export type Mood = 'idle' | 'listening' | 'thinking' | 'speaking'

/** O cabelo é o entrelaçado do logótipo: a flor de seis pontas, em duas voltas desencontradas. */
const LINES = 7
const hair = [0, Math.PI].flatMap((turn) =>
  Array.from({ length: LINES }, (_, k) => {
    const points = Array.from({ length: 150 }, (_, i) => {
      const a = (i / 150) * Math.PI * 2
      const r = 158 + k * 4.5 + (17 + k) * Math.cos(6 * a + turn)
      return `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`
    })
    return `M${points.join('L')}Z`
  }),
)

const still = matchMedia('(prefers-reduced-motion: reduce)')

/** A cara da Olivia. A boca segue a voz; o resto (olhos, sobrancelhas) segue o que ela está a fazer. */
export function Face({ mood }: { mood: Mood }) {
  const box = useRef<SVGSVGElement>(null)
  const lips = useRef<SVGPathElement>(null)
  const inside = useRef<SVGPathElement>(null)
  const tongue = useRef<SVGEllipseElement>(null)

  useEffect(() => {
    let shape = REST
    let drawn = ''
    let before = performance.now()
    let frame = 0
    const loop = (now: number) => {
      const seconds = now / 1000
      const level = !nowSaying() ? 0 : unmeasured() ? pretendLevel(seconds) : speakingLevel()
      shape = follow(shape, mouthFor(level, seconds), Math.min(0.1, (now - before) / 1000))
      before = now
      const path = mouthPath(shape)
      if (path !== drawn) {
        drawn = path
        lips.current?.setAttribute('d', path)
        inside.current?.setAttribute('d', path)
        tongue.current?.setAttribute('cy', (26 - shape.open * 4).toFixed(1))
        box.current?.style.setProperty('--open', shape.open.toFixed(3))
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  // Os olhos acompanham o rato.
  useEffect(() => {
    const look = (e: PointerEvent) => {
      const at = box.current?.getBoundingClientRect()
      if (!at || still.matches) return
      const x = e.clientX - (at.left + at.width / 2)
      const y = e.clientY - (at.top + at.height / 2)
      const far = Math.max(260, Math.hypot(x, y))
      box.current!.style.setProperty('--x', `${((x / far) * 5).toFixed(1)}px`)
      box.current!.style.setProperty('--y', `${((y / far) * 4).toFixed(1)}px`)
    }
    window.addEventListener('pointermove', look)
    return () => window.removeEventListener('pointermove', look)
  }, [])

  return (
    <svg ref={box} className={`face ${mood}`} viewBox="0 0 400 400" role="img" aria-label="Cara da Olivia">
      <clipPath id="face-mouth">
        <path ref={inside} d={mouthPath(REST)} />
      </clipPath>
      <g className="face-hair">
        {hair.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <circle className="face-skin" cx="200" cy="200" r="136" />
      <g className="face-head">
        <circle className="face-cheek" cx="122" cy="232" r="17" />
        <circle className="face-cheek" cx="278" cy="232" r="17" />
        <path className="face-brow" d="M128 149Q147 137 167 146" />
        <path className="face-brow" d="M233 146Q253 137 272 149" />
        {[148, 252].map((x) => (
          <g key={x} className="face-eye" style={{ transformOrigin: `${x}px 190px` }}>
            <g className="face-look">
              <ellipse className="face-iris" cx={x} cy="190" rx="13" ry="18" />
              <circle className="face-spark" cx={x + 4.5} cy="183" r="4.2" />
            </g>
            <path className="face-lash" d={x < 200 ? 'M130 184Q134 169 150 167' : 'M270 184Q266 169 250 167'} />
          </g>
        ))}
        <path className="face-nose" d="M201 207Q193 224 203 227" />
        <g transform="translate(200 262)">
          <g clipPath="url(#face-mouth)">
            <rect className="face-throat" x="-50" y="-30" width="100" height="80" />
            <ellipse ref={tongue} className="face-tongue" cx="0" cy="26" rx="20" ry="13" />
          </g>
          <path ref={lips} className="face-lips" d={mouthPath(REST)} />
        </g>
      </g>
    </svg>
  )
}
