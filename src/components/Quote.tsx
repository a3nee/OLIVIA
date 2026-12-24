import { useEffect, useState, type RefObject } from 'react'
import { quote } from '../../shared/chatText.ts'
import { Icon } from './Icon.tsx'

/** Ao escolher um trecho de uma resposta, aparece um botão para perguntar sobre ele. */
export function Quote({ root }: { root: RefObject<HTMLDivElement | null> }) {
  const [at, setAt] = useState<{ x: number; y: number; text: string } | null>(null)

  useEffect(() => {
    const read = () => {
      const selection = getSelection()
      if (!selection?.rangeCount || selection.isCollapsed) return setAt(null)
      const range = selection.getRangeAt(0).cloneRange()
      const start = range.startContainer
      const answer = (start instanceof Element ? start : start.parentElement)?.closest('.answer')
      if (!answer || !root.current?.contains(answer)) return setAt(null)
      // Três cliques escolhem o parágrafo e mais o começo do que vem a seguir.
      if (!answer.contains(range.endContainer)) {
        range.setEnd(answer, answer.childNodes.length)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      // O texto da seleção mantém as mudanças de linha; o do Range não.
      const text = selection.toString().trim()
      if (text.length < 2) return setAt(null)
      const box = range.getBoundingClientRect()
      setAt({ x: Math.min(Math.max(box.left + box.width / 2, 90), innerWidth - 90), y: Math.max(box.top, 100), text })
    }
    const clear = () => setAt(null)
    // Só depois de largar o rato ou a tecla: a meio da escolha andaria aos saltos.
    const later = () => setTimeout(read)
    const list = root.current
    document.addEventListener('pointerup', later)
    document.addEventListener('keyup', later)
    list?.addEventListener('scroll', clear)
    return () => {
      document.removeEventListener('pointerup', later)
      document.removeEventListener('keyup', later)
      list?.removeEventListener('scroll', clear)
    }
  }, [root])

  if (!at) return null
  return (
    <button
      className="quote-this"
      style={{ left: at.x, top: at.y }}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        window.dispatchEvent(new CustomEvent('olivia:quote', { detail: `${quote(at.text)}\n\n` }))
        getSelection()?.removeAllRanges()
        setAt(null)
      }}
    >
      <Icon name="chat" /> Perguntar sobre isto
    </button>
  )
}
