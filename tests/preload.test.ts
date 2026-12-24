import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

// A 0.19.0 apagou onListen da ponte: a voz chamava-o ao arrancar e a janela ficava toda preta.
test('tudo o que a interface usa de window.olivia existe na ponte do Electron', () => {
  const preload = readFileSync(new URL('../electron/preload.cjs', import.meta.url), 'utf8')
  const dir = new URL('../src/', import.meta.url)
  const used = new Set<string>()
  const walk = (url: URL) => {
    for (const entry of readdirSync(url, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(new URL(`${entry.name}/`, url))
      else if (/\.tsx?$/.test(entry.name))
        for (const m of readFileSync(new URL(entry.name, url), 'utf8').matchAll(/window\.olivia\??\.(\w+)(?:\??\.(\w+))?/g)) {
          used.add(m[1])
          // Os grupos (overlay, quick, update) têm de ter também o que se usa lá dentro.
          if (m[2] && /^(overlay|quick|update)$/.test(m[1])) used.add(m[2])
        }
    }
  }
  walk(dir)
  const missing = [...used].filter((name) => !new RegExp(`\\b${name}\\s*:`).test(preload))
  assert.deepEqual(missing, [])
})
