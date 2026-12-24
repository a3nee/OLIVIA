import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, screen, shell, Tray } from 'electron'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startUpdates } from './updates.ts'
import { powershell, startQuick } from './quick.ts'
import { startOverlays } from './overlay.ts'
import { accelerator, resolveShortcuts, SHORTCUTS } from '../shared/shortcuts.ts'

let window: BrowserWindow | undefined
let origin = ''
let tray: Tray | undefined
let quitting = false
let overlays: ReturnType<typeof startOverlays> | undefined
let quick: ReturnType<typeof startQuick> | undefined
/** Aberta pelo Windows ao arrancar (e não pela pessoa). */
const atLogin = process.argv.includes('--hidden')

async function startBackend() {
  process.env.OLIVIA_DATA ??= join(app.getPath('userData'), 'data')
  // Só depois de definir a pasta de dados é que o servidor pode ser carregado.
  const { startServer } = await import('../server/app.ts')
  const { stopPxpipe } = await import('../server/pxpipe.ts')
  const { host } = await import('../server/host.ts')
  host.captureScreen = captureScreen
  if (process.platform === 'win32') host.captureWindow = captureWindow
  host.readClipboard = readClipboard
  host.writeClipboard = (text) => void clipboard.writeText(text)
  host.showCard = (card) => overlays?.card(card)
  host.showBriefing = () => overlays?.briefing()
  host.screenLook = (on) => overlays?.look(on)
  // Só a app instalada: em desenvolvimento ficaria o Electron a arrancar com o Windows.
  host.setStartup = (on) => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
  }
  const { getSettings } = await import('../server/config.ts')
  host.setStartup(getSettings().assistant.startup)
  app.on('will-quit', stopPxpipe)
  // A porta fixa mantém as preferências da interface; se estiver ocupada, usa outra.
  const port = await startServer(4747).catch(() => startServer(0))
  origin = `http://127.0.0.1:${port}`
}

/** O texto copiado ou, sem texto, a imagem. */
async function readClipboard() {
  const text = await clipboard.readText()
  if (text) return { text }
  for (const item of await clipboard.read()) {
    const type = item.types.find((t) => t === 'image/png' || t === 'image/jpeg')
    if (!type) continue
    const blob = (await item.getType(type)) as Blob
    return { text, image: `data:${type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}` }
  }
  return { text }
}

/** O ecrã onde está o rato. */
async function captureScreen() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1200 } })
  const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
  if (!source) throw new Error('Não consegui capturar o ecrã.')
  return `data:image/jpeg;base64,${source.thumbnail.toJPEG(80).toString('base64')}`
}

/** A janela de outro programa que está à frente, só ela. Sem nenhuma, o ecrã inteiro. */
async function captureWindow() {
  const [handle = '', ...rest] = (
    await powershell(`
$w = [Olivia.Win]::GetForegroundWindow()
$w.ToInt64()
(Get-Process | Where-Object { $_.MainWindowHandle -eq $w } | Select-Object -First 1).MainWindowTitle`)
  ).split(/\r?\n/)
  const title = rest.join(' ').trim()
  const own = BrowserWindow.getAllWindows().map((w) => w.getNativeWindowHandle().readBigUInt64LE(0).toString())
  if (/^\d+$/.test(handle) && handle !== '0' && !own.includes(handle)) {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1920, height: 1200 } })
    // No Windows o id de uma janela é «window:<handle>:0».
    const source = sources.find((s) => s.id.split(':')[1] === handle)
    if (source && !source.thumbnail.isEmpty()) return { image: `data:image/jpeg;base64,${source.thumbnail.toJPEG(85).toString('base64')}`, title: title || source.name }
  }
  return { image: await captureScreen(), title: 'ecrã inteiro (não havia outra janela à frente)' }
}

/** O logótipo no canto do ecrã: abre a OLIVIA, e o anel mostra se está a ouvir, a pensar ou a falar. */
let mini: BrowserWindow | undefined
let voiceState = 'off'
const COLORS: Record<string, string> = { starting: '#555', listening: '#8a8d84', awake: '#4ade80', thinking: '#facc15', speaking: '#60a5fa' }

