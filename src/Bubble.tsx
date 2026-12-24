/** A bolha que sai do topo do ecrã quando se chama a OLIVIA noutra janela. */
import { useEffect, useRef, useState } from 'react'

const CAPTIONS: Record<string, string> = {
  awake: 'Estou a ouvir…',
  thinking: 'A pensar…',
  speaking: 'A falar',
}

export function Bubble() {
  const [state, setState] = useState('off')
  const [heard, setHeard] = useState('')
  const logo = useRef<HTMLDivElement>(null)
  // Sem volume a chegar (voz do Windows de reserva), a boca mexe sozinha.
  const [silent, setSilent] = useState(true)

  useEffect(() => {
    document.documentElement.classList.add('overlay')
    const offState = window.olivia?.overlay?.onBubble(({ state, heard }) => {
      setState(state)
      if (state !== 'off') setHeard(heard)
    })
    let smooth = 0
    let lastLoud = 0
    const offLevel = window.olivia?.overlay?.onLevel((level) => {
      // Sobe depressa e desce devagar, como uma boca.
      smooth = level > smooth ? smooth * 0.35 + level * 0.65 : smooth * 0.8 + level * 0.2
      logo.current?.style.setProperty('--level', smooth.toFixed(3))
      if (level > 0.02) lastLoud = Date.now()
      setSilent(Date.now() - lastLoud > 600)
    })
    return () => {
      offState?.()
      offLevel?.()
    }
  }, [])

  const shown = state !== 'off'
  const caption = state === 'awake' && heard ? heard : (CAPTIONS[state] ?? '')
  return (
    <div className={`bubble ${shown ? 'in' : 'out'} ${state} ${silent ? 'silent' : ''}`} onClick={() => window.olivia?.overlay?.bubbleClick()} title="Abrir a OLIVIA">
      <div className="bubble-logo" ref={logo}>
        <span className="bubble-ring" />
        <span className="bubble-ring two" />
        <img src="/logo.png" alt="" draggable={false} />
      </div>
      <p className="bubble-caption">{caption}</p>
      {state !== 'awake' && heard && <p className="bubble-heard">«{heard}»</p>}
    </div>
  )
}
