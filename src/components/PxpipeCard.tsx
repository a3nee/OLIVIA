import { useEffect, useState } from 'react'
import type { PxpipeSettings, PxpipeStatus } from '../../shared/types.ts'
import { api } from '../api.ts'
import { FolderButton } from './FolderButton.tsx'

export function PxpipeCard({ value, onChange }: { value: PxpipeSettings; onChange: (next: PxpipeSettings) => void }) {
  const [status, setStatus] = useState<PxpipeStatus | null>(null)

  useEffect(() => {
    api<PxpipeStatus>('pxpipe').then(setStatus, () => setStatus(null))
  }, [value])

  return (
    <section className="card">
      <label className="check title">
        <input type="checkbox" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} />
        Poupar tokens com o PxPipe
      </label>
      <p className="hint">
        Envia contexto como imagens. No Claude Opus e Fable poupa em conversas longas e com muita memória; no ChatGPT
        poupa um pouco em cada pedido. Pode errar valores exatos antigos, como códigos ou identificadores. Só atua em "Só
        chat".
      </p>
      <label>
        Pasta do PxPipe
        <input key={value.path} defaultValue={value.path} onBlur={(e) => onChange({ ...value, path: e.target.value.trim() })} />
        <FolderButton onPick={(path) => onChange({ ...value, path })} />
      </label>
      {status && (
        <p className="hint">
          {!status.installed
            ? 'PxPipe não encontrado nesta pasta.'
            : !status.running
              ? 'Arranca sozinho na próxima mensagem.'
              : `Ativo · ${status.requests} pedidos · ${status.savedTokens.toLocaleString('pt-PT')} tokens poupados no Claude (${Math.round(status.savedPercent)}%)`}
        </p>
      )}
    </section>
  )
}
