/** Descarrega os modelos de voz, que são grandes demais para irem no instalador. */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/** Endereço com a revisão fixa e o resumo do conteúdo: um ficheiro diferente não é aceite. */
export type Files = Record<string, { url: string; hash: string; size?: number }>

/** Sem dados durante este tempo, a descarga é dada como perdida. */
const STALLED = 60_000

const digest = async (path: string) => {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export async function downloadFiles(dir: string, files: Files, onBytes: (count: number) => void = () => {}) {
  await mkdir(dir, { recursive: true })
  for (const [name, { url, hash, size = 0 }] of Object.entries(files)) {
    const path = join(dir, name)
    if (existsSync(path)) {
      onBytes(size)
      continue
    }
    const abort = new AbortController()
    let timer = setTimeout(() => abort.abort(), STALLED)
    try {
      const res = await fetch(url, { signal: abort.signal })
      if (!res.ok || !res.body) throw new Error(`Não consegui descarregar a voz (${res.status}).`)
      const count = new Transform({
        transform(chunk: Buffer, _, next) {
          onBytes(chunk.length)
          clearTimeout(timer)
          timer = setTimeout(() => abort.abort(), STALLED)
          next(null, chunk)
        },
      })
      // Vai direto para o disco: podem ser centenas de MB. Só ganha o nome final depois de conferido.
      await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(`${path}.part`), { signal: abort.signal })
      if ((await digest(`${path}.part`)) !== hash) throw new Error('O ficheiro da voz chegou corrompido.')
      await rename(`${path}.part`, path)
    } catch (e) {
      await rm(`${path}.part`, { force: true })
      throw e
    } finally {
      clearTimeout(timer)
    }
  }
}
