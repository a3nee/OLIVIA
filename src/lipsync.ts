import { follow, mouthFor, pretendLevel, REST, type Mouth } from './mouth.ts'
import { mouthNow, nowSaying, speakingLevel, unmeasured } from './speech.ts'

/** A forma da boca a cada instante, para qualquer cara: chama-se uma vez por imagem desenhada. */
export function createLips() {
  let mouth: Mouth = REST
  let last = 0
  return (seconds: number) => {
    const level = !nowSaying() ? 0 : unmeasured() ? pretendLevel(seconds) : speakingLevel()
    // Com os sons da voz a boca já vem sem saltos: suavizá-la outra vez só a atrasava.
    mouth = mouthNow() ?? follow(mouth, mouthFor(level, seconds), Math.min(0.1, Math.max(0, seconds - last)))
    last = seconds
    return mouth
  }
}
