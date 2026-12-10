/** Reconhece o chamamento "Olivia" no início de uma frase transcrita. */
const WAKE = /^\W*(?:(?:ola|ok|okay|hey|ei|oi|bom dia|boa tarde|boa noite)\W+)?(?:o ?livia|holivia|alivia)\b\W*/i

/** O que vem depois do nome ('' se só chamou); null se não era para a OLIVIA. */
export function matchWake(text: string): string | null {
  const original = text.normalize('NFC')
  // Sem acentos cada letra continua no mesmo sítio, e o corte serve para o original.
  const found = WAKE.exec(original.normalize('NFD').replace(/\p{M}/gu, ''))
  return found ? original.slice(found[0].length).trim() : null
}

/** Frases que só servem para a mandar calar. */
export const isDismissal = (text: string) =>
  /^\W*(para|pára|esquece|nada|cancela|deixa estar|obrigad[oa])\W*$/i.test(text)
