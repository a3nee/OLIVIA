/** Instaladores que já não servem: da versão instalada ou anterior. */
export function staleInstallers(files: string[], current: string): string[] {
  const parts = (v: string) => v.split('.').map(Number)
  const [a, b, c] = parts(current)
  return files.filter((name) => {
    const version = /^OLIVIA-Setup-(\d+\.\d+\.\d+)\.exe$/.exec(name)?.[1]
    if (!version) return false
    const [x, y, z] = parts(version)
    return (x - a || y - b || z - c) <= 0
  })
}
