import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, shell, Tray } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startUpdates } from './updates.ts'

let window: BrowserWindow | undefined
let origin = ''
let tray: Tray | undefined
let quitting = false

async function startBackend() {
  process.env.OLIVIA_DATA ??= join(app.getPath('userData'), 'data')
  // Só depois de definir a pasta de dados é que o servidor pode ser carregado.
  const { startServer } = await import('../server/app.ts')
  const { stopPxpipe } = await import('../server/pxpipe.ts')
  app.on('will-quit', stopPxpipe)
  // A porta fixa mantém as preferências da interface; se estiver ocupada, usa outra.
  const port = await startServer(4747).catch(() => startServer(0))
  origin = `http://127.0.0.1:${port}`
}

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
  window.once('ready-to-show', () => {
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
      // Mostra ou esconde a OLIVIA a partir de qualquer programa.
      globalShortcut.register('Control+Alt+O', () => (window?.isFocused() ? window.hide() : showWindow()))
    })
    .catch((e) => {
      dialog.showErrorBox('A OLIVIA não arrancou', String(e?.stack ?? e))
      app.quit()
    })
}
