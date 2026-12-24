/** O contorno à volta do ecrã enquanto a OLIVIA olha para ele. */
import { useEffect, useState } from 'react'

export function Glow() {
  const [on, setOn] = useState(false)
  // Cada vez que volta a olhar, a linha de leitura passa outra vez.
  const [pass, setPass] = useState(0)
  useEffect(() => {
    document.documentElement.classList.add('overlay')
    return window.olivia?.overlay?.onGlow?.((value) => {
      setOn(value)
      if (value) setPass((n) => n + 1)
    })
  }, [])
  return (
    <div className={`glow ${on ? 'in' : 'out'}`} aria-hidden>
      <div className="glow-edge" />
      <div className="glow-inner" />
      {on && <div className="glow-scan" key={pass} />}
      <div className="glow-label">
        <img src="/logo.png" alt="" />A OLIVIA está a ver o teu ecrã
      </div>
    </div>
  )
}
