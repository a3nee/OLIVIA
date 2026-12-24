import { useEffect, useRef } from 'react'

/** O entrelaçado do logótipo, desenhado em grande: várias linhas da mesma flor de seis pontas, em duas voltas desencontradas. */
const LINES = 11
const paths = [0, Math.PI].flatMap((turn) =>
  Array.from({ length: LINES }, (_, k) => {
    const points = Array.from({ length: 180 }, (_, i) => {
      const a = (i / 180) * Math.PI * 2
      const r = 330 + k * 9 + (62 + k * 2) * Math.cos(6 * a + turn)
      return `${(500 + r * Math.cos(a)).toFixed(1)} ${(500 + r * Math.sin(a)).toFixed(1)}`
    })
    return `M${points.join('L')}Z`
  }),
)

export function Rosette() {
  const box = useRef<HTMLDivElement>(null)
  // A flor roda um pouco com o rato.
  useEffect(() => {
    const move = (e: PointerEvent) => box.current?.style.setProperty('--turn', `${((e.clientX / window.innerWidth + e.clientY / window.innerHeight - 1) * 14).toFixed(1)}deg`)
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [])
  return (
    <div className="rosette" ref={box} aria-hidden="true">
    <svg viewBox="0 0 1000 1000">
      <g>
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
    </div>
  )
}
