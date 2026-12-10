import { memo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

function CodeBlock(props: React.ComponentProps<'pre'>) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(ref.current?.textContent ?? '')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="code">
      <button onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
      <pre ref={ref}>{props.children}</pre>
    </div>
  )
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{
        pre: ({ node: _, ...props }) => <CodeBlock {...props} />,
        a: ({ node: _, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
        // Uma imagem carregada automaticamente poderia enviar dados para fora.
        img: ({ src, alt }) => (
          <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer noopener">
            🖼 {alt || String(src)}
          </a>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  )
})
