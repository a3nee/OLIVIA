/** A janela rápida (Ctrl+Alt+K) e o texto selecionado noutro programa (Ctrl+Alt+L). */
import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen } from 'electron'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const WIN32 = `Add-Type -Namespace Olivia -Name Win -MemberDefinition '
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);'
$s = New-Object -ComObject WScript.Shell
`
const powershell = async (script: string) =>
  (
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WIN32 + script, 'utf16le').toString('base64')], {
      windowsHide: true,
      timeout: 10_000,
    })
  ).stdout.trim()

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Copia o que está selecionado no programa da frente, sem estragar o que já estava copiado. */
async function readSelection() {
  // Nos testes nunca se carrega em teclas: o programa da frente pode ser qualquer um.
  if (process.env.OLIVIA_TEST) return { text: process.env.OLIVIA_TEST_SELECTION ?? '', handle: '1' }
  const before = await clipboard.readText()
  await clipboard.writeText('')
  // As teclas do atalho ainda estão em baixo: um Ctrl+C agora seria um Ctrl+Alt+C.
  const handle = await powershell(`
$w = [Olivia.Win]::GetForegroundWindow()
for ($i = 0; $i -lt 40; $i++) {
  if (-not (17, 18, 76 | Where-Object { [Olivia.Win]::GetAsyncKeyState($_) -band 0x8000 })) { break }
  Start-Sleep -Milliseconds 40
}
$s.SendKeys('^c')
$w.ToInt64()`)
  let text = ''
  for (let i = 0; i < 12 && !text; i++) {
    await sleep(50)
    text = await clipboard.readText()
  }
  await clipboard.writeText(before)
  return { text, handle }
}

/** Cola o texto por cima da seleção. false se o programa de onde veio já não aceitou. */
async function pasteInto(handle: string, text: string) {
  if (!/^\d+$/.test(handle)) return false
  if (process.env.OLIVIA_TEST) {
    console.log(`colado ${JSON.stringify(text)}`)
    return true
  }
  const before = await clipboard.readText()
  await clipboard.writeText(text)
  const result = await powershell(`
$h = [IntPtr]${handle}
[void][Olivia.Win]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 250
if ([Olivia.Win]::GetForegroundWindow() -ne $h) { 'nao'; exit }
$s.SendKeys('^v')
'sim'`).catch(() => 'nao')
  // Se não colou, o resultado fica copiado para a pessoa colar à mão.
  if (result !== 'sim') return false
  setTimeout(() => void clipboard.writeText(before), 900)
  return true
}

export function startQuick(origin: string, openInMain: (conversationId: string) => void) {
  let win: BrowserWindow | undefined
  let handle = ''
  let working = false

  const mine = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    Boolean(win && !win.isDestroyed() && event.sender === win.webContents && new URL(event.senderFrame!.url).origin === origin)

  const create = async () => {
    if (win && !win.isDestroyed()) return win
    win = new BrowserWindow({
      width: 700,
      height: 540,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
    win.on('blur', () => !working && !process.env.OLIVIA_TEST && win?.hide())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    await win.loadURL(`${origin}/#rapido`)
    return win
  }

  const show = async (payload: { text?: string; error?: string }) => {
    const target = await create()
    const { x, y, width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    target.setPosition(Math.round(x + (width - 700) / 2), Math.round(y + height * 0.16))
    target.webContents.send('quick-show', payload)
    target.show()
    target.focus()
  }

  const ask = () => {
    if (win?.isVisible()) return win.hide()
    void show({})
  }
  const selection = async () => {
    if (working) return
    working = true
    win?.hide()
    try {
      const found = await readSelection()
      handle = found.handle
      await show(found.text.trim() ? { text: found.text } : { error: 'Seleciona primeiro algum texto e carrega outra vez em Ctrl+Alt+L.' })
    } catch (e) {
      await show({ error: `Não consegui ler o texto selecionado: ${(e as Error).message}` })
    } finally {
      working = false
    }
  }

  ipcMain.on('quick-hide', (event) => mine(event) && win?.hide())
  ipcMain.on('quick-open', (event, id) => {
    if (!mine(event) || typeof id !== 'string') return
    win?.hide()
    openInMain(id)
  })
  ipcMain.handle('quick-replace', async (event, text) => {
    if (!mine(event) || typeof text !== 'string' || !text) return false
    working = true
    win?.hide()
    try {
      const done = await pasteInto(handle, text)
      if (!done) await show({ error: 'Não consegui colar no programa. O resultado ficou copiado: cola com Ctrl+V.' })
      return done
    } finally {
      working = false
    }
  })

  globalShortcut.register('Control+Alt+K', ask)
  if (process.platform === 'win32') globalShortcut.register('Control+Alt+L', () => void selection())
  // Para os testes, que não podem carregar em atalhos globais.
  if (process.env.OLIVIA_TEST) {
    app.on('olivia-test-ask' as any, ask)
    app.on('olivia-test-selection' as any, () => void selection())
  }
  // A janela escondida não pode impedir a app de fechar.
  app.on('before-quit', () => win?.destroy())
}
