/** O microfone escolhido nas Definições, com os filtros de ruído e eco. */
const KEY = 'microphone'
export const chosenMicrophone = () => localStorage.getItem(KEY) ?? ''
export const chooseMicrophone = (id: string) => (id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY))

export async function openMicrophone() {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
  const id = chosenMicrophone()
  if (id) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: id } } })
    } catch (e) {
      // Uns auscultadores desligados não podem deixar a pessoa sem voz.
      if (!['OverconstrainedError', 'NotFoundError'].includes((e as Error).name)) throw e
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio })
}

export const microphones = async () =>
  (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId))
