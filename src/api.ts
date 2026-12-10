import type { StreamEvent } from '../shared/types.ts'

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  })
  const json = await res.json().catch(() => ({ error: 'Sem ligação ao servidor da OLIVIA.' }))
  if (!res.ok) throw new Error(json.error ?? `Erro ${res.status}`)
  return json as T
}

export async function stream(path: string, body: unknown, signal: AbortSignal, onEvent: (e: StreamEvent) => void) {
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}))
    throw new Error(json.error ?? `Erro ${res.status}`)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += value
    const parts = buffer.split('\n\n')
    buffer = parts.pop()!
    for (const part of parts) onEvent(JSON.parse(part.slice('data: '.length)))
  }
}
