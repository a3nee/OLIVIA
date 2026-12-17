export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type Effort = (typeof EFFORTS)[number]

export const EFFORT_LABELS: Record<Effort, string> = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
  xhigh: 'Extra Alto',
  max: 'Máximo',
}

/** chat = sem acesso ao PC; read = lê a pasta do projeto; edit = lê e altera. */
/** Acesso ao computador: nenhum, pedir antes de agir, agir sozinho, ou tudo sem perguntar. */
export type Mode = 'chat' | 'ask' | 'auto' | 'full'
export const MODES: readonly Mode[] = ['chat', 'ask', 'auto', 'full']

/** modelId especial: a app escolhe o modelo e o esforço para cada mensagem. */
export const AUTO = 'auto'

export type ProviderKind = 'claude-cli' | 'codex-cli' | 'antigravity-cli' | 'openai'

/** Se os modelos deste fornecedor podem ler e alterar ficheiros no computador. */
export const worksOnFiles = (kind: ProviderKind) => kind === 'claude-cli' || kind === 'codex-cli'

export interface Provider {
  id: string
  name: string
  kind: ProviderKind
  enabled: boolean
  baseUrl?: string
  /** Se este fornecedor pode receber as notas da memória. */
  allowMemory: boolean
  /** Só informativo para a interface; a chave nunca sai do servidor. */
  hasKey?: boolean
}

export interface Model {
  /** "<providerId>:<modelo>" */
  id: string
  providerId: string
  model: string
  label: string
  efforts: Effort[]
  enabled: boolean
}

export interface PxpipeSettings {
  enabled: boolean
  /** Pasta onde o PxPipe está instalado. */
  path: string
  port: number
}

export interface PxpipeStatus {
  installed: boolean
  running: boolean
  requests: number
  savedTokens: number
  savedPercent: number
}

/** Pedido guardado, chamado com "/nome" na caixa de texto. */
export interface Command {
  name: string
  prompt: string
}

export interface MemoryNote {
  name: string
  content: string
}

export interface Settings {
  commands: Command[]
  pxpipe: PxpipeSettings
  providers: Provider[]
  models: Model[]
  vaultPath: string
  memoryFolder: string
  autoMemory: boolean
  userInstructions: string
  /** Região do Azure Speech, para a voz Raquel. A chave fica à parte, como as outras. */
  azureRegion?: string
  hasAzureKey?: boolean
  assistant: AssistantSettings
}

export interface AssistantSettings {
  /** Abrir aplicações, mexer no som e bloquear o computador. */
  pcControl: boolean
  /** Pasta onde procurar documentos. */
  documentsFolder: string
  googleClientId: string
  /** Falar com a OLIVIA pelo telemóvel, na rede de casa. */
  phone: boolean
  /** Abrir escondida junto ao relógio quando o Windows arranca. */
  startup: boolean
  /** Endereços, domínios ou nomes cujos e-mails valem um aviso. */
  importantSenders: string
  /** Capacidades desligadas na página Plugins. */
  disabledPlugins: string[]
  /** Skills criadas pela pessoa. */
  skills: Skill[]
}

export interface Skill {
  id: string
  name: string
  /** Quando usar. */
  about: string
  instructions: string
}

export interface Artifact {
  id: string
  kind: 'pagina' | 'codigo' | 'imagem'
  language: string
  /** O código, ou o endereço da imagem. */
  content: string
  title: string
  conversationId: string
  conversationTitle: string
  createdAt: number
}

export type Repeat = '' | 'dia' | 'semana' | 'util'

export interface Reminder {
  id: string
  text: string
  at: number
  repeat: Repeat
}

export interface Routine {
  id: string
  name: string
  prompt: string
  /** HH:MM */
  time: string
  /** 0 = domingo */
  days: number[]
  enabled: boolean
  /** Último dia em que correu. */
  last: string
}

/** Algo que a OLIVIA vai verificar à web de tempos a tempos. */
export interface Watch {
  id: string
  what: string
  /** De quantas em quantas horas. */
  hours: number
  enabled: boolean
  last: number
}

/** Aviso à pessoa: um lembrete ou o resultado de uma rotina. */
export interface Notice {
  title: string
  text: string
  /** A conversa que o aviso abre, quando há uma. */
  conversationId?: string
}

interface TodayPart<T> {
  data: T | null
  error: string
}

export interface Today {
  googleConnected: boolean
  events: TodayPart<string>
  mail: TodayPart<string>
  weather: TodayPart<string>
  reminders: Reminder[]
  routines: Routine[]
}

export interface UsageWindow {
  label: string
  /** O limite semanal de todos os modelos: é o que a rodinha mostra. */
  weekly: boolean
  percent: number
  resetsAt: number | null
}

export interface ProviderUsage {
  id: string
  name: string
  windows: UsageWindow[]
  error: string
}

export interface AssistantState {
  reminders: Reminder[]
  routines: Routine[]
  watches: Watch[]
  googleConnected: boolean
  hasGoogleSecret: boolean
  /** Endereços para abrir no telemóvel, quando ligado. */
  phoneLinks: string[]
  builtinSkills: Skill[]
  /** Serviços com código de acesso guardado. */
  tokens: { github: boolean; notion: boolean; cloudflare: boolean }
}

export interface Project {
  id: string
  name: string
  instructions: string
  /** Pasta da vault (relativa) cujas notas servem de contexto. */
  vaultFolder: string
  /** Pasta no PC para os modos "ler" e "editar". */
  workdir: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  projectId: string | null
  modelId: string
  effort: Effort
  mode: Mode
  useMemory: boolean
  web: boolean
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface Attachment {
  name: string
  text: string
  /** Imagem como data URL; nesse caso text fica vazio. */
  image?: string
}

export interface Message {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  attachments: Attachment[]
  activity: string[]
  saved: string[]
  modelLabel: string
  effort: Effort | null
  error: string
  createdAt: number
}

export type StreamEvent =
  | { type: 'user'; message: Message }
  | { type: 'delta'; text: string }
  | { type: 'route'; label: string }
  | { type: 'project'; project: Project }
  | { type: 'activity'; text: string }
  /** Uma imagem está a ser feita, com este formato; null quando acabou. */
  | { type: 'generating'; shape: string | null }
  | { type: 'permission'; id: string; tool: string; detail: string }
  | { type: 'done'; message: Message; conversation: Conversation }
  | { type: 'error'; message: string }

export interface AppState {
  settings: Settings
  projects: Project[]
  conversations: Conversation[]
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'error'
  /** Versão instalada. */
  current: string
  /** Versão nova, quando existe. */
  version?: string
  percent?: number
  message?: string
}
