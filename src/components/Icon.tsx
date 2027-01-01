/** Ícones de linha, a uma só cor. */
const PATHS = {
  down: 'M12 5v14M6 13l6 6 6-6',
  chat: 'M4 5h16v11H11l-4 4v-4H4z',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 8.5h.01',
  mail: 'M3 6h18v12H3zM3.5 7l8.5 6 8.5-6',
  text: 'M5 6h14M5 11h14M5 16h8',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.6 10.8c.6.5.9 1.1.9 1.7h5.4c0-.6.3-1.2.9-1.7A6 6 0 0012 3z',
  plus: 'M12 5v14M5 12h14',
  incognito: 'M3 11h18M6.5 11l1.7-6h7.6l1.7 6M7 20a2.7 2.7 0 100-5.4A2.7 2.7 0 007 20zM17 20a2.7 2.7 0 100-5.4 2.7 2.7 0 000 5.4zM9.7 17.3h4.6',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  face: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 9.5v1M15 9.5v1M8 14.5c2 2.6 6 2.6 8 0',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.5 2',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  columns: 'M4 5h16v14H4zM12 5v14',
  plug: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 01-10 0zM12 16v5',
  shapes: 'M12 3l4.5 7.5h-9zM4 14h6v6H4zM17 14a3 3 0 100 6 3 3 0 000-6z',
  mic: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4',
  refresh: 'M20 12a8 8 0 11-2.34-5.66M20 4v5h-5',
  voice: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7',
  retry: 'M4 12a8 8 0 108-8 8 8 0 00-5.7 2.4L4 9M4 4v5h5',
  gear: 'M10.3 3h3.4l.5 2.6 1.8 1 2.5-.9 1.7 3-2 1.7v2.2l2 1.7-1.7 3-2.5-.9-1.8 1-.5 2.6h-3.4l-.5-2.6-1.8-1-2.5.9-1.7-3 2-1.7v-2.2l-2-1.7 1.7-3 2.5.9 1.8-1zM12 9a3 3 0 100 6 3 3 0 000-6z',
  file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3.5v4M16 3.5v4',
  book: 'M12 6.5C10 5 7.5 4.5 4 4.5v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-14c-3.5 0-6 .5-8 2zM12 6.5v14',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  folder: 'M3 7a1 1 0 011-1h5l2 2h8a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  pin: 'M7 4h10v16l-5-4-5 4z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  clip: 'M20 11l-8 8a5 5 0 01-7-7l9-9a3.5 3.5 0 015 5l-9 9a2 2 0 01-3-3l8-8',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  brain: 'M12 6a3 3 0 00-6 .5A3 3 0 004.5 12 3 3 0 007 17.5 3 3 0 0012 18zM12 6a3 3 0 016 .5A3 3 0 0119.5 12a3 3 0 01-2.5 5.5A3 3 0 0112 18z',
  up: 'M12 19V5M6 11l6-6 6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  stop: 'M7 7h10v10H7z',
  x: 'M6 6l12 12M18 6L6 18',
  chevron: 'M7 10l5 5 5-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  save: 'M12 4v11M7 10l5 5 5-5M5 20h14',
}

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
