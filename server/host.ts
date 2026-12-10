/** O que só a app de PC sabe fazer. O Electron preenche isto ao arrancar. */
export const host: {
  /** Captura do ecrã como data URL. */
  captureScreen?: () => Promise<string>
} = {}