function updateMini() {
  overlays?.voice()
  // Quando a bolha do topo está à vista, o ponto não faz falta.
  const wanted = voiceState !== 'off' && !window?.isFocused() && !overlays?.bubbleShown()
  if (!wanted) return mini?.hide()
  if (!mini || mini.isDestroyed()) {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea
    mini = new BrowserWindow({
      width: 56,
      height: 56,
      x: x + width - 68,
      y: y + height - 68,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      show: false,
    })
    // Arrastável pela borda; carregar no centro abre a OLIVIA.
    const logo = readFileSync(join(import.meta.dirname, '..', 'dist', 'logo-small.png')).toString('base64')
    const page = `<body style="margin:0;-webkit-app-region:drag;display:grid;place-items:center;height:100vh;overflow:hidden"><a href="olivia:open" title="Abrir a OLIVIA" aria-label="Abrir a OLIVIA" style="-webkit-app-region:no-drag;box-sizing:border-box;display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:#0b0c0a;border:2px solid;box-shadow:0 2px 7px #0009;transition:border-color .2s"><img src="data:image/png;base64,${logo}" alt="" draggable="false" style="width:26px;height:26px"></a></body>`
    mini.webContents.on('will-navigate', (event) => {
      event.preventDefault()
      showWindow()
    })
    mini.webContents.on('did-finish-load', updateMini)
    void mini.loadURL(`data:text/html,${encodeURIComponent(page)}`)
  }
  const color = COLORS[voiceState] ?? '#8a8d84'
  void mini.webContents.executeJavaScript(`document.querySelector('a').style.borderColor='${color}'`)
  mini.showInactive()
}

ipcMain.on('theme', (event, light) => {
  if (new URL(event.senderFrame!.url).origin !== origin || !window) return
  // Têm de ser iguais ao --bg de src/polish.css.
  const color = light === true ? '#fcfdfa' : '#111210'
  window.setBackgroundColor(color)
  window.setTitleBarOverlay({ color, symbolColor: light === true ? '#1a1c15' : '#ffffff', height: 47 })
})

ipcMain.on('voice-state', (event, state, heard) => {
  if (new URL(event.senderFrame!.url).origin !== origin || event.sender !== window?.webContents) return
  voiceState = String(state)
  overlays?.voice(voiceState, typeof heard === 'string' ? heard.slice(0, 200) : '')
  updateMini()
})

ipcMain.on('voice-caption', (event, text) => {
  if (event.sender !== window?.webContents || typeof text !== 'string') return
  overlays?.caption(text.slice(0, 400))
})

ipcMain.on('voice-level', (event, level) => {
  if (event.sender !== window?.webContents || typeof level !== 'number') return
  overlays?.level(Math.max(0, Math.min(1, level)))
})

function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
}

const boundsFile = () => join(app.getPath('userData'), 'window.json')

function savedBounds(): { width?: number; height?: number; x?: number; y?: number; maximized?: boolean } {
  try {
    return JSON.parse(readFileSync(boundsFile(), 'utf8'))
  } catch {
    return {}
  }
}

/** Arrancada com o Windows, fica só junto ao relógio. */
let startHidden = process.argv.includes('--hidden')

function createWindow() {
  const { maximized, ...bounds } = savedBounds()
  window = new BrowserWindow({
    width: 1280,
    height: 820,
    ...bounds,
    minWidth: 420,
    minHeight: 500,
    backgroundColor: '#111210',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#111210', symbolColor: '#ffffff', height: 47 },
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // O modo de voz continua a ouvir com a janela escondida.
      backgroundThrottling: false,
    },
  })
  const hidden = startHidden
  startHidden = false
  // Maximizar mostra a janela: escondida, fica para quando for aberta.
  if (hidden && maximized) window.once('show', () => window?.maximize())
  window.once('ready-to-show', () => {
    if (hidden) return
    if (maximized) window?.maximize()
    window?.show()
  })
  window.on('close', (event) => {
    // Fechar esconde: a OLIVIA continua disponível junto ao relógio.
    if (!quitting) {
      event.preventDefault()
      window!.hide()
    }
    writeFileSync(boundsFile(), JSON.stringify({ ...window!.getNormalBounds(), maximized: window!.isMaximized() }))
  })
  window.on('closed', () => (window = undefined))
  window.on('focus', updateMini)
  window.on('blur', updateMini)
  window.on('hide', updateMini)
  // A janela nunca sai da app: as ligações abrem no browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === origin) return
    event.preventDefault()
    openExternal(url)
  })
  healWindow(window)
  void window.loadURL(origin)
}

/** Regista o que corre mal nas janelas, para se perceber depois (fica em %APPDATA%\OLIVIA\olivia.log). */
function log(text: string) {
  try {
    appendFileSync(join(app.getPath('userData'), 'olivia.log'), `${new Date().toISOString()} ${text}\n`)
  } catch {}
}

/**
 * Uma página que rebenta ou não carrega deixa a janela preta (a cor de fundo) até alguém a fechar.
 * Em vez disso, a OLIVIA volta a carregar a página sozinha.
 */
