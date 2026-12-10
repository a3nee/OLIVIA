declare module 'espeak-ng' {
  const ESpeakNg: (options: {
    arguments: string[]
    print?: (line: string) => void
    printErr?: (line: string) => void
  }) => Promise<{ FS: { readFile(path: string, options: { encoding: 'utf8' }): string } }>
  export default ESpeakNg
}
