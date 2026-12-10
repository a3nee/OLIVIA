import { app, BrowserWindow, ipcMain, Notification } from 'electron'
import electronUpdater from 'electron-updater'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { staleInstallers } from '../server/versions.ts'
import type { UpdateStatus } from '../shared/types.ts'

const { autoUpdater } = electronUpdater
const EVERY = 60 * 60 * 1000
/** Ao voltar à janela não pergunta ao GitHub mais do que isto. */
const AT_LEAST = 10 * 60 * 1000

let status: UpdateStatus = { state: 'idle', current: app.getVersion() }
let checked = 0
let announced = ''

function set(next: Omit<UpdateStatus, 'current'>) {
  status = { ...next, current: app.getVersion() }
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send('update-status', status)
}

async function check() {
  if (!app.isPackaged) return
  // Não interrompe um download em curso.
  if (status.state === 'downloading') return
  checked = Date.now()
  set({ state: 'checking' })
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    set({ state: 'error', message: (e as Error).message.split('\n')[0].slice(0, 200) })
  }
}

function install() {
  if (!status.version || status.state === 'downloading') return
  set({ state: 'downloading', version: status.version, percent: 0 })
  autoUpdater.downloadUpdate().catch(() => {})
}

/** A app pode ficar semanas junto ao relógio: avisa, uma vez por versão. */
function announce(version: string) {
  if (announced === version) return
  announced = version
  const notice = new Notification({ title: `OLIVIA ${version} disponível`, body: 'Carrega aqui para atualizar.' })
  notice.on('click', install)
  notice.show()
}

/** Apaga os instaladores que o atualizador deixa para trás depois de instalar. */
async function clean() {
  const folder = join(process.env.LOCALAPPDATA ?? '', 'olivia-updater', 'pending')
  const stale = staleInstallers(await readdir(folder).catch(() => []), app.getVersion())
  if (!stale.length) return
  for (const name of [...stale, 'update-info.json', 'current.blockmap']) await rm(join(folder, name), { force: true })
}

/** Procura releases novas no GitHub; só descarrega quando o utilizador carregar em "Atualizar". */
export function startUpdates() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  autoUpdater.on('update-available', (info) => {
    set({ state: 'available', version: info.version })
    announce(info.version)
  })
  autoUpdater.on('update-not-available', () => set({ state: 'latest' }))
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }))
  // Instala em silêncio e volta a abrir a app.
  autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall(true, true))
  autoUpdater.on('error', (e) => set({ state: 'error', version: status.version, message: e.message.split('\n')[0].slice(0, 200) }))

  ipcMain.handle('update-status', () => status)
  ipcMain.handle('update-check', check)
  ipcMain.handle('update-install', install)

  if (app.isPackaged) void clean().catch((e) => console.warn('Não consegui limpar os instaladores antigos:', e.message))
  void check()
  setInterval(check, EVERY)
  app.on('browser-window-focus', () => {
    if (Date.now() - checked > AT_LEAST) void check()
  })
}
