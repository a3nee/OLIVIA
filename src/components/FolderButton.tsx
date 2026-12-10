import type { UpdateStatus } from '../../shared/types.ts'

declare global {
  interface Window {
    /** Só existe na app de PC (electron/preload.cjs). */
    olivia?: {
      show: () => Promise<void>
      pickFolder: () => Promise<string | null>
      voiceState: (state: string) => void
      theme: (light: boolean) => void
      onListen: (listener: () => void) => () => void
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
