/**
 * O que a OLIVIA mostra por cima dos outros programas, no topo do ecrã:
 * a bolha com o logótipo quando é chamada noutra janela, e o resumo do dia ao arrancar.
 */
import { BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'

/** Estados da voz em que a bolha aparece. */
const SHOWN = new Set(['awake', 'thinking', 'speaking'])
const BUBBLE = { width: 340, height: 210 }
const BRIEFING_WIDTH = 820

export function startOverlays(origin: string, options: { mainFocused: () => boolean; openMain: (view?: 'today') => void }) {
  const make = (width: number, height: number, focusable: boolean) => {
    const win = new BrowserWindow({
      width,
      height,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable,
      hasShadow: false,
      show: false,
      webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    })
    // Por cima até de jogos e vídeos em ecrã inteiro (sem modo exclusivo).
    win.setAlwaysOnTop(true, 'screen-saver')
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    return win
  }

  /** Encostada ao topo e ao centro do ecrã onde está o rato. */
  const place = (win: BrowserWindow) => {
    const { x, y, width } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds
    const [w] = win.getSize()
    win.setPosition(Math.round(x + (width - w) / 2), y)
  }

  const from = (event: Electron.IpcMainEvent, win: BrowserWindow | undefined) =>
    Boolean(win && !win.isDestroyed() && event.sender === win.webContents && new URL(event.senderFrame!.url).origin === origin)

  // ---- Bolha da voz ----
  let bubble: BrowserWindow | undefined
  let bubbleReady: Promise<void> | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let current = { state: 'off', heard: '' }

  const bubbleWindow = () => {
    if (!bubble || bubble.isDestroyed()) {
      bubble = make(BUBBLE.width, BUBBLE.height, false)
      bubbleReady = bubble.loadURL(`${origin}/#bolha`).catch(() => {})
    }
    return bubble
  }

  /** A bolha só aparece quando a OLIVIA não está à frente. */
  const bubbleWanted = () => SHOWN.has(current.state) && !options.mainFocused()

  const updateBubble = async () => {
    if (!bubbleWanted()) {
      if (!bubble?.isVisible()) return
      bubble.webContents.send('bubble', { ...current, state: 'off' })
      // Deixa a animação de saída acabar antes de esconder.
      clearTimeout(hideTimer)
      hideTimer = setTimeout(() => !bubbleWanted() && bubble?.hide(), 420)
      return
    }
    clearTimeout(hideTimer)
    const win = bubbleWindow()
    await bubbleReady
    if (win.isDestroyed()) return
    win.webContents.send('bubble', current)
    if (!win.isVisible()) {
      place(win)
      win.showInactive()
    }
  }

  ipcMain.on('bubble-click', (event) => {
    if (!from(event, bubble)) return
    bubble?.hide()
    options.openMain()
  })

  // ---- Resumo do dia ----
  let briefing: BrowserWindow | undefined

  const showBriefing = async () => {
    if (!briefing || briefing.isDestroyed()) {
      briefing = make(BRIEFING_WIDTH, 360, true)
      await briefing.loadURL(`${origin}/#resumo`)
    } else {
      briefing.webContents.send('briefing-reload')
    }
    place(briefing)
    briefing.showInactive()
  }

  ipcMain.on('overlay-size', (event, height) => {
    for (const win of [briefing]) {
      if (!from(event, win) || typeof height !== 'number') continue
      const [w] = win!.getSize()
      win!.setSize(w, Math.max(120, Math.min(900, Math.ceil(height))))
    }
  })
  ipcMain.on('briefing-close', (event) => from(event, briefing) && briefing?.hide())
  ipcMain.on('briefing-open', (event) => {
    if (!from(event, briefing)) return
    briefing?.hide()
    options.openMain('today')
  })

  return {
    /** O estado da voz mudou, ou a janela principal ganhou ou perdeu o foco. */
    voice(state?: string, heard?: string) {
      if (state !== undefined) current = { state, heard: heard ?? '' }
      void updateBubble()
    },
    level(value: number) {
      if (bubble?.isVisible()) bubble.webContents.send('bubble-level', value)
    },
    /** A bolha está à vista (o ponto do canto fica escondido). */
    bubbleShown: bubbleWanted,
    briefing: () => void showBriefing(),
    destroy() {
      bubble?.destroy()
      briefing?.destroy()
    },
  }
}
