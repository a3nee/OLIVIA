import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Quick } from './Quick.tsx'
import { Bubble } from './Bubble.tsx'
import { Briefing } from './Briefing.tsx'
import '@fontsource-variable/inter'
import './styles.css'
import './answer.css'
import './settings.css'
import './polish.css'
import './overlay.css'
import { startTheme } from './theme.ts'

// Na app de PC a barra da janela é desenhada pela própria interface.
if (window.olivia) document.documentElement.classList.add('desktop')

startTheme()

const PAGES: Record<string, () => React.ReactNode> = { '#rapido': () => <Quick />, '#bolha': () => <Bubble />, '#resumo': () => <Briefing /> }

createRoot(document.getElementById('root')!).render((PAGES[location.hash] ?? (() => <App />))())
