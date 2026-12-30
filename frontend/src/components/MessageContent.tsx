import type { ReactNode } from 'react'
import type { RAGSource } from '../services/rag'
import { parseBlocks } from '../utils/parseBlocks'

const CITATION_SOURCE = String.raw`\[Sources?\s+\d+(?:\s*(?:,|and|&)\s*(?:Sources?\s+)?\d+)*\]`

const INLINE_PATTERN = new RegExp(
  String.raw`(\*\*[^*\n]+\*\*|\`[^\`\n]+\`|${CITATION_SOURCE})`,
  'g',
)

const CITATION_FULL = new RegExp(`^${CITATION_SOURCE}$`)

function renderInline(
  text: string,
  sources: RAGSource[],
  onCite: (index: number) => void,
  keyPrefix: string,
): ReactNode[] {
  return text.split(INLINE_PATTERN).map((part, index) => {
    const key = `${keyPrefix}-${index}`

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={key}>{part.slice(1, -1)}</code>
    }

    if (CITATION_FULL.test(part)) {
      const numbers = (part.match(/\d+/g) ?? []).map((value) =>
        Number.parseInt(value, 10),
      )

      const allExist = numbers.every(
        (value) => value >= 1 && value <= sources.length,
      )

      if (!allExist) {
        return <span key={key}>{part}</span>
      }

      return (
        <span className="cite-group" key={key}>
          {numbers.map((value) => (
            <button
              type="button"
              className="cite-chip"
              key={value}
              onClick={() => onCite(value - 1)}
              title={sources[value - 1].filename ?? `Source ${value}`}
              aria-label={`Open source ${value}`}
            >
              {value}
            </button>
          ))}
        </span>
      )
    }

    return <span key={key}>{part}</span>
  })
}

interface MessageContentProps {
  text: string
  sources: RAGSource[]
  onCite: (index: number) => void
  showCaret?: boolean
}

export function MessageContent({
  text,
  sources,
  onCite,
  showCaret = false,
}: MessageContentProps) {
  const blocks = parseBlocks(text)

  return (
    <div className="chat-text">
      {blocks.map((block, blockIndex) => {
        const key = `b${blockIndex}`

        if (block.type === 'h') {
          return (
            <p className="chat-heading" key={key}>
              {renderInline(block.text, sources, onCite, key)}
            </p>
          )
        }

        if (block.type === 'ul' || block.type === 'ol') {
          const ListTag = block.type
          return (
            <ListTag key={key}>
              {block.items.map((item, itemIndex) => (
                <li key={`${key}-${itemIndex}`}>
                  {renderInline(item, sources, onCite, `${key}-${itemIndex}`)}
                </li>
              ))}
            </ListTag>
          )
        }

        return (
          <p key={key}>{renderInline(block.text, sources, onCite, key)}</p>
        )
      })}

      {showCaret && <span className="chat-caret" aria-hidden="true" />}
    </div>
  )
}
