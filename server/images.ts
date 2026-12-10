/** Gera imagens com o FLUX.2 Klein: na Cloudflare Workers AI e, de reserva, no NVIDIA Build. */
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_DIR, getKey } from './config.ts'

const URL_NVIDIA = 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.2-klein-4b'
export const IMAGES = join(DATA_DIR, 'images')

const SIZES: Record<string, [number, number]> = {
  quadrado: [1024, 1024],
  horizontal: [1344, 768],
  vertical: [768, 1344],
}

export const cloudflareReady = () => Boolean(getKey('cloudflare') && getKey('cloudflare-account'))
export const canGenerate = () => cloudflareReady() || Boolean(getKey('nvidia'))

async function cloudflare(prompt: string, width: number, height: number): Promise<string> {
  const form = new FormData()
  form.set('prompt', prompt)
  form.set('width', String(width))
  form.set('height', String(height))
  const url = `https://api.cloudflare.com/client/v4/accounts/${getKey('cloudflare-account')}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getKey('cloudflare')}` },
    body: form,
    signal: AbortSignal.timeout(120_000),
  })
  const data: any = await res.json().catch(() => ({}))
  if (res.status === 401 || res.status === 403) throw new Error('A Cloudflare não aceitou o código: confirma o Account ID e o API token na página Plugins.')
  if (res.status === 429) throw new Error('Chegaste ao limite diário gratuito da Cloudflare. Renova à meia-noite (UTC).')
  if (!res.ok) {
    const why = String(data.errors?.[0]?.message ?? '').slice(0, 200)
    throw new Error(`A Cloudflare respondeu ${res.status} ao gerar a imagem.${why && ` (${why})`}`)
  }
  const image = data.result?.image ?? data.image
  if (!image) throw new Error('A Cloudflare não devolveu nenhuma imagem.')
  return image
}

async function nvidia(prompt: string, width: number, height: number): Promise<string> {
  const res = await fetch(URL_NVIDIA, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getKey('nvidia')}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, width, height, steps: 4 }),
    signal: AbortSignal.timeout(240_000),
  })
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok) {
    // A NVIDIA retira modelos: o motivo que ela dá diz logo o que se passou.
    const why = typeof data.detail === 'string' ? ` (${data.detail.slice(0, 200)})` : ''
    throw new Error(`A NVIDIA respondeu ${res.status} ao gerar a imagem.${why}`)
  }
  const image = data.artifacts?.[0]
  if (image?.finishReason === 'CONTENT_FILTERED') throw new Error('O serviço recusou essa descrição.')
  if (!image?.base64) throw new Error('O serviço não devolveu nenhuma imagem.')
  return image.base64
}

/** Guarda a imagem na pasta de dados e devolve o endereço dentro da app. */
export async function generateImage(prompt: string, shape: string): Promise<string> {
  if (!prompt.trim()) throw new Error('Falta descrever a imagem.')
  if (!canGenerate()) throw new Error('Falta ligar a Cloudflare (página Plugins → Gerar imagens).')
  const [width, height] = SIZES[shape] ?? SIZES.quadrado
  const text = prompt.slice(0, 4000)
  let image: string
  if (!cloudflareReady()) image = await nvidia(text, width, height)
  else {
    try {
      image = await cloudflare(text, width, height)
    } catch (error) {
      if (!getKey('nvidia')) throw error
      // Se a reserva também falhar, o que interessa é o erro da Cloudflare.
      image = await nvidia(text, width, height).catch(() => {
        throw error
      })
    }
  }
  const name = `${randomUUID()}.jpg`
  await mkdir(IMAGES, { recursive: true })
  await writeFile(join(IMAGES, name), Buffer.from(image, 'base64'))
  return `/api/images/${name}`
}
