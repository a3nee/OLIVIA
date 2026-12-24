import type { Attachment } from '../shared/types.ts'
import { api } from './api.ts'

export const MAX_FILE = 200_000
const MAX_DOCUMENT = 20_000_000
const MAX_IMAGE_SIDE = 1600

/** Reduz a imagem antes de a enviar: poupa tokens e espaço. */
async function toImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

const base64 = (file: File) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(file)
  })

/** Lê um ficheiro para anexar; o erro diz à pessoa o que se passou. */
export async function readAttachment(file: File, onNote: (message: string) => void): Promise<Attachment> {
  if (/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) {
    const image = await toImage(file).catch(() => {
      throw new Error(`Não consegui abrir a imagem ${file.name}.`)
    })
    return { name: file.name || 'captura.jpg', text: '', image }
  }
  if (/\.(pdf|docx)$/i.test(file.name)) {
    if (file.size > MAX_DOCUMENT) throw new Error(`${file.name} é demasiado grande (máx. 20 MB).`)
    const { text } = await api<{ text: string }>('extract', 'POST', { name: file.name, data: await base64(file) })
    if (!text) throw new Error(`${file.name} não tem texto: parece digitalizado. Anexa antes fotografias das páginas.`)
    if (text.length > MAX_FILE) onNote(`${file.name} é comprido: só vai o começo (cerca de ${Math.round((MAX_FILE / text.length) * 100)}%).`)
    return { name: file.name, text: text.slice(0, MAX_FILE) }
  }
  if (file.size > MAX_FILE) throw new Error(`${file.name} é demasiado grande (máx. 200 KB).`)
  const text = await file.text()
  if (text.includes('\0')) throw new Error(`Não sei ler ${file.name}. Serve imagem, PDF, Word (.docx) ou texto.`)
  return { name: file.name, text }
}
