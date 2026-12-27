/**
 * O que a OLIVIA mostra por cima dos outros programas: a ilha no topo do ecrã (voz, confirmações,
 * tempo, agenda, temporizadores, avisos, autorizações, resumo do dia) e o contorno à volta do ecrã
 * quando olha para ele.
 */
import { BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import { cleanArea, overIsland, type Area } from '../shared/islandArea.ts'
import type { Card } from '../shared/types.ts'

/** Estados da voz em que a ilha aparece. */
const SHOWN = new Set(['awake', 'thinking', 'speaking'])
/** Do tamanho da maior coisa que a ilha mostra (o resumo do dia); o resto é transparente e deixa passar o rato. */
const ISLAND = { width: 860, height: 720 }
/** Coisas que só fazem falta quando a OLIVIA não está à frente (na janela dela já aparecem). */
const AWAY_ONLY = new Set<Card['kind']>(['done', 'alert', 'permission', 'image'])

export function startOverlays(
  origin: string,
  options: { mainFocused: () => boolean; openMain: (view?: 'today') => void; openConversation: (id: string) => void; listen: () => void; ask: () => void },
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
    win.setIgnoreMouseEvents(true)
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
  /** À vista só em repouso (as horas): o ponto da voz no canto continua a fazer falta. */
  let resting = false
  let setup = { position: 'centro', edge: false }
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let voice = { state: 'off', heard: '' }

  // Normalmente não recebe o teclado, para não o roubar ao programa que está a ser usado.
  const keyboard = (win: BrowserWindow, on: boolean) => {
    win.setFocusable(on)
    win.setSkipTaskbar(true)
    if (on) win.focus()
  }

  const islandWindow = async () => {
    if (!island || island.isDestroyed()) {
      island = make(ISLAND.width, ISLAND.height)
      const created = island
      created.on('blur', () => !created.isDestroyed() && created.isFocusable() && keyboard(created, false))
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

  /** No topo do ecrã onde está o rato, no lado escolhido. */
  const place = (win: BrowserWindow) => {
    const { x, y, width } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds
    const free = width - ISLAND.width
    win.setPosition(Math.round(x + (setup.position === 'esquerda' ? 0 : setup.position === 'direita' ? free : free / 2)), y)
  }

  // Escondida, aparece quando o rato fica um instante encostado ao topo do ecrã.
  let touching = 0
  const edge = setInterval(() => {
    if (!setup.edge || shown) return void (touching = 0)
    const point = screen.getCursorScreenPoint()
    const { x, y, width } = screen.getDisplayNearestPoint(point).bounds
    const target = x + (setup.position === 'esquerda' ? 130 : setup.position === 'direita' ? width - 280 : width / 2)
    touching = point.y <= y + 1 && Math.abs(point.x - target) < 130 ? touching + 1 : 0
    if (touching === 3) void send('island-peek', null)
  }, 120)

  // A ilha só apanha o rato quando ele está em cima dela. Pergunta-se onde ele está em vez de esperar
  // que o Windows avise (forward: true): com o PC ocupado a arrancar, o Windows desliga esse aviso
  // sem dizer nada, e a partir daí os cliques passavam através da ilha.
  let area: Area | null = null
  let inside = false
  let watching: ReturnType<typeof setInterval> | undefined
  const setInside = (next: boolean) => {
    if (next === inside || !island || island.isDestroyed()) return
    inside = next
    island.setIgnoreMouseEvents(!inside)
    island.webContents.send('island-over', inside)
  }
  const follow = () => {
    if (!island || island.isDestroyed()) return
    setInside(shown && area !== null && overIsland(screen.getCursorScreenPoint(), island.getBounds(), area, island.webContents.getZoomFactor(), inside))
  }

  // É a página que sabe se tem alguma coisa para mostrar.
  ipcMain.on('island-visible', (event, visible, onlyResting) => {
    if (!from(event, island)) return
    const win = island!
    clearTimeout(hideTimer)
    resting = onlyResting === true
    if (visible) {
      if (!win.isVisible()) {
        place(win)
        win.showInactive()
      }
      shown = true
      clearInterval(watching)
      watching = setInterval(follow, 40)
      follow()
    } else {
      shown = false
      clearInterval(watching)
      setInside(false)
      // Deixa a animação de saída acabar.
      hideTimer = setTimeout(() => !shown && win.hide(), 450)
    }
  })
  ipcMain.on('island-area', (event, next) => {
    if (from(event, island)) area = cleanArea(next)
  })
  ipcMain.on('island-setup', (event, next) => {
    if (!from(event, island)) return
    const moved = setup.position !== next?.position
    setup = { position: String(next?.position), edge: next?.edge === true }
    if (moved && island!.isVisible()) place(island!)
  })
  ipcMain.on('island-focus', (event, on) => {
    if (!from(event, island)) return
    if (on === true || island!.isFocusable()) keyboard(island!, on === true)
  })
  ipcMain.on('island-listen', (event) => from(event, island) && options.listen())
  ipcMain.on('island-ask', (event) => from(event, island) && options.ask())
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
    bubbleShown: () => shown && !resting,
    card(card: Card) {
      if (AWAY_ONLY.has(card.kind) && options.mainFocused()) return
      void send('card', card)
    },
    briefing: () => void send('card', { kind: 'briefing' } satisfies Card),
    center: () => void send('card', { kind: 'center' } satisfies Card),
    destroy() {
      clearInterval(edge)
      clearInterval(watching)
      island?.destroy()
      glow?.destroy()
    },
  }
}
