import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Quick } from './Quick.tsx'
import '@fontsource-variable/inter'
import './styles.css'
import './answer.css'
import './settings.css'
import './polish.css'
import { startTheme } from './theme.ts'

// Na app de PC a barra da janela é desenhada pela própria interface.
if (window.olivia) document.documentElement.classList.add('desktop')

startTheme()

createRoot(document.getElementById('root')!).render(location.hash === '#rapido' ? <Quick /> : <App />)
