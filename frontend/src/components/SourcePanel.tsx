import { useEffect } from 'react'
import type { RAGSource } from '../services/rag'

interface SourcePanelProps {
  sources: RAGSource[]
  activeIndex: number
  onSelect: (index: number) => void
  onClose: () => void
}

export function SourcePanel({
  sources,
  activeIndex,
  onSelect,
  onClose,
}: SourcePanelProps) {
  const source = sources[activeIndex]

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => { window.removeEventListener('keydown', handleKey); }
  }, [onClose])

  if (!source) {
    return null
  }

  const relevance = Math.round(Math.max(0, Math.min(1, source.score)) * 100)

  return (
    <aside className="src-panel" aria-label="Source details">
      <header className="src-panel-header">
        <div>
          <span className="eyebrow">
            Source {activeIndex + 1} of {sources.length}
          </span>
          <h3>{source.filename ?? `Source ${activeIndex + 1}`}</h3>
        </div>

        <button
          type="button"
          className="src-close"
          onClick={onClose}
          aria-label="Close source panel"
        >
          ✕
        </button>
      </header>

      <div className="src-meta">
        {source.page_number != null && (
          <span className="src-pill">Page {source.page_number}</span>
        )}
        <span className="src-pill">Relevance {relevance}%</span>
      </div>

      <div className="src-body">{source.content}</div>

      <footer className="src-footer">
        <button
          type="button"
          className="secondary-button"
          onClick={() => { onSelect(activeIndex - 1); }}
          disabled={activeIndex === 0}
        >
          ← Previous
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => { onSelect(activeIndex + 1); }}
          disabled={activeIndex >= sources.length - 1}
        >
          Next →
        </button>
      </footer>
    </aside>
  )
}
