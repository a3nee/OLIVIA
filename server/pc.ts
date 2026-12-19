/** Comandos do computador. Só um conjunto fixo: nunca se executa texto vindo do modelo. */
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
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

/** A pasta Transferências do utilizador. */
export const downloadsDir = () => process.env.OLIVIA_DOWNLOADS || join(homedir(), 'Downloads')

/** Ficheiros soltos (sem pastas) na pasta, com tamanho e idade, para o modelo propor como arrumar. */
export function listFiles(dir: string, now = Date.now()): string {
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => ({ name: e.name, stat: statSync(join(dir, e.name)) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
    .slice(0, 150)
  if (!files.length) return 'Não há ficheiros soltos.'
  return files.map((f) => `${f.name} | ${(f.stat.size / 1_048_576).toFixed(1)} MB | há ${Math.floor((now - f.stat.mtimeMs) / 86_400_000)} dias`).join('\n')
}

export interface Move {
  ficheiro: string
  pasta: string
}

/** Só nomes simples, sem caminhos: nada sai da pasta, nada se sobrepõe, nada se apaga. */
export function planMoves(dir: string, moves: Move[]): { from: string; to: string; line: string }[] {
  const plain = (name: string) => name.length > 0 && name.length <= 80 && !/[\\/:*?"<>|]/.test(name) && !/^\.+$/.test(name.trim())
  const plan: { from: string; to: string; line: string }[] = []
  for (const m of moves.slice(0, 200)) {
    const file = String(m.ficheiro ?? '')
    const folder = String(m.pasta ?? '').trim()
    if (!plain(file) || !plain(folder)) continue
    const from = join(dir, file)
    const to = join(dir, folder, file)
    if (!existsSync(from) || !statSync(from).isFile() || existsSync(to)) continue
    plan.push({ from, to, line: `${file} → ${folder}/` })
  }
  return plan
}

export function moveFiles(plan: { from: string; to: string }[]): string {
  let moved = 0
  for (const p of plan) {
    mkdirSync(dirname(p.to), { recursive: true })
    renameSync(p.from, p.to)
    moved++
  }
  return `Arrumei ${moved} ficheiro${moved === 1 ? '' : 's'}.`
}

/** O que mais pesa no PC agora: memória, processador e os programas maiores. */
export async function busiest(): Promise<string> {
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
$top = Get-Process | Group-Object Name | ForEach-Object { [pscustomobject]@{ Programa = $_.Name; Processos = $_.Count; MB = [int](($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB); CPUs = [int](($_.Group | Measure-Object CPU -Sum).Sum) } } | Sort-Object MB -Descending | Select-Object -First 12
[pscustomobject]@{ MemoriaTotalMB = [int]($os.TotalVisibleMemorySize / 1024); MemoriaLivreMB = [int]($os.FreePhysicalMemory / 1024); CargaCPU = $cpu; Maiores = $top } | ConvertTo-Json -Compress -Depth 3`
  const { stdout } = await powershell(script)
  const r = JSON.parse(stdout)
  const rows = [r.Maiores].flat().map((p: any) => `${p.Programa} | ${p.MB} MB | ${p.Processos} processo(s) | ${p.CPUs} s de CPU acumulados`)
  return `Memória: ${r.MemoriaTotalMB - r.MemoriaLivreMB} de ${r.MemoriaTotalMB} MB em uso. Processador: ${r.CargaCPU ?? '?'}% agora.\nProgramas que mais memória usam:\n${rows.join('\n')}`
}
