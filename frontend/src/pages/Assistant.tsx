import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import './Assistant.css'
import { ChatHistory } from '../components/ChatHistory'
import { MessageContent } from '../components/MessageContent'
import { Sidebar } from '../components/Sidebar'
import { SourcePanel } from '../components/SourcePanel'
import { useChats } from '../hooks/useChat'
import type { ChatMessage } from '../hooks/useChat'
import { useSettings } from '../hooks/useSettings'
import type { DocumentItem } from '../services/documents'
import type { Screen, User } from '../types'

const MAX_QUERY_LENGTH = 5000

const SUGGESTIONS = [
  'Summarize the main points of my documents.',
  'What are the key findings or results?',
  'List the important names, dates and numbers.',
]

const PHASE_LABEL: Record<string, string> = {
  searching: 'Searching your documents…',
  generating: 'Reading the most relevant passages…',
}

interface AssistantPageProps {
  user: User
  documents: DocumentItem[]
  onNavigate: (screen: Screen) => void
  onLogout: () => void
}

function formatDuration(durationMs: number): string {
  return `${(durationMs / 1000).toFixed(1)} s`
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text
}

interface AssistantMessageProps {
  message: ChatMessage
  isLast: boolean
  isBusy: boolean
  onCite: (messageId: string, index: number) => void
  onRegenerate: () => void
}

