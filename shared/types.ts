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

export type VoiceId = 'f07' | 'dii' | 'raquel' | 'fernanda'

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
  /** Nomes e termos que o reconhecimento de voz erra: uma linha cada, «certo» ou «ouvido = certo». */
  vocabulary?: string
  /** Mostra perguntas seguintes sugeridas depois de cada resposta. */
  suggestions?: boolean
  /** Comandos de série que já foram oferecidos, para não voltarem depois de apagados. */
  commandsAdded?: string[]
  /** Atalhos escolhidos pela pessoa (id → «Ctrl+Alt+O»). */
  shortcuts?: Record<string, string>
  /** Região do Azure Speech, para a voz Raquel. A chave fica à parte, como as outras. */
  azureRegion?: string
  hasAzureKey?: boolean
  /** Quem fala pela OLIVIA; sem escolha, a Raquel se houver chave e a F07 se não. */
  voice?: VoiceId
  /** 1 é o normal; de 0,7 a 1,4. */
  voiceSpeed?: number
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
  /** Mostrar o resumo do dia no topo do ecrã quando o Windows arranca. */
  briefing: boolean
  /** Localidade para o tempo (escolhida no ecrã Hoje). */
  place: string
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

/** Uma aula do horário: repete-se todas as semanas. */
export interface Lesson {
  id: string
  /** 0 = domingo */
  day: number
  /** HH:MM */
  start: string
  end: string
  subject: string
  place: string
}

/** Uma coisa com data marcada na agenda da OLIVIA. */
export interface AgendaItem {
  id: string
  kind: 'teste' | 'trabalho' | 'evento'
  title: string
  subject: string
  /** AAAA-MM-DD */
  date: string
  /** HH:MM; vazio se não se sabe a hora. */
  start: string
  end: string
  place: string
  /** O último aviso que já foi dado. */
  warned?: 'vespera' | 'dia'
}

/** Dias seguidos sem aulas, com o primeiro e o último incluídos. */
export interface Break {
  id: string
  from: string
  to: string
  name: string
}

export interface GoogleEvent {
  /** null quando dura o dia inteiro. */
  start: number | null
  /** AAAA-MM-DD */
  date: string
  title: string
  place: string
}

export interface Agenda {
  lessons: Lesson[]
  items: AgendaItem[]
  breaks: Break[]
  /** Os eventos do Google Calendar do período pedido; null se não estiver ligado. */
  google: GoogleEvent[] | null
}

export interface DayEvent {
  time: string
  title: string
  place: string
  past: boolean
  kind?: 'aula' | AgendaItem['kind']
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
  /** Só avisa se isto se verificar (ex.: «vai chover»). */
  condition?: string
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
  /** É um lembrete: pode ser adiado. */
  reminder?: boolean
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

/** Dia da previsão do tempo. */
export interface ForecastDay {
  /** «Hoje», «Amanhã» ou o dia da semana. */
  label: string
  code: number
  min: number
  max: number
  rain: number
}

/** Cartões que aparecem no canto do ecrã, por cima dos outros programas. */
export type Card =
  | { kind: 'weather'; place: string; now: number; feels: number; code: number; min: number; max: number; rain: number; days: ForecastDay[] }
  | { kind: 'agenda'; title: string; events: DayEvent[] }
  | { kind: 'timer'; label: string; endsAt: number; seconds: number }
  | { kind: 'timers-cancel' }
  | { kind: 'note'; title: string; text: string }
  /** Confirmação rápida de uma ação; só aparece se a OLIVIA não estiver à frente. */
  | { kind: 'done'; title: string; text: string }
  /** Lembrete, rotina, vigia ou tarefa pronta. «snooze» é o texto do lembrete a adiar. */
  | { kind: 'alert'; title: string; text: string; snooze?: string; conversationId?: string }
  /** A OLIVIA precisa de autorização para fazer uma coisa. */
  | { kind: 'permission'; id: string; title: string; detail: string }
  | { kind: 'image'; title: string; urls: string[] }
  /** O resumo do dia (tempo, agenda, o que há para fazer, e-mails). */
  | { kind: 'briefing' }
  /** Começa (ou para) uma atividade na ilha. */
  | { kind: 'activity'; activity: 'foco' | 'cronometro' | 'respirar' | 'parar'; minutes: number }
  /** Abre o centro da ilha. */
  | { kind: 'center' }
  /** Tira um cartão que já não faz falta (ex.: a autorização foi dada na janela principal). */
  | { kind: 'dismiss'; id: string }

export interface ForecastHour {
  time: string
  temp: number
  rain: number
  code: number
}

/** O resumo do dia: cada parte é null quando não está ligada ou falhou. */
export interface Briefing {
  googleConnected?: boolean
  weather: { place: string; now: number; feels: number; code: number; min: number; max: number; rain: number; days?: ForecastDay[]; hours?: ForecastHour[] } | null
  events: DayEvent[] | null
  /** Testes e trabalhos dos próximos dias, sem contar com hoje. */
  exams?: { title: string; days: number; time: string }[]
  unread: number | null
  /** Os mais recentes por ler: quem enviou e o assunto. */
  mail?: { from: string; subject: string }[] | null
  /** «id» e «at» servem para os dar por feitos (e voltar atrás); os que se repetem dizem-no em «repeat». */
  reminders: { time: string; text: string; id?: string; at?: number; repeat?: Repeat }[]
  routines: { time: string; text: string }[]
  /** O que há amanhã; só vem ao fim do dia. */
  tomorrow?: { time: string; text: string }[]
}

export interface UsageWindow {
  label: string
  /** O limite semanal de todos os modelos: é o que a rodinha mostra. */
  weekly: boolean
  percent: number
  resetsAt: number | null
}

export interface Health {
  id: string
  name: string
  state: 'ok' | 'warn' | 'down'
  note: string
}

/** Uma ação que a OLIVIA fez (ou tentou fazer) a pedido de alguém. */
export interface LogEntry {
  at: number
  source: string
  name: string
  ok: boolean
  read: boolean
  detail: string
}

/** Mensagens enviadas numa semana (segunda-feira = início). */
export interface WeekUsage {
  start: number
  prompts: number
  actions: number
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
  /** Conversa privada: não usa nem grava memória e apaga-se ao sair dela. */
  private?: boolean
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
  /** O que o modelo pensou, quando o fornecedor o mostra. */
  thinking?: string
  /** Quanto demorou até começar a escrever. */
  thoughtMs?: number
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
  | { type: 'thinking'; text: string }
  /** Uma imagem está a ser feita, com este formato; null quando acabou. */
  | { type: 'generating'; shape: string | null; count?: number }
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
