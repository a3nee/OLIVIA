/** Procura nos documentos de uma pasta escolhida pela pessoa. */
import { readdir, readFile, stat } from 'node:fs/promises'
import { extname, join, relative } from 'node:path'
import { plain } from './pc.ts'

const TYPES = new Set(['.txt', '.md', '.csv', '.json', '.pdf', '.docx'])
const MAX_FILES = 1500
const MAX_SIZE = 20_000_000
const CHUNK = 1500
const cache = new Map<string, { changed: number; text: string }>()

/** O texto de um PDF ou Word que a pessoa anexou. */
export async function textFrom(name: string, data: Buffer): Promise<string> {
  const type = extname(name).toLowerCase()
  if (type === '.pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf')
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: true })
    return text
  }
  if (type === '.docx') {
    const { default: mammoth } = await import('mammoth')
    return (await mammoth.extractRawText({ buffer: data })).value
  }
  return data.toString('utf8')
}

const extract = async (path: string) => textFrom(path, await readFile(path))

async function textOf(path: string): Promise<string> {
  const info = await stat(path)
  if (info.size > MAX_SIZE) return ''
  const cached = cache.get(path)
  if (cached?.changed === info.mtimeMs) return cached.text
  const text = await extract(path).catch(() => '')
  cache.set(path, { changed: info.mtimeMs, text })
  return text
}

/** Os excertos com mais palavras da pesquisa. */
export async function searchDocuments(folder: string, query: string): Promise<string> {
  const words = [...new Set(plain(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2))]
  if (!words.length) throw new Error('Diz o que queres procurar.')
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const files = entries
    .filter((e) => e.isFile() && TYPES.has(extname(e.name).toLowerCase()))
    .map((e) => join(e.parentPath, e.name))
    .filter((f) => !/(^|[\\/])(node_modules|\.[^\\/]+)[\\/]/.test(relative(folder, f)))
    .slice(0, MAX_FILES)
  const found: { score: number; name: string; excerpt: string }[] = []
  for (const file of files) {
    const text = await textOf(file)
    const name = relative(folder, file)
    for (let at = 0; at < text.length; at += CHUNK - 200) {
      const excerpt = text.slice(at, at + CHUNK)
      const where = plain(`${name} ${excerpt}`)
      // Palavras diferentes contam mais do que repetições.
      const score = words.reduce((n, w) => n + (where.includes(w) ? 10 + Math.min(5, where.split(w).length - 1) : 0), 0)
      if (score) found.push({ score, name, excerpt })
    }
  }
  const best = found.sort((a, b) => b.score - a.score).slice(0, 6)
  if (!best.length) return `Nada encontrado em ${files.length} documentos.`
  return best.map((f) => `<excerto ficheiro=${JSON.stringify(f.name)}>\n${f.excerpt}\n</excerto>`).join('\n')
}
