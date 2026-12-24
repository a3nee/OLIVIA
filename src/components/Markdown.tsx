import { memo, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { Zoomable } from './Lightbox.tsx'
import { Flashcards } from './Flashcards.tsx'
import { Quiz } from './Quiz.tsx'
import { Questions } from './Questions.tsx'

function CodeBlock(props: React.ComponentProps<'pre'>) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  const [lines, setLines] = useState(0)
  const [all, setAll] = useState(false)
  const [wrap, setWrap] = useState(false)
  useEffect(() => setLines((ref.current?.textContent ?? '').trimEnd().split('\n').length))
  // Muito código empurra a resposta para longe: mostra-se o começo.
  const long = lines > 24
  const copy = async () => {
    await navigator.clipboard.writeText(ref.current?.textContent ?? '')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const language = /language-([\w+#-]+)/.exec((props.children as any)?.props?.className ?? '')?.[1]
  return (
    <div className={['code', long && !all && 'short', wrap && 'wrap'].filter(Boolean).join(' ')}>
      <header>
        <span>{language ?? 'código'}</span>
        <button aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
          {wrap ? 'Não quebrar linhas' : 'Quebrar linhas'}
        </button>
        <button onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
      </header>
      <pre ref={ref}>{props.children}</pre>
      {long && (
        <button className="code-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Mostrar menos' : `Mostrar as ${lines} linhas`}
        </button>
      )}
    </div>
  )
}

/** Blocos que a app mostra à sua maneira, em vez de código. */
const BLOCKS = { perguntas: Questions, teste: Quiz, cartoes: Flashcards }

function Pre({ node, ...props }: React.ComponentProps<'pre'> & { node?: unknown }) {
  const code = (node as any)?.children?.[0]
  for (const [name, Block] of Object.entries(BLOCKS)) {
    if (code?.properties?.className?.includes(`language-${name}`)) return <Block source={code.children[0]?.value ?? ''} />
  }
  return <CodeBlock {...props} />
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="answer">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{
        pre: Pre,
        table: ({ node: _, ...props }) => (
          <div className="table">
            <table {...props} />
          </div>
        ),
        a: ({ node: _, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
        // Uma imagem carregada automaticamente poderia enviar dados para fora.
        img: ({ src, alt }) =>
          // As geradas pela própria app podem aparecer.
          typeof src === 'string' && /^\/api\/images\/[\w-]+\.(jpg|png)$/.test(src) ? (
            <Zoomable src={src} alt={alt ?? ''} />
          ) : (
          <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer noopener">
            🖼 {alt || String(src)}
          </a>
          ),
      }}
    >
      {text}
    </ReactMarkdown>
    </div>
  )
})
