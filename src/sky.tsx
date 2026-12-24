/** Ícones e nomes do estado do céu (códigos WMO do Open-Meteo). */
export type Sky = 'sun' | 'moon' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'

/** Códigos WMO do Open-Meteo. */
export function sky(code: number, night: boolean): { icon: Sky; label: string } {
  if (code === 0) return { icon: night ? 'moon' : 'sun', label: 'Céu limpo' }
  if (code <= 2) return { icon: night ? 'moon' : 'partly', label: 'Pouco nublado' }
  if (code === 3) return { icon: 'cloud', label: 'Nublado' }
  if (code <= 48) return { icon: 'fog', label: 'Nevoeiro' }
  if (code <= 57) return { icon: 'drizzle', label: 'Chuvisco' }
  if (code <= 67) return { icon: 'rain', label: 'Chuva' }
  if (code <= 77) return { icon: 'snow', label: 'Neve' }
  if (code <= 82) return { icon: 'rain', label: 'Aguaceiros' }
  if (code <= 86) return { icon: 'snow', label: 'Aguaceiros de neve' }
  return { icon: 'storm', label: 'Trovoada' }
}

const SKY_PATHS: Record<Sky, string> = {
  sun: 'M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  partly: 'M9 3v1.5M3.5 9H5M4.9 4.9l1 1M13.1 4.9l-1 1M6.3 11.2a3.5 3.5 0 015.9-3.4M8 20h9.5a3.5 3.5 0 00.4-7 5 5 0 00-9.6 1.1A3 3 0 008 20z',
  cloud: 'M7 19h10.5a4 4 0 00.5-8 6 6 0 00-11.6 1.5A3.3 3.3 0 007 19z',
  fog: 'M4 9h16M6 13h12M4 17h16M8 5h8',
  drizzle: 'M7 15h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 15zM9 18l-.5 1.5M13 18l-.5 1.5M17 18l-.5 1.5',
  rain: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM8.5 17l-1.5 4M12.5 17l-1.5 4M16.5 17l-1.5 4',
  snow: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM8 18h.01M12 20h.01M16 18h.01M10 21.5h.01M14 21.5h.01',
  storm: 'M7 14h10.5a3.5 3.5 0 00.4-7 5.5 5.5 0 00-10.6 1.3A2.9 2.9 0 007 14zM12.5 14l-2 4h3l-2 4',
}

export function SkyIcon({ icon, className = 'brief-sky' }: { icon: Sky; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={SKY_PATHS[icon]} />
    </svg>
  )
}
