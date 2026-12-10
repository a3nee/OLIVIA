import { app, BrowserWindow, ipcMain } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateStatus } from '../shared/types.ts'

const { autoUpdater } = electronUpdater
const EVERY = 4 * 60 * 60 * 1000

let status: UpdateStatus = { state: 'idle', current: app.getVersion() }

function set(next: Omit<UpdateStatus, 'current'>) {
  status = { ...next, current: app.getVersion() }
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send('update-status', status)
}

async function check() {
  if (!app.isPackaged) return
  // Não interrompe um download em curso.
  if (status.state === 'downloading') return
  set({ state: 'checking' })
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    set({ state: 'error', message: (e as Error).message.split('\n')[0].slice(0, 200) })
  }
}

/** Procura releases novas no GitHub; só descarrega quando o utilizador carregar em "Atualizar". */
export function startUpdates() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  autoUpdater.on('update-available', (info) => set({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => set({ state: 'latest' }))
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }))
  // Instala em silêncio e volta a abrir a app.
  autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall(true, true))
  autoUpdater.on('error', (e) => set({ state: 'error', version: status.version, message: e.message.split('\n')[0].slice(0, 200) }))

  ipcMain.handle('update-status', () => status)
  ipcMain.handle('update-check', check)
  ipcMain.handle('update-install', () => {
    if (!status.version || status.state === 'downloading') return
    set({ state: 'downloading', version: status.version, percent: 0 })
    autoUpdater.downloadUpdate().catch(() => {})
  })

  void check()
  setInterval(check, EVERY)
}
