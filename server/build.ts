/** Projetos feitos pela OLIVIA: uma pasta nova onde o Claude Code ou o Codex trabalham. */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Project } from '../shared/types.ts'
import { getSettings } from './config.ts'
import { projects } from './db.ts'
import { createProjectFolder, projectFolder } from './memory.ts'

const root = () => process.env.OLIVIA_PROJECTS ?? join(homedir(), 'Documents', 'OLIVIA Projetos')

/** Um nome de pasta seguro no Windows, a partir do nome que o modelo deu. */
export function folderName(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
  return !clean ? 'projeto' : /^(con|prn|aux|nul|com\d|lpt\d)$/.test(clean) ? `projeto-${clean}` : clean
}

/** Onde o projeto vai ficar. Nunca uma pasta que já tenha coisas dentro. */
export function freeFolder(name: string, base = root()): string {
  for (let n = 1; ; n++) {
    const path = join(base, folderName(name) + (n > 1 ? `-${n}` : ''))
    if (!existsSync(path)) return path
  }
}

export async function createProject(name: string, path: string): Promise<Project> {
  mkdirSync(path, { recursive: true })
  if (readdirSync(path).length) throw new Error(`A pasta ${path} já tem ficheiros.`)
  const settings = getSettings()
  const project: Project = { id: randomUUID(), name: name.trim().slice(0, 80) || 'Novo projeto', instructions: '', vaultFolder: '', workdir: path, createdAt: Date.now() }
  project.vaultFolder = projectFolder(settings, project)
  // A nota no Obsidian é um extra: se a vault falhar, o projeto faz-se na mesma.
  await createProjectFolder(settings, project).catch(() => {})
  projects.save(project)
  return project
}

export const BUILD_NOTE = `A pasta do projeto está criada e vazia, e é a tua pasta atual. Faz agora o projeto inteiro que a pessoa pediu:
- Cria os ficheiros a sério, com as tuas ferramentas. Não mostres o código na resposta nem peças à pessoa para o copiar.
- Trabalha só dentro desta pasta. Acaba com um projeto que funcione: corre ou verifica o que puderes e corrige o que falhar.
- Inclui um README.md curto com a forma de o abrir ou correr.
- Se houver escolhas por fazer, decide tu pelo mais sensato em vez de parares para perguntar.
- No fim, em poucas linhas: o que fizeste, como se abre e o que não conseguiste testar.`
