/** Google Drive, só de leitura. */
import { googleFetch } from './google.ts'

const FILES = 'https://www.googleapis.com/drive/v3/files'
const MAX = 20_000_000

export async function searchDrive(query: string) {
  const term = query.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  const q = new URLSearchParams({
    q: term ? `fullText contains '${term}' and trashed = false` : 'trashed = false',
    pageSize: '10',
    fields: 'files(id,name,mimeType,modifiedTime)',
    // O Drive não deixa ordenar uma pesquisa por texto.
    ...(term ? {} : { orderBy: 'modifiedTime desc' }),
  })
  const { files = [] } = await (await googleFetch(`${FILES}?${q}`)).json()
  return files.map((f: any) => `id=${f.id} ${f.name} (${f.modifiedTime.slice(0, 10)})`).join('\n') || 'Nada encontrado no Drive.'
}

export async function readDrive(id: string) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Identificador de ficheiro inválido.')
  const file = await (await googleFetch(`${FILES}/${id}?fields=name,mimeType,size`)).json()
  if (Number(file.size) > MAX) throw new Error('O ficheiro é demasiado grande.')
  let text: string
  if (file.mimeType.startsWith('application/vnd.google-apps.')) {
    const type = file.mimeType.endsWith('spreadsheet') ? 'text/csv' : 'text/plain'
    text = await (await googleFetch(`${FILES}/${id}/export?mimeType=${encodeURIComponent(type)}`)).text()
  } else {
    const res = await googleFetch(`${FILES}/${id}?alt=media`)
    if (file.mimeType === 'application/pdf') {
      const { extractText, getDocumentProxy } = await import('unpdf')
      text = (await extractText(await getDocumentProxy(new Uint8Array(await res.arrayBuffer())), { mergePages: true })).text
    } else if (/^text\/|json|csv/.test(file.mimeType)) text = await res.text()
    else throw new Error(`Não sei ler ficheiros do tipo ${file.mimeType}.`)
  }
  return `${file.name}\n\n${text.slice(0, 12_000)}`
}
