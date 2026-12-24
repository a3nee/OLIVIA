/**
 * O que a OLIVIA mostra por cima dos outros programas: a ilha no topo do ecrã (voz, confirmações,
 * tempo, agenda, temporizadores, avisos, autorizações, resumo do dia) e o contorno à volta do ecrã
 * quando olha para ele.
 */
import { BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import type { Card } from '../shared/types.ts'

/** Estados da voz em que a ilha aparece. */
const SHOWN = new Set(['awake', 'thinking', 'speaking'])
/** Do tamanho da maior coisa que a ilha mostra (o resumo do dia); o resto é transparente e deixa passar o rato. */
const ISLAND = { width: 860, height: 720 }
/** Coisas que só fazem falta quando a OLIVIA não está à frente (na janela dela já aparecem). */
const AWAY_ONLY = new Set<Card['kind']>(['done', 'alert', 'permission', 'image'])

export function startOverlays(
  origin: string,
  options: { mainFocused: () => boolean; openMain: (view?: 'today') => void; openConversation: (id: string) => void },
) {
  const make = (width: number, height: number) => {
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
      focusable: false,
      hasShadow: false,
      show: false,
      webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    })
    // Por cima até de jogos e vídeos em ecrã inteiro (sem modo exclusivo).
    win.setAlwaysOnTop(true, 'screen-saver')
    // Fora das capturas: quando a OLIVIA olha para o ecrã não se vê a ela própria.
    win.setContentProtection(true)
    // A parte transparente deixa passar o rato para o programa de baixo.
    win.setIgnoreMouseEvents(true, { forward: true })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    return win
  }

  const from = (event: Electron.IpcMainEvent, win: BrowserWindow | undefined) =>
    Boolean(win && !win.isDestroyed() && event.sender === win.webContents && new URL(event.senderFrame!.url).origin === origin)

  // ---- A ilha ----
  let island: BrowserWindow | undefined
  let ready: Promise<void> | undefined
  let shown = false
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let voice = { state: 'off', heard: '' }

  const islandWindow = async () => {
    if (!island || island.isDestroyed()) {
      island = make(ISLAND.width, ISLAND.height)
      ready = island.loadURL(`${origin}/#ilha`).catch(() => {})
    }
    const win = island
    await ready
    return win.isDestroyed() ? undefined : win
  }
  // Prepara-a já, para a primeira vez não esperar.
  void islandWindow()

  const send = async (channel: string, payload: unknown) => (await islandWindow())?.webContents.send(channel, payload)

  /** A voz só aparece quando a OLIVIA não está à frente. */
  const sendVoice = () => void send('island-voice', { state: SHOWN.has(voice.state) && !options.mainFocused() ? voice.state : 'off', heard: voice.heard })

  // É a página que sabe se tem alguma coisa para mostrar.
  ipcMain.on('island-visible', (event, visible) => {
    if (!from(event, island)) return
    const win = island!
    clearTimeout(hideTimer)
    if (visible) {
      if (!win.isVisible()) {
        const { x, y, width } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds
        win.setPosition(Math.round(x + (width - ISLAND.width) / 2), y)
        win.setIgnoreMouseEvents(true, { forward: true })
        win.showInactive()
      }
      shown = true
    } else {
      shown = false
      // Deixa a animação de saída acabar.
      hideTimer = setTimeout(() => !shown && win.hide(), 450)
    }
  })
  ipcMain.on('island-mouse', (event, inside) => {
    if (from(event, island)) island!.setIgnoreMouseEvents(!inside, { forward: true })
  })
  ipcMain.on('island-open', (event, conversationId) => {
    if (!from(event, island)) return
    if (typeof conversationId === 'string' && conversationId) options.openConversation(conversationId)
    else options.openMain()
  })
  ipcMain.on('island-today', (event) => from(event, island) && options.openMain('today'))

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
      glow = make(200, 200)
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
      if (state !== undefined) voice = { state, heard: heard ?? '' }
      sendVoice()
    },
    caption: (text: string) => void send('island-caption', text),
    level(value: number) {
      if (shown) island?.webContents.send('island-level', value)
    },
    /** A ilha está à vista (o ponto do canto fica escondido). */
    bubbleShown: () => shown,
    card(card: Card) {
      if (AWAY_ONLY.has(card.kind) && options.mainFocused()) return
      void send('card', card)
    },
    briefing: () => void send('card', { kind: 'briefing' } satisfies Card),
    destroy() {
      island?.destroy()
      glow?.destroy()
    },
  }
}
