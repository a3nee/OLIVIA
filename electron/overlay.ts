/**
 * O que a OLIVIA mostra por cima dos outros programas, no topo do ecrã:
 * a bolha com o logótipo quando é chamada noutra janela, e o resumo do dia ao arrancar.
 */
import { BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import type { Card } from '../shared/types.ts'

/** Estados da voz em que a bolha aparece. */
const SHOWN = new Set(['awake', 'thinking', 'speaking'])
const BUBBLE = { width: 340, height: 210 }
const BRIEFING_WIDTH = 820
const CARDS_WIDTH = 400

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
    // Fora das capturas: quando a OLIVIA olha para o ecrã não se vê a ela própria.
    win.setContentProtection(true)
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

  /** A bolha só aparece quando a OLIVIA não está à frente, nem o resumo do dia (que já tem o logótipo). */
  const bubbleWanted = () => SHOWN.has(current.state) && !options.mainFocused() && !briefing?.isVisible()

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
    void updateBubble()
  }

  // ---- Cartões no canto superior direito ----
  let cards: BrowserWindow | undefined
  let cardsReady: Promise<void> | undefined

  const showCard = async (card: Card) => {
    // As confirmações só fazem falta quando a OLIVIA não está à frente.
    if (card.kind === 'done' && options.mainFocused()) return
    if (!cards || cards.isDestroyed()) {
      cards = make(CARDS_WIDTH, 10, false)
      cardsReady = cards.loadURL(`${origin}/#cartoes`).catch(() => {})
    }
    const win = cards
    await cardsReady
    if (win.isDestroyed()) return
    win.webContents.send('card', card)
  }

  ipcMain.on('cards-size', (event, height) => {
    if (!from(event, cards) || typeof height !== 'number') return
    const win = cards!
    if (height <= 0) return win.hide()
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const h = Math.min(area.height - 24, Math.ceil(height))
    if (!win.isVisible()) win.setPosition(area.x + area.width - CARDS_WIDTH - 8, area.y + 12)
    win.setSize(CARDS_WIDTH, h)
    if (!win.isVisible()) win.showInactive()
  })
  ipcMain.on('cards-open', (event) => from(event, cards) && options.openMain())

  ipcMain.on('overlay-size', (event, height) => {
    for (const win of [briefing]) {
      if (!from(event, win) || typeof height !== 'number') continue
      const [w] = win!.getSize()
      win!.setSize(w, Math.max(120, Math.min(900, Math.ceil(height))))
    }
  })
  ipcMain.on('briefing-close', (event) => {
    if (!from(event, briefing)) return
    briefing?.hide()
    void updateBubble()
  })
  ipcMain.on('briefing-open', (event) => {
    if (!from(event, briefing)) return
    briefing?.hide()
    options.openMain('today')
  })

  // ---- Contorno à volta do ecrã enquanto a OLIVIA olha para ele ----
  let glow: BrowserWindow | undefined
  let glowReady: Promise<void> | undefined
  let glowSince = 0
  let glowOff: ReturnType<typeof setTimeout> | undefined
  let glowSafety: ReturnType<typeof setTimeout> | undefined

  const look = async (on: boolean) => {
    clearTimeout(glowOff)
    if (!on) {
      if (!glow || glow.isDestroyed() || !glow.isVisible()) return
      const target = glow
      // Fica pelo menos um instante, para se perceber que olhou.
      glowOff = setTimeout(() => {
        target.webContents.send('glow', false)
        glowOff = setTimeout(() => target.hide(), 450)
      }, Math.max(0, 1500 - (Date.now() - glowSince)))
      return
    }
    if (!glow || glow.isDestroyed()) {
      glow = make(200, 200, false)
      glow.setIgnoreMouseEvents(true)
      glowReady = glow.loadURL(`${origin}/#ecra`).catch(() => {})
    }
    const win = glow
    await glowReady
    if (win.isDestroyed()) return
    win.setBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds)
    win.webContents.send('glow', true)
    if (!win.isVisible()) {
      glowSince = Date.now()
      win.showInactive()
    }
    // Se a resposta nunca acabar, o contorno não fica para sempre.
    clearTimeout(glowSafety)
    glowSafety = setTimeout(() => void look(false), 90_000)
  }

  return {
    /** Mostra ou tira o contorno à volta do ecrã. */
    look: (on: boolean) => void look(on),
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
    card: (card: Card) => void showCard(card),
    destroy() {
      bubble?.destroy()
      briefing?.destroy()
      cards?.destroy()
      glow?.destroy()
    },
  }
}
