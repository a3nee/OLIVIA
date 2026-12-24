import { useEffect, useRef, type RefObject } from 'react'

const split = (text: string) => text.split(/\s+/).filter(Boolean)
/** Entre uma palavra e a seguinte, quando chegam várias de uma vez. */
const STAGGER = 55

/** O texto do ditado enquanto se fala: cada palavra nova aparece a seguir à anterior. */
export function Transcript({ before, said, settled }: { before: string; said: string; settled: number }) {
  const box = useRef<HTMLDivElement>(null)
  // O atraso de cada palavra é decidido quando ela aparece e não muda depois.
  const delays = useRef(new Map<string, number>())
  const words = split(said)
  let fresh = 0
  const next = new Map<string, number>()
  const spans = words.map((word, i) => {
    // Uma vírgula ou uma maiúscula que mude não faz a palavra entrar outra vez.
    const key = `${i}:${word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}`
    const delay = delays.current.get(key) ?? Math.min(fresh++ * STAGGER, 700)
    next.set(key, delay)
    return (
      <span key={key}>
        <span className={i < settled ? 'word' : 'word open'} style={{ animationDelay: `${delay}ms` }}>
          {word}
        </span>{' '}
      </span>
    )
  })
  useEffect(() => {
    delays.current = next
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })
  })

  return (
    <div ref={box} className="transcript" aria-live="polite">
      {before.trim() && `${before.trimEnd()} `}
      {spans}
      {!before.trim() && !words.length && <span className="placeholder">Fala, estou a ouvir…</span>}
    </div>
  )
}

const BARS = 28

/** A voz a passar, da direita para a esquerda, e há quanto tempo se está a falar. */
export function Wave({ level }: { level: RefObject<number> }) {
  const bars = useRef<HTMLSpanElement>(null)
  const clock = useRef<HTMLTimeElement>(null)

  useEffect(() => {
    const items = [...bars.current!.children] as HTMLElement[]
    const heights = new Array<number>(BARS).fill(0)
    const began = performance.now()
    let moved = 0
    let smooth = 0
    let frame = 0
    const loop = (now: number) => {
      smooth += (level.current - smooth) * 0.35
      if (now - moved > 55) {
        moved = now
        heights.shift()
        heights.push(smooth)
        items.forEach((bar, i) => (bar.style.transform = `scaleY(${0.14 + 0.86 * heights[i]})`))
        const seconds = Math.floor((now - began) / 1000)
        if (clock.current) clock.current.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [level])

  return (
    <span className="wave" aria-hidden="true">
      <span ref={bars} className="bars">
        {Array.from({ length: BARS }, (_, i) => (
          <i key={i} />
        ))}
      </span>
      <time ref={clock}>0:00</time>
    </span>
  )
}
