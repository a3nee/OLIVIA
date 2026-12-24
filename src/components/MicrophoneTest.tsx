import { useEffect, useRef, useState } from 'react'
import type { Settings } from '../../shared/types.ts'
import { useDictation } from '../dictation.ts'
import { chooseMicrophone, chosenMicrophone, microphones } from '../microphone.ts'
import { corrections } from '../vocabulary.ts'
import { Wave } from './Dictating.tsx'
import { Dropdown } from './Dropdown.tsx'

interface Props {
  settings: Settings
  save: (next: Settings) => Promise<void>
}

/** Escolher o microfone, ver o que a OLIVIA percebe e ensinar-lhe o que percebeu mal. */
export function MicrophoneTest({ settings, save }: Props) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [chosen, setChosen] = useState(chosenMicrophone)
  const [right, setRight] = useState('')
  const [heard, setHeard] = useState('')
  const [note, setNote] = useState('')
  const latest = useRef('')
  const voice = useDictation((text) => setHeard((latest.current = text)), setNote)

  useEffect(() => {
    const list = () => void microphones().then(setDevices, () => {})
    list()
    navigator.mediaDevices?.addEventListener('devicechange', list)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', list)
  }, [])
  useEffect(() => {
    // Os nomes dos microfones só se sabem depois de a pessoa autorizar.
    if (voice.state === 'recording') void microphones().then(setDevices, () => {})
    if (voice.state === 'idle') setRight(latest.current)
  }, [voice.state])

  const start = () => {
    setNote('')
    setHeard((latest.current = ''))
    setRight('')
    void voice.start()
  }
  const learn = async () => {
    const learned = corrections(heard, right)
    if (!learned.length) return setNote('Não encontrei palavras trocadas para aprender. Junta-as à mão no Vocabulário.')
    const known = (settings.vocabulary ?? '').split(/\r?\n/).filter(Boolean)
    await save({ ...settings, vocabulary: [...new Set([...known, ...learned])].join('\n') })
    setHeard(right)
    setNote(`Aprendi: ${learned.join('; ')}. Está no Vocabulário, em baixo.`)
  }

  return (
    <section className="card mic-test">
      {devices.length > 0 && (
        <div className="setting">
          <span>Microfone</span>
          <Dropdown
            title="Microfone"
            value={devices.some((d) => d.deviceId === chosen) ? chosen : ''}
            options={[{ value: '', label: 'O do Windows' }, ...devices.map((d, i) => ({ value: d.deviceId, label: d.label || `Microfone ${i + 1}` }))]}
            onChange={(id) => {
              chooseMicrophone(id)
              setChosen(id)
            }}
          />
        </div>
      )}
      <div className="setting">
        <span>
          Experimentar
          <small>Diz uma frase como falas normalmente e vê o que ela percebe.</small>
        </span>
        {voice.state === 'recording' ? (
          <button className="primary" onClick={() => voice.stop()}>Parar</button>
        ) : (
          <button onClick={start} disabled={voice.state !== 'idle'}>Falar</button>
        )}
      </div>
      {voice.state === 'recording' && <div className="voice"><Wave level={voice.level} /></div>}
      {voice.percent !== null && <small className="hint" role="status">A descarregar o reconhecimento de voz (só da primeira vez, cerca de 900 MB)… {voice.percent}%</small>}
      {voice.state !== 'idle' && heard && <p className="heard">{heard}</p>}
      {voice.state === 'idle' && heard && (
        <label>
          Percebi isto. Se alguma palavra estiver mal, emenda-a aqui.
          <textarea rows={3} value={right} onChange={(e) => setRight(e.target.value)} />
          <button className="primary" disabled={right.trim() === heard.trim()} onClick={() => void learn()}>Aprender a correção</button>
        </label>
      )}
      {note && <small className="hint" role="status">{note}</small>}
    </section>
  )
}
