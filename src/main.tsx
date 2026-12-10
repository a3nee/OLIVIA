import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'
import './answer.css'

// Na app de PC a barra da janela é desenhada pela própria interface.
if (window.olivia) document.documentElement.classList.add('desktop')

createRoot(document.getElementById('root')!).render(<App />)
