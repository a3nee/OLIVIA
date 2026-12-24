import { useState } from 'react'
import type { Project } from '../../shared/types.ts'
import { FolderButton } from './FolderButton.tsx'

interface Props {
  /** Pasta da vault onde os projetos são criados. */
  base: string
  project: Project | undefined
  onSave: (values: Partial<Project>) => void
  onDelete: () => void
}

export function ProjectEditor({ base, project, onSave, onDelete }: Props) {
  const [values, setValues] = useState({
    name: project?.name ?? '',
    instructions: project?.instructions ?? '',
    workdir: project?.workdir ?? '',
  })
  const [confirming, setConfirming] = useState(false)
  const bind = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues({ ...values, [key]: e.target.value }),
  })

  return (
    <>
    <header className="bar">
      <strong>{project ? project.name : 'Novo projeto'}</strong>
    </header>
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(values)
      }}
    >
      <h2>{project ? project.name : 'Novo projeto'}</h2>
      <p className="hint">Conversas com as mesmas instruções, notas e pasta.</p>
      <label>
        Nome
        <input {...bind('name')} required />
      </label>
      <label>
        Instruções
        <textarea {...bind('instructions')} rows={6} placeholder="Como é que os modelos devem trabalhar neste projeto?" />
      </label>
      <p className="hint">
        Notas no Obsidian: {project?.vaultFolder || `${base}/${values.name.trim() || '<nome do projeto>'}`}
      </p>
      <div className="field">
        Pasta de trabalho no PC (opcional)
        <div className="row">
          <span className={values.workdir ? 'path' : 'path hint'}>{values.workdir || 'Nenhuma pasta escolhida'}</span>
          <FolderButton onPick={(workdir) => setValues((v) => ({ ...v, workdir }))} />
          {values.workdir && (
            <button type="button" className="ghost" onClick={() => setValues((v) => ({ ...v, workdir: '' }))}>
              Remover
            </button>
          )}
        </div>
        <small>Permite ao Claude e ao ChatGPT ler ou editar ficheiros, como no Claude Code.</small>
      </div>
      <div className="row">
        <button className="primary">Guardar</button>
        {project &&
          (confirming ? (
            <button type="button" className="danger" onClick={onDelete}>
              Confirmar: apagar projeto (as conversas ficam)
            </button>
          ) : (
            <button type="button" onClick={() => setConfirming(true)}>
              Apagar projeto
            </button>
          ))}
      </div>
    </form>
    </>
  )
}
