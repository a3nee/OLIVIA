/** O que só a app de PC sabe fazer. O Electron preenche isto ao arrancar. */
export const host: {
  /** Captura do ecrã como data URL. */
  captureScreen?: () => Promise<string>
  /** Captura só da janela da frente (a de outro programa), como data URL, e o título dela. */
  captureWindow?: () => Promise<{ image: string; title: string }>
  readClipboard?: () => Promise<{ text: string; image?: string }>
  writeClipboard?: (text: string) => void
  /** Mostra um cartão no canto do ecrã. */
  showCard?: (card: import('../shared/types.ts').Card) => void
  /** Contorno à volta do ecrã enquanto a OLIVIA olha para ele (true ao capturar, false ao acabar de responder). */
  screenLook?: (on: boolean) => void
  /** Mostra o resumo do dia no topo do ecrã. */
  showBriefing?: () => void
  /** Arrancar ou não com o Windows. */
  setStartup?: (on: boolean) => void
  /** Volta a registar os atalhos globais. */
  setShortcuts?: (shortcuts: Record<string, string> | undefined) => void
} = {}
