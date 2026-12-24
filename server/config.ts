import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { EFFORTS, type Effort, type Model, type Provider, type Settings, type Skill } from '../shared/types.ts'

export const DATA_DIR = process.env.OLIVIA_DATA ?? join(import.meta.dirname, '..', 'data')
mkdirSync(DATA_DIR, { recursive: true })

const CONFIG = join(DATA_DIR, 'config.json')
const KEYS = join(DATA_DIR, 'keys.json')

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

/** O que se perdeu ou recuperou ao ler os dados, para contar à pessoa. */
export const recovered: string[] = []

/** Põe de lado um ficheiro estragado, sem o apagar. */
export function setAside(path: string) {
  if (existsSync(path)) renameSync(path, `${path}.estragado-${Date.now()}`)
}

/** Lê um ficheiro nosso; se estiver estragado usa a cópia ou, sem ela, começa de novo. */
export function readSafe<T>(path: string, fallback: T, what: string): T {
  try {
    return readJson(path, fallback)
  } catch (e) {
    // Só o conteúdo estragado: um ficheiro bloqueado por outro programa não se mexe.
    if (!(e instanceof SyntaxError)) throw e
  }
  let copy: T | undefined
  try {
    copy = readJson<T | undefined>(path + '.bak', undefined)
  } catch {
    // A cópia também não se lê.
  }
  setAside(path)
  if (copy !== undefined) writeJson(path, copy)
  recovered.push(copy === undefined ? `${what}: o ficheiro estava estragado e não havia cópia, por isso voltou ao início.` : `${what}: o ficheiro estava estragado e foi recuperado da cópia.`)
  console.warn(recovered.at(-1))
  return copy ?? fallback
}

function replaceFile(path: string, text: string) {
  const file = openSync(path + '.tmp', 'w')
  try {
    writeFileSync(file, text)
    // Sem isto, um corte de energia pode deixar o ficheiro vazio.
    fsyncSync(file)
  } finally {
    closeSync(file)
  }
  renameSync(path + '.tmp', path)
}

/** A cópia tem sempre o mesmo que o original: uma chave apagada não fica lá esquecida. */
export function writeJson(path: string, value: unknown) {
  const text = JSON.stringify(value, null, 2)
  replaceFile(path, text)
  replaceFile(path + '.bak', text)
}

const model = (providerId: string, id: string, label: string, efforts: readonly Effort[] = EFFORTS): Model => ({
  id: `${providerId}:${id}`,
  providerId,
  model: id,
  label,
  efforts: [...efforts],
  enabled: true,
})

