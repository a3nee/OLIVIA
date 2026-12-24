import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// Estas janelas partilham o CSS com a app: uma regra solta (ex.: «.bubble») estragava o chat.
test('os estilos das janelas sobrepostas só se aplicam a elas', () => {
  const css = readFileSync(new URL('../src/overlay.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const loose: string[] = []
  let depth = 0
  let inAt = false
  let head = ''
  for (const ch of css) {
    if (ch === '{') {
      const sel = head.trim()
      if (sel.startsWith('@')) inAt = !sel.startsWith('@media') && !sel.startsWith('@supports')
      else if (!(inAt && depth > 0))
        for (const part of sel.split(',')) if (!part.trim().startsWith('html.overlay')) loose.push(part.trim())
      depth++
      head = ''
    } else if (ch === '}') {
      depth--
      if (depth === 0) inAt = false
      head = ''
    } else if (ch === ';') head = ''
    else head += ch
  }
  assert.deepEqual(loose, [])
})
