/** Gera imagens com o FLUX.1-schnell no NVIDIA Build, com a chave desse fornecedor. */
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_DIR, getKey } from './config.ts'

const URL_FLUX = 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell'
export const IMAGES = join(DATA_DIR, 'images')

const SIZES: Record<string, [number, number]> = {
  quadrado: [1024, 1024],
  horizontal: [1344, 768],
  vertical: [768, 1344],
}

export const canGenerate = () => Boolean(getKey('nvidia'))

/** Guarda a imagem na pasta de dados e devolve o endereço dentro da app. */
export async function generateImage(prompt: string, shape: string): Promise<string> {
  if (!prompt.trim()) throw new Error('Falta descrever a imagem.')
  const key = getKey('nvidia')
  if (!key) throw new Error('Falta a chave da NVIDIA (Definições → Modelos → NVIDIA Build).')
  const [width, height] = SIZES[shape] ?? SIZES.quadrado
  const res = await fetch(URL_FLUX, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.slice(0, 4000), width, height, steps: 4, seed: 0 }),
    signal: AbortSignal.timeout(90_000),
  })
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`A NVIDIA respondeu ${res.status} ao gerar a imagem.`)
  const image = data.artifacts?.[0]
  if (image?.finishReason === 'CONTENT_FILTERED') throw new Error('O serviço recusou essa descrição.')
  if (!image?.base64) throw new Error('O serviço não devolveu nenhuma imagem.')
  const name = `${randomUUID()}.jpg`
  await mkdir(IMAGES, { recursive: true })
  await writeFile(join(IMAGES, name), Buffer.from(image.base64, 'base64'))
  return `/api/images/${name}`
}
