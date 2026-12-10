import { memo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { Questions } from './Questions.tsx'

function CodeBlock(props: React.ComponentProps<'pre'>) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(ref.current?.textContent ?? '')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const language = /language-([\w+#-]+)/.exec((props.children as any)?.props?.className ?? '')?.[1]
  return (
    <div className="code">
      <header>
        {language ?? 'código'}
        <button onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
      </header>
      <pre ref={ref}>{props.children}</pre>
    </div>
  )
}

/** O texto original de um bloco ```perguntas, ou null se for outro bloco. */
function questionsSource(node: any): string | null {
  const code = node?.children?.[0]
  return code?.properties?.className?.includes('language-perguntas') ? (code.children[0]?.value ?? '') : null
}

function Pre({ node, ...props }: React.ComponentProps<'pre'> & { node?: unknown }) {
  const source = questionsSource(node)
  return source === null ? <CodeBlock {...props} /> : <Questions source={source} />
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
          typeof src === 'string' && /^\/api\/images\/[\w-]+\.jpg$/.test(src) ? (
            <a href={src} download={src.split('/').pop()} title="Guardar imagem">
              <img src={src} alt={alt} />
            </a>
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
