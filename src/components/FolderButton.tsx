import type { UpdateStatus } from '../../shared/types.ts'

declare global {
  interface Window {
    /** Só existe na app de PC (electron/preload.cjs). */
    olivia?: {
      show: () => Promise<void>
      pickFolder: () => Promise<string | null>
      voiceState: (state: string, heard?: string) => void
      voiceLevel?: (level: number) => void
      voiceCaption?: (text: string) => void
      openIsland?: () => void
      onOpenToday?: (listener: () => void) => () => void
      overlay?: {
        visible?: (visible: boolean, resting: boolean) => void
        /** Onde a ilha está na janela: é o Electron que vê se o rato está em cima dela. */
        area?: (area: import('../../shared/islandArea.ts').Area) => void
        onOver?: (listener: (over: boolean) => void) => () => void
        open?: (conversationId?: string) => void
        openToday?: () => void
        /** O teclado só vem para a ilha enquanto se escreve nela. */
        focus?: (on: boolean) => void
        listen?: () => void
        ask?: () => void
        setup?: (setup: { position: string; edge: boolean }) => void
        onPeek?: (listener: () => void) => () => void
        onVoice?: (listener: (payload: { state: string; heard: string }) => void) => () => void
        onLevel?: (listener: (level: number) => void) => () => void
        onCaption?: (listener: (text: string) => void) => () => void
        onCard?: (listener: (card: import('../../shared/types.ts').Card) => void) => () => void
        onGlow?: (listener: (on: boolean) => void) => () => void
      }
      theme: (light: boolean) => void
      onListen: (listener: () => void) => () => void
      onOpenConversation?: (listener: (id: string) => void) => () => void
      quick: {
        hide: () => void
        open: (conversationId: string) => void
        replace: (text: string) => Promise<boolean>
        onShow: (listener: (payload: { text?: string; error?: string }) => void) => () => void
      }
      update: {
        status: () => Promise<UpdateStatus>
        check: () => Promise<void>
        install: () => Promise<void>
        onStatus: (listener: (status: UpdateStatus) => void) => () => void
      }
    }
  }
}

export function FolderButton({ onPick }: { onPick: (path: string) => void }) {
  if (!window.olivia) return null
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.preventDefault()
        const path = await window.olivia!.pickFolder()
        if (path) onPick(path)
      }}
    >
      Escolher pasta…
    </button>
  )
}
