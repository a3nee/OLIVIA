/**
 * Mostra o site de um projeto ao lado do chat. Tem um servidor à parte, noutra porta:
 * o que a página fizer fica fora da origem da OLIVIA e não chega à API dela.
 */
import { randomBytes } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve, sep } from 'node:path'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8',
}

/** A página inicial do projeto, relativa à pasta; null se não for um site. */
export function entryOf(folder: string): string | null {
  for (const dir of ['', 'dist', 'public', 'build']) {
    if (existsSync(join(folder, dir, 'index.html'))) return dir ? `${dir}/index.html` : 'index.html'
  }
  try {
    return readdirSync(folder).find((f) => /\.html?$/i.test(f)) ?? null
  } catch {
    return null
  }
}

/** O ficheiro pedido, só se estiver mesmo dentro da pasta e não for escondido. */
export function fileIn(folder: string, path: string): string | null {
  if (path.split(/[\\/]/).some((part) => part.startsWith('.'))) return null
  const file = resolve(folder, path)
  if (!existsSync(file) || !statSync(file).isFile()) return null
  // realpath: um atalho dentro da pasta não pode apontar para fora dela.
  return realpathSync(file).startsWith(realpathSync(folder) + sep) ? file : null
}

const folders = new Map<string, string>()
let port: Promise<number> | undefined

function start(): Promise<number> {
  const server = createServer((req, res) => {
    let file: string | null = null
    try {
      const [, token, ...rest] = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).split('/')
      const folder = folders.get(token)
      if (folder && req.method === 'GET') file = fileIn(folder, rest.join('/') || 'index.html')
    } catch {
      /* endereço mal formado */
    }
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Não encontrado')
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    createReadStream(file).pipe(res)
  })
  server.unref()
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port))
  })
}

export async function previewUrl(folder: string): Promise<string | null> {
  const entry = folder ? entryOf(folder) : null
  if (!entry) return null
  let token = [...folders].find(([, f]) => f === folder)?.[0]
  if (!token) folders.set((token = randomBytes(18).toString('base64url')), folder)
  return `http://127.0.0.1:${await (port ??= start())}/${token}/${entry}`
}
