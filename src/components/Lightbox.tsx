import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon.tsx'

const MAX = 6
const clamp = (zoom: number) => Math.min(MAX, Math.max(1, zoom))

/** Uma imagem que, ao clicar, abre no meio do ecrã com zoom e transferência. */
export function Zoomable({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="zoomable" onClick={() => setOpen(true)} title="Ampliar">
        <img src={src} alt={alt} />
      </button>
      {open && createPortal(<Lightbox src={src} alt={alt} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const [zoom, setZoom] = useState(1)
  /** Largura da imagem quando cabe inteira: é a base do zoom. */
  const [fit, setFit] = useState(0)

  useEffect(() => {
    dialog.current!.showModal()
    // O React regista a roda como passiva; para não deslocar ao fazer zoom é preciso este registo.
    const area = stage.current!
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      setZoom((z) => clamp(z * (event.deltaY < 0 ? 1.2 : 1 / 1.2)))
    }
    area.addEventListener('wheel', wheel, { passive: false })
    return () => area.removeEventListener('wheel', wheel)
  }, [])

  const down = (event: PointerEvent) => {
    const area = stage.current!
    drag.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop, moved: false }
  }
  const move = (event: PointerEvent) => {
    const d = drag.current
    if (!d || !event.buttons) return
    const [dx, dy] = [event.clientX - d.x, event.clientY - d.y]
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
    stage.current!.scrollTo(d.left - dx, d.top - dy)
  }

  return (
    <dialog ref={dialog} className="lightbox" onClose={onClose} aria-label={alt || 'Imagem'}>
      <div
        ref={stage}
        className="stage"
        onPointerDown={down}
        onPointerMove={move}
        // Clicar fora da imagem fecha.
        onClick={(e) => e.target === e.currentTarget && !drag.current?.moved && onClose()}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className={zoom > 1 ? 'zoomed' : ''}
          style={zoom > 1 && fit ? { width: fit * zoom, maxWidth: 'none', maxHeight: 'none' } : undefined}
          onLoad={(e) => setFit(e.currentTarget.clientWidth)}
          onClick={() => !drag.current?.moved && setZoom(zoom > 1 ? 1 : 2)}
        />
      </div>
      <div className="tools">
        <button onClick={() => setZoom(clamp(zoom / 1.5))} disabled={zoom <= 1} aria-label="Reduzir">
          −
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom(clamp(zoom * 1.5))} disabled={zoom >= MAX} aria-label="Ampliar">
          +
        </button>
        <a href={src} download={src.split('/').pop()}>
          <Icon name="save" /> Transferir
        </a>
        <button onClick={onClose} aria-label="Fechar">
          <Icon name="x" />
        </button>
      </div>
    </dialog>
  )
}
