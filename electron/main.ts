import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, screen, shell, Tray } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startUpdates } from './updates.ts'
import { startQuick } from './quick.ts'
import { accelerator, resolveShortcuts, SHORTCUTS } from '../shared/shortcuts.ts'

let window: BrowserWindow | undefined
let origin = ''
let tray: Tray | undefined
let quitting = false

async function startBackend() {
  process.env.OLIVIA_DATA ??= join(app.getPath('userData'), 'data')
  // Só depois de definir a pasta de dados é que o servidor pode ser carregado.
  const { startServer } = await import('../server/app.ts')
  const { stopPxpipe } = await import('../server/pxpipe.ts')
  const { host } = await import('../server/host.ts')
  host.captureScreen = captureScreen
  host.readClipboard = readClipboard
  host.writeClipboard = (text) => void clipboard.writeText(text)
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

/** Um ponto no canto do ecrã que mostra se está a ouvir, a pensar ou a falar. */
let mini: BrowserWindow | undefined
let voiceState = 'off'
const COLORS: Record<string, string> = { starting: '#555', listening: '#888', awake: '#4ade80', thinking: '#facc15', speaking: '#60a5fa' }

function updateMini() {
  const wanted = voiceState !== 'off' && !window?.isFocused()
  if (!wanted) return mini?.hide()
  if (!mini || mini.isDestroyed()) {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea
    mini = new BrowserWindow({
      width: 44,
      height: 44,
      x: x + width - 60,
      y: y + height - 60,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      show: false,
    })
    // Arrastável pela borda; carregar no centro abre a OLIVIA.
    const page = `<body style="margin:0;-webkit-app-region:drag;display:grid;place-items:center;height:100vh"><a href="olivia:open" title="OLIVIA" style="-webkit-app-region:no-drag;width:26px;height:26px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 8px #000"></a></body>`
    mini.webContents.on('will-navigate', (event) => {
      event.preventDefault()
      showWindow()
    })
    mini.webContents.on('did-finish-load', updateMini)
    void mini.loadURL(`data:text/html,${encodeURIComponent(page)}`)
  }
  const color = COLORS[voiceState] ?? '#888'
  void mini.webContents.executeJavaScript(`document.querySelector('a').style.background='${color}'`)
  mini.showInactive()
}

ipcMain.on('theme', (event, light) => {
  if (new URL(event.senderFrame!.url).origin !== origin || !window) return
  const color = light === true ? '#ffffff' : '#000000'
  window.setBackgroundColor(color)
  window.setTitleBarOverlay({ color, symbolColor: light === true ? '#000000' : '#ffffff', height: 47 })
})

ipcMain.on('voice-state', (event, state) => {
  if (new URL(event.senderFrame!.url).origin !== origin) return
  voiceState = String(state)
  updateMini()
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
    backgroundColor: '#000000',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#000000', symbolColor: '#ffffff', height: 47 },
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
  void window.loadURL(origin)
}

function showWindow() {
  if (!window) return createWindow()
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function createTray() {
  tray = new Tray(join(import.meta.dirname, '..', 'build', 'tray.png'))
  tray.setToolTip('OLIVIA')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir OLIVIA', click: showWindow },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]),
  )
  tray.on('click', showWindow)
}

ipcMain.handle('show-window', (event) => {
  if (new URL(event.senderFrame!.url).origin === origin) showWindow()
})

ipcMain.handle('pick-folder', async (event) => {
  if (new URL(event.senderFrame!.url).origin !== origin) return null
  const result = await dialog.showOpenDialog(window!, { properties: ['openDirectory'] })
  return result.canceled ? null : result.filePaths[0]
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('before-quit', () => (quitting = true))
  app.on('will-quit', () => globalShortcut.unregisterAll())

  app
    .whenReady()
    .then(async () => {
      // Mantém os atalhos de copiar/colar sem mostrar a barra de menu.
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }]))
      await startBackend()
      createWindow()
      createTray()
      startUpdates()
      const quick = startQuick(origin, (id) => {
        showWindow()
        const target = window!
        const send = () => target.webContents.send('open-conversation', id)
        if (target.webContents.isLoading()) target.webContents.once('did-finish-load', send)
        else send()
      })
      const handlers: Record<string, () => void> = {
        // Mostra ou esconde a OLIVIA a partir de qualquer programa.
        janela: () => (window?.isFocused() ? window.hide() : showWindow()),
        // Fala para a OLIVIA sem dizer o nome.
        ouvir: () => window?.webContents.send('listen'),
        rapida: quick.ask,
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
