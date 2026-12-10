/**
 * Falar com a OLIVIA pelo telemóvel. Desligado por omissão. Só conversa e
 * lembretes: sem acesso ao computador, às contas ou à memória. Exige o código
 * que vai no endereço mostrado nas Definições. Não usa HTTPS, por isso é para a
 * rede de casa ou para uma rede privada como o Tailscale.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { networkInterfaces } from 'node:os'
import { AUTO, type Conversation } from '../shared/types.ts'
import { send } from './chat.ts'
import { getKey, getSettings, setKey } from './config.ts'
import { conversations } from './db.ts'

const PORT = 4748
const TITLE = 'Telemóvel'
let server: Server | undefined

const digest = (s: string) => createHash('sha256').update(s).digest()

function token() {
  let value = getKey('phone')
  if (!value) setKey('phone', (value = randomBytes(18).toString('base64url')))
  return value
}

export const phoneLinks = (port = PORT) =>
  server
    ? Object.values(networkInterfaces())
        .flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal)
        .map((i) => `http://${i!.address}:${port}/#${token()}`)
    : []

function conversation(): Conversation {
  const found = conversations.list().find((c) => c.title === TITLE)
  const now = Date.now()
  const next: Conversation = {
    ...(found ?? { id: randomUUID(), title: TITLE, projectId: null, modelId: AUTO, effort: 'medium', pinned: false, createdAt: now }),
    // Seja o que for que se tenha escolhido no PC, pelo telemóvel não há acesso a nada.
    mode: 'chat',
    web: false,
    useMemory: false,
    updatedAt: now,
  }
  conversations.save(next)
  return next
}

// O código vem depois do «#», que o browser nunca envia no endereço.
const PAGE = `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OLIVIA</title><style>
body{margin:0;background:#000;color:#eee;font:16px/1.5 system-ui;display:flex;flex-direction:column;height:100dvh}
#log{flex:1;overflow:auto;padding:16px}p{white-space:pre-wrap;margin:0 0 12px;padding:10px 14px;border-radius:14px;background:#111}
p.me{background:#fff;color:#000;margin-left:20%}form{display:flex;gap:8px;padding:12px}
input{flex:1;padding:12px;border-radius:12px;border:1px solid #333;background:#0a0a0a;color:#fff;font:inherit}
button{padding:12px 16px;border-radius:12px;border:0;background:#fff;font:inherit}</style>
<div id="log"></div><form><input placeholder="Escreve à Olivia" autocomplete="off" required><button>Enviar</button></form>
<script>
const key=location.hash.slice(1),log=document.getElementById('log'),form=document.querySelector('form'),input=form.querySelector('input')
const add=(text,me)=>{const p=document.createElement('p');p.textContent=text;if(me)p.className='me';log.append(p);p.scrollIntoView();return p}
form.onsubmit=async e=>{e.preventDefault();const text=input.value;input.value='';add(text,true);const p=add('…')
try{const r=await fetch('/send',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({text})})
const d=await r.json();p.textContent=d.reply||d.error}catch{p.textContent='Sem ligação ao computador.'}p.scrollIntoView()}
</script></html>`

export function createPhoneServer() {
  return createServer(async (req, res) => {
    const reply = (status: number, value: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(value))
    }
    try {
      if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
        })
        return res.end(PAGE)
      }
      if (req.method !== 'POST' || req.url !== '/send') return reply(404, { error: 'Não existe' })
      const given = req.headers.authorization?.replace(/^Bearer /, '') ?? ''
      if (!timingSafeEqual(digest(given), digest(token()))) return reply(401, { error: 'Código errado. Abre o endereço das Definições.' })
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 20_000) return reply(413, { error: 'Mensagem demasiado grande' })
      }
      const text = String(JSON.parse(raw).text ?? '').trim()
      if (!text) return reply(400, { error: 'Mensagem vazia' })
      const abort = new AbortController()
      res.on('close', () => abort.abort())
      let answer = ''
      await send(
        conversation(),
        { content: text, attachments: [] },
        (event) => {
          if (event.type === 'done') answer = event.message.content || event.message.error
        },
        abort.signal,
        'phone',
      )
      reply(200, { reply: answer })
    } catch (e) {
      reply(500, { error: (e as Error).message })
    }
  })
}

/** Liga ou desliga conforme as Definições. */
export function syncPhone() {
  const wanted = getSettings().assistant.phone
  if (wanted && !server) {
    server = createPhoneServer()
    server.on('error', (e) => {
      console.warn('Acesso pelo telemóvel indisponível:', e.message)
      server = undefined
    })
    server.listen(PORT, '0.0.0.0')
  } else if (!wanted && server) {
    server.close()
    server.closeAllConnections()
    server = undefined
  }
}
