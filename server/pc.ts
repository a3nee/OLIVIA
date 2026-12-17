/** Comandos do computador. Só um conjunto fixo: nunca se executa texto vindo do modelo. */
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const powershell = (script: string) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15_000 })

const start = (command: string, args: string[]) => spawn(command, args, { detached: true, stdio: 'ignore' }).unref()

export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export interface App {
  Name: string
  AppID: string
}

/** A aplicação instalada que melhor corresponde ao nome pedido. */
export function findApp(apps: App[], wanted: string): App | undefined {
  const name = plain(wanted)
  if (name.length < 2) return
  const rank = (a: App) => (plain(a.Name) === name ? 0 : 1)
  return apps
    .filter((a) => plain(a.Name).includes(name) && !/uninstall|desinstalar/i.test(a.Name))
    .sort((a, b) => rank(a) - rank(b) || a.Name.length - b.Name.length)[0]
}

export async function openApp(wanted: string) {
  const { stdout } = await powershell('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress')
  const app = findApp([JSON.parse(stdout)].flat(), wanted)
  if (!app) throw new Error(`Não encontrei nenhuma aplicação chamada «${wanted}».`)
  start('explorer.exe', [`shell:AppsFolder\\${app.AppID}`])
  return `Abri ${app.Name}.`
}

export function openSite(address: string) {
  const url = new URL(address)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Só abro endereços http ou https.')
  start('rundll32.exe', ['url.dll,FileProtocolHandler', url.href])
  return `Abri ${url.hostname}.`
}

/** Teclas multimédia do Windows: código e quantas vezes. */
const KEYS: Record<string, [number, number]> = {
  subir: [175, 5],
  descer: [174, 5],
  silenciar: [173, 1],
  pausa: [179, 1],
  seguinte: [176, 1],
  anterior: [177, 1],
}

export async function mediaKey(action: string) {
  if (!Object.hasOwn(KEYS, action)) throw new Error('Comando de som desconhecido.')
  const [code, times] = KEYS[action]
  await powershell(`$s = New-Object -ComObject WScript.Shell; 1..${times} | ForEach-Object { $s.SendKeys([string][char]${code}) }`)
  return 'Feito.'
}

export function lock() {
  start('rundll32.exe', ['user32.dll,LockWorkStation'])
  return 'Computador bloqueado.'
}

/** Mostra uma pasta no gestor de ficheiros. */
export function openFolder(path: string) {
  start(process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open', [path])
}