function healWindow(win: BrowserWindow) {
  const contents = win.webContents
  let lastReload = 0
  const reload = (why: string) => {
    log(`janela principal: ${why}`)
    if (win.isDestroyed() || Date.now() - lastReload < 3000) return
    lastReload = Date.now()
    void contents.loadURL(origin).catch(() => {})
  }
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') setTimeout(() => reload(`página terminou (${details.reason})`), 500)
  })
  contents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    // -3 é uma navegação cancelada por outra: não é erro.
    if (isMainFrame && code !== -3) setTimeout(() => reload(`não carregou (${code} ${description})`), 1000)
  })
  contents.on('unresponsive', () => log('janela principal: deixou de responder'))
  const check = () => {
    if (contents.isCrashed()) reload('estava terminada ao abrir')
    // Ao voltar de minimizada ou escondida o Windows às vezes não repinta: força uma nova pintura.
    else contents.invalidate()
  }
  win.on('show', check)
  win.on('restore', check)
}

function showWindow(view?: 'today') {
  if (view) {
    if (!window) createWindow()
    const target = window!
    const send = () => target.webContents.send('open-today')
    if (target.webContents.isLoading()) target.webContents.once('did-finish-load', send)
    else send()
  }
  if (!window) return createWindow()
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

/** Abre a OLIVIA numa conversa (da janela rápida ou de um aviso no canto). */
function openConversation(id: string) {
  showWindow()
  const target = window!
  const send = () => target.webContents.send('open-conversation', id)
  if (target.webContents.isLoading()) target.webContents.once('did-finish-load', send)
  else send()
}

function createTray() {
  tray = new Tray(join(import.meta.dirname, '..', 'build', 'tray.png'))
  tray.setToolTip('OLIVIA')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir OLIVIA', click: () => showWindow() },
      { label: 'Abrir a ilha', click: () => overlays?.center() },
      { label: 'Resumo do dia', click: () => overlays?.briefing() },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]),
  )
  tray.on('click', () => showWindow())
}

ipcMain.handle('show-window', (event) => {
  if (new URL(event.senderFrame!.url).origin === origin) showWindow()
})

ipcMain.on('open-island', (event) => {
  if (event.sender === window?.webContents) overlays?.center()
})

ipcMain.handle('pick-folder', async (event) => {
  if (new URL(event.senderFrame!.url).origin !== origin) return null
  const result = await dialog.showOpenDialog(window!, { properties: ['openDirectory'] })
  return result.canceled ? null : result.filePaths[0]
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.on('before-quit', () => (quitting = true))
  app.on('will-quit', () => globalShortcut.unregisterAll())

  app
    .whenReady()
    .then(async () => {
      // Mantém os atalhos de copiar/colar sem mostrar a barra de menu.
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }]))
      await startBackend()
      createWindow()
      overlays = startOverlays(origin, { mainFocused: () => Boolean(window?.isFocused()), openMain: showWindow, openConversation: (id) => openConversation(id), listen: () => window?.webContents.send('listen'), ask: () => quick?.ask() })
      app.on('before-quit', () => overlays?.destroy())
      app.on('child-process-gone', (_event, details) => log(`processo ${details.type} terminou (${details.reason})`))
      createTray()
      {
        const { getSettings } = await import('../server/config.ts')
        // Ao ligar o PC: o resumo do dia no topo do ecrã (OLIVIA_BRIEFING=1 para o ver noutras alturas).
        if ((atLogin && getSettings().assistant.briefing) || process.env.OLIVIA_BRIEFING) setTimeout(() => overlays?.briefing(), 2500)
      }
      startUpdates()
      quick = startQuick(origin, openConversation)
      const handlers: Record<string, () => void> = {
        // Mostra ou esconde a OLIVIA a partir de qualquer programa.
        janela: () => (window?.isFocused() ? window.hide() : showWindow()),
        // Fala para a OLIVIA sem dizer o nome.
        ouvir: () => window?.webContents.send('listen'),
        rapida: quick.ask,
        ilha: () => overlays?.center(),
        ...(process.platform === 'win32' ? { selecao: quick.selection } : {}),
      }
      const apply = (custom: Record<string, string> | undefined) => {
        globalShortcut.unregisterAll()
        const keys = resolveShortcuts(custom)
        for (const s of SHORTCUTS) {
          if (!s.global || !handlers[s.id]) continue
          try {
            if (!globalShortcut.register(accelerator(keys[s.id]), handlers[s.id])) console.warn(`O atalho ${keys[s.id]} já está em uso por outro programa.`)
          } catch (e) {
            console.warn(`Não consegui registar ${keys[s.id]}:`, (e as Error).message)
          }
        }
      }
      const { host } = await import('../server/host.ts')
      const { getSettings } = await import('../server/config.ts')
      host.setShortcuts = apply
      apply(getSettings().shortcuts)
    })
    .catch((e) => {
      dialog.showErrorBox('A OLIVIA não arrancou', String(e?.stack ?? e))
      app.quit()
    })
}