/** Modelos que se acrescentam sozinhos quando se guarda a chave de um fornecedor ainda vazio. */
const SUGGESTED: Record<string, Model[]> = {
  nvidia: [model('nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 'Nemotron 3 Ultra', ['low', 'medium', 'high'])],
}

export function addSuggestedModels(providerId: string) {
  const settings = getSettings()
  if (settings.models.some((m) => m.providerId === providerId) || !SUGGESTED[providerId]) return
  saveSettings({ ...settings, models: [...settings.models, ...SUGGESTED[providerId]] })
}

/** Modelos que o Codex CLI desta conta anuncia (cache local do próprio CLI). */
function codexModels(): Model[] {
  try {
    const cache = readJson<{ models: any[] }>(join(homedir(), '.codex', 'models_cache.json'), { models: [] })
    const found = cache.models
      .filter((m) => m.visibility === 'list')
      .map((m) =>
        model(
          'codex',
          m.slug,
          m.display_name ?? m.slug,
          EFFORTS.filter((e) => (m.supported_reasoning_levels ?? []).some((l: any) => l.effort === e)),
        ),
      )
    if (found.length) return found
  } catch {
    // cache ilegível: usa a lista fixa
  }
  return [model('codex', 'gpt-6-sol', 'GPT-6-Sol'), model('codex', 'gpt-6-luna', 'GPT-6-Luna')]
}

function pxpipeDefaults() {
  const path = 'C:\\pxpipe-0.14.0'
  return { enabled: existsSync(join(path, 'dist', 'node.js')), path, port: 47823 }
}

const defaultCommands = () => [
  { name: 'resumir', prompt: 'Resume em pontos curtos o seguinte:' },
  { name: 'traduzir', prompt: 'Traduz para inglês, mantendo o tom:' },
  { name: 'corrigir', prompt: 'Corrige a ortografia e a gramática, sem mudar o sentido. Mostra só o texto corrigido:' },
  { name: 'explicar', prompt: 'Explica de forma simples, com um exemplo:' },
  { name: 'email', prompt: 'Escreve um email claro e educado sobre o seguinte:' },
  { name: 'encomenda', prompt: 'Vê na web o estado desta encomenda dos CTT (código de seguimento) e diz-me onde está e quando deve chegar:' },
  { name: 'preco', prompt: 'Vigia o preço deste jogo (ou produto): cria um vigia que me avise quando descer abaixo do valor que eu indicar. Se eu não disser o valor, pergunta-me primeiro:' },
  { name: 'gastos', prompt: 'Lê os e-mails dos últimos 30 dias com faturas e recibos e faz-me uma tabela dos gastos por categoria, com o total no fim. Diz-me de que e-mails tiraste cada valor:' },
  { name: 'cartoes', prompt: 'Faz-me cartões de estudo (flashcards) sobre o seguinte, num bloco ```cartoes com uma linha por cartão no formato «pergunta :: resposta»:' },
  { name: 'questionario', prompt: 'Faz-me um questionário para estudar, com correção no fim, sobre esta disciplina e matéria:' },
  { name: 'plano', prompt: 'Faz-me um plano de estudo, dia a dia, até à data do teste, repartindo a matéria. Se faltar a matéria ou a data, pergunta. Depois de eu aprovar, marca um lembrete por cada dia de estudo:' },
  { name: 'exercicio', prompt: 'Resolve passo a passo o exercício da imagem anexada, explicando cada passo para eu perceber e não só copiar:' },
  { name: 'horario', prompt: 'Lê o horário escolar da imagem anexada e guarda todas as aulas na minha agenda:' },
  { name: 'arrumar', prompt: 'Vê os ficheiros da minha pasta Transferências e propõe como arrumá-los em subpastas por tipo (faturas, imagens, instaladores…). Mostra-me o plano e só mexes depois de eu confirmar:' },
  { name: 'git', prompt: 'Vê o estado do repositório git deste projeto (git status e git diff), resume-me o que mudou, propõe uma mensagem de commit e só faz o commit depois de eu aprovar. Nunca faças push sem eu pedir:' },
  { name: 'correr', prompt: 'Corre este projeto (descobre como: package.json, README…), espera que arranque e, se houver erros, mostra-mos em português simples com a causa provável e a correção; só corriges depois de eu autorizar:' },
  { name: 'testes', prompt: 'Escreve testes para o código que indicar (ou o que mudou), corre-os e mostra-me o resultado; se algum falhar, diz porquê e propõe a correção:' },
  { name: 'lento', prompt: 'O meu PC está lento: vê o que mais pesa agora (memória e processador) e diz-me, em palavras simples, o que posso fechar e o que fazer:' },
]

const assistantDefaults = () => ({ pcControl: true, documentsFolder: '', googleClientId: '', phone: false, startup: true, briefing: true, place: '', importantSenders: '', disabledPlugins: [] as string[], skills: [] as Skill[] })

const antigravityProvider = (): Provider => ({ id: 'antigravity', name: 'Gemini (subscrição)', kind: 'antigravity-cli', enabled: false, allowMemory: true })

const antigravityModels = () => [
  model('antigravity', 'gemini-4-hydrogen', 'Gemini 4 Hydrogen', ['low', 'medium', 'high', 'xhigh']),
  model('antigravity', 'gemini-4-carbon', 'Gemini 4 Carbon', ['low', 'medium', 'high']),
  model('antigravity', 'gemini-4-neon', 'Gemini 4 Neon', ['low', 'medium', 'high', 'xhigh']),
]

function defaults(): Settings {
  const vault = join(homedir(), 'Documents', 'MainBrain')
  const openai = (id: string, name: string, baseUrl: string, allowMemory = true): Provider => ({
    id,
    name,
    kind: 'openai',
    baseUrl,
    enabled: false,
    allowMemory,
  })
  return {
    assistant: assistantDefaults(),
    commands: defaultCommands(),
    pxpipe: pxpipeDefaults(),
    providers: [
      { id: 'claude', name: 'Claude (subscrição)', kind: 'claude-cli', enabled: true, allowMemory: true },
      { id: 'codex', name: 'ChatGPT (subscrição)', kind: 'codex-cli', enabled: true, allowMemory: true },
      antigravityProvider(),
      openai('gemini', 'Gemini (chave AI Studio)', 'https://generativelanguage.googleapis.com/v1beta/openai'),
      openai('openrouter', 'OpenRouter (modelos grátis)', 'https://openrouter.ai/api/v1', false),
      openai('nvidia', 'NVIDIA Build', 'https://integrate.api.nvidia.com/v1', false),
      openai('ollama', 'Ollama (local)', 'http://127.0.0.1:11434/v1'),
    ],
    models: [
      model('claude', 'opus', 'Claude Opus'),
      model('claude', 'sonnet', 'Claude Sonnet'),
      model('claude', 'haiku', 'Claude Haiku', []),
      model('claude', 'fable', 'Claude Fable'),
      ...codexModels(),
      ...antigravityModels(),
      model('openrouter', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'Nemotron 3 Ultra (grátis)', ['low', 'medium', 'high']),
    ],
    vaultPath: existsSync(vault) ? vault : '',
    memoryFolder: 'Other Projects/OLIVIA/Memória do chat',
    autoMemory: true,
    userInstructions: 'Responde em português de Portugal, de forma clara e direta.',
  }
}

const readKeys = () => readSafe<Record<string, string>>(KEYS, {}, 'Chaves')

export function getSettings(): Settings {
  const settings = readSafe<Settings>(CONFIG, defaults(), 'Definições')
  settings.pxpipe ??= pxpipeDefaults()
  // Quem já usava a app antes de existir o Gemini por subscrição passa a vê-lo, desligado.
  if (!settings.providers.some((p) => p.kind === 'antigravity-cli')) {
    const at = settings.providers.findIndex((p) => p.kind === 'codex-cli') + 1
    settings.providers.splice(at, 0, antigravityProvider())
    settings.models.push(...antigravityModels().filter((m) => !settings.models.some((x) => x.id === m.id)))
  }
  settings.commands ??= defaultCommands()
  // Comandos de série novos chegam uma vez; os que a pessoa apagar não voltam.
  settings.commandsAdded ??= ['resumir', 'traduzir', 'corrigir', 'explicar', 'email']
  for (const c of defaultCommands()) {
    if (settings.commandsAdded.includes(c.name)) continue
    settings.commandsAdded.push(c.name)
    if (!settings.commands.some((x) => x.name === c.name)) settings.commands.push(c)
  }
  // O /horario antigo só criava lembretes; quem não lhe mexeu recebe o que guarda na agenda.
  for (const c of settings.commands) if (c.name === 'horario' && c.prompt.startsWith('Lê o horário escolar da imagem anexada e cria um lembrete que se repita')) c.prompt = defaultCommands().find((d) => d.name === 'horario')!.prompt
  settings.assistant = { ...assistantDefaults(), ...settings.assistant }
  const keys = readKeys()
  for (const p of settings.providers) p.hasKey = Boolean(keys[p.id])
  settings.hasAzureKey = Boolean(keys.azure)
  return settings
}

export function saveSettings(settings: Settings) {
  const { hasAzureKey: _, ...rest } = settings
  writeJson(CONFIG, { ...rest, providers: settings.providers.map(({ hasKey: _, ...p }) => p) })
}

/** Quem vem de uma versão sem cópias fica logo com elas. */
export function ensureCopies() {
  getSettings()
  for (const path of [CONFIG, KEYS]) if (existsSync(path) && !existsSync(path + '.bak')) copyFileSync(path, path + '.bak')
}

export function getKey(providerId: string): string {
  return readKeys()[providerId] ?? ''
}

export function setKey(providerId: string, key: string) {
  const keys = readKeys()
  if (key) keys[providerId] = key
  else delete keys[providerId]
  writeJson(KEYS, keys)
}