function AssistantMessage({
  message,
  isLast,
  isBusy,
  onCite,
  onRegenerate,
}: AssistantMessageProps) {
  const [copied, setCopied] = useState(false)

  const isStreaming = message.status === 'streaming'
  const hasText = message.content.trim().length > 0
  const handleCite = (index: number) => { onCite(message.id, index); }

  const copyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      window.setTimeout(() => { setCopied(false); }, 1500)
    } catch {
      // Clipboard access can be blocked; nothing else to do.
    }
  }

  return (
    <div className="chat-row assistant">
      <div className="chat-avatar" aria-hidden="true">
        ✦
      </div>

      <div className="chat-bubble-wrap">
        {isStreaming && !hasText && (
          <div className="chat-status" role="status">
            <span className="chat-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {PHASE_LABEL[message.phase ?? 'searching'] ??
              'Writing the answer…'}
          </div>
        )}

        {hasText && (
          <MessageContent
            text={message.content}
            sources={message.sources}
            onCite={handleCite}
            showCaret={isStreaming}
          />
        )}

        {message.status === 'stopped' && (
          <p className="chat-note">
            {hasText ? 'Generation stopped.' : 'You stopped this answer.'}
          </p>
        )}

        {message.status === 'error' && (
          <div className="chat-error" role="alert">
            <span>{message.error ?? 'Something went wrong.'}</span>
            {isLast && (
              <button
                type="button"
                className="secondary-button"
                onClick={onRegenerate}
                disabled={isBusy}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {message.sources.length > 0 && message.status !== 'error' && (
          <div className="chat-sources" aria-label="Sources">
            <span className="chat-sources-label">Sources</span>
            {message.sources.map((source, index) => (
              <button
                type="button"
                className="source-chip"
                key={source.chunk_id}
                onClick={() => { handleCite(index); }}
              >
                <b>{index + 1}</b>
                <span>
                  {truncate(source.filename ?? `Source ${index + 1}`, 28)}
                  {source.page_number != null && ` · p.${source.page_number}`}
                </span>
              </button>
            ))}
          </div>
        )}

        {message.status === 'done' && (
          <div className="chat-actions">
            <button type="button" onClick={() => void copyAnswer()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
            {isLast && (
              <button type="button" onClick={onRegenerate} disabled={isBusy}>
                Regenerate
              </button>
            )}
            {message.durationMs != null && (
              <span>{formatDuration(message.durationMs)}</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function AssistantPage({
  user,
  documents,
  onNavigate,
  onLogout,
}: AssistantPageProps) {
  const {
    conversations,
    activeId,
    messages,
    isStreaming,
    send,
    stop,
    regenerate,
    newChat,
    selectChat,
    deleteChat,
    renameChat,
  } = useChats(user.id)
  const [settings] = useSettings()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [input, setInput] = useState('')
  const [panel, setPanel] = useState<{
    messageId: string
    index: number
  } | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const stickToBottom = useRef(true)

  const handleScroll = () => {
    const element = scrollRef.current

    if (element) {
      stickToBottom.current =
        element.scrollHeight - element.scrollTop - element.clientHeight < 80
    }
  }

  useEffect(() => {
    const element = scrollRef.current

    if (element && stickToBottom.current) {
      element.scrollTop = element.scrollHeight
    }
  }, [messages])

  useEffect(() => {
    const element = textareaRef.current

    if (element) {
      element.style.height = 'auto'
      element.style.height = `${Math.min(element.scrollHeight, 160)}px`
    }
  }, [input])

  const submit = useCallback(
    (text: string) => {
      const query = text.trim()

      if (!query || isStreaming) {
        return
      }

      stickToBottom.current = true
      setInput('')
      void send(query, settings.topK)
    },
    [isStreaming, send, settings.topK],
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit(input)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      submit(input)
    }
  }

  const handleNewChat = () => {
    stickToBottom.current = true
    newChat()
    setPanel(null)
    setInput('')
    setHistoryOpen(false)
  }

  const handleSelectChat = (id: string) => {
    stickToBottom.current = true
    selectChat(id)
    setPanel(null)
    setHistoryOpen(false)
  }

  const handleDeleteChat = (id: string) => {
    deleteChat(id)

    if (id === activeId) {
      setPanel(null)
    }
  }

  const closePanel = useCallback(() => { setPanel(null); }, [])

  const panelSources =
    panel === null
      ? []
      : (messages.find((message) => message.id === panel.messageId)?.sources ??
        [])

  const lastMessageId = messages[messages.length - 1]?.id
  const hasDocuments = documents.length > 0

  return (
    <div className="app-shell chat-shell">
      <Sidebar
        user={user}
        activeScreen="assistant"
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      <main className="chat-main">
        <header className="topbar">
          <div>
            <span className="eyebrow">Workspace</span>
            <h2>AI Assistant</h2>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="help-button chat-history-toggle"
              onClick={() => { setHistoryOpen((open) => !open); }}
              aria-expanded={historyOpen}
            >
              History
            </button>
          </div>
        </header>

        <div className="chat-body">
          <ChatHistory
            conversations={conversations}
            activeId={activeId}
            open={historyOpen}
            onSelect={handleSelectChat}
            onNew={handleNewChat}
            onRename={renameChat}
            onDelete={handleDeleteChat}
          />

          <section className="chat-column">
            <div
              className="chat-scroll"
              ref={scrollRef}
              onScroll={handleScroll}
            >
              {messages.length === 0 ? (
                <div className="chat-empty">
                  <div className="chat-empty-icon" aria-hidden="true">
                    ✦
                  </div>
                  <h3>Ask your knowledge base</h3>
                  <p>
                    {hasDocuments
                      ? `Answers are generated from your ${documents.length} uploaded ${
                          documents.length === 1 ? 'document' : 'documents'
                        }, with the sources shown next to every answer. Each question is answered on its own.`
                      : 'Upload a PDF, DOCX or TXT document first, then ask questions about it.'}
                  </p>

                  {hasDocuments ? (
                    <div className="chat-suggestions">
                      {SUGGESTIONS.map((suggestion) => (
                        <button
                          type="button"
                          key={suggestion}
                          onClick={() => { submit(suggestion); }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => { onNavigate('documents'); }}
                    >
                      Go to documents
                    </button>
                  )}
                </div>
              ) : (
                <div className="chat-thread" aria-live="polite">
                  {messages.map((message) =>
                    message.role === 'user' ? (
                      <div className="chat-row user" key={message.id}>
                        <div className="chat-user-bubble">
                          {message.content}
                        </div>
                      </div>
                    ) : (
                      <AssistantMessage
                        key={message.id}
                        message={message}
                        isLast={message.id === lastMessageId}
                        isBusy={isStreaming}
                        onCite={(messageId, index) => { setPanel({ messageId, index }); }
                        }
                        onRegenerate={() => { regenerate(settings.topK); }}
                      />
                    ),
                  )}
                </div>
              )}
            </div>

            <div className="chat-composer-wrap">
              <form className="chat-composer" onSubmit={handleSubmit}>
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) => { setInput(event.target.value); }}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    hasDocuments
                      ? 'Ask something about your documents…'
                      : 'Upload a document to start asking questions'
                  }
                  rows={1}
                  maxLength={MAX_QUERY_LENGTH}
                  aria-label="Your question"
                />

                {input.length > MAX_QUERY_LENGTH - 500 && (
                  <span className="chat-counter">
                    {input.length}/{MAX_QUERY_LENGTH}
                  </span>
                )}

                {isStreaming ? (
                  <button
                    type="button"
                    className="chat-send stop"
                    onClick={stop}
                    aria-label="Stop generating"
                  >
                    ■
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="chat-send"
                    disabled={!input.trim()}
                    aria-label="Send question"
                  >
                    ↑
                  </button>
                )}
              </form>

              <p className="chat-disclaimer">
                Enter to send · Shift+Enter for a new line · Check important
                details against the cited sources.
              </p>
            </div>
          </section>

          {panel && panelSources.length > 0 && (
            <SourcePanel
              sources={panelSources}
              activeIndex={Math.min(panel.index, panelSources.length - 1)}
              onSelect={(index) => { setPanel({ messageId: panel.messageId, index }); }
              }
              onClose={closePanel}
            />
          )}
        </div>
      </main>
    </div>
  )
}
