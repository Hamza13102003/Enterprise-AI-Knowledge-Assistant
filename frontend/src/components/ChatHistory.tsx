import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Conversation } from '../hooks/useChat'
import { GROUP_ORDER, groupLabel } from '../utils/groupLabel'

interface ChatHistoryProps {
  conversations: Conversation[]
  activeId: string | null
  open: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
}

interface ItemProps {
  conversation: Conversation
  active: boolean
  onSelect: () => void
  onRename: (title: string) => void
  onDelete: () => void
}

function ConversationItem({
  conversation,
  active,
  onSelect,
  onRename,
  onDelete,
}: ItemProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(conversation.title)
  const [confirming, setConfirming] = useState(false)

  const commitRename = () => {
    onRename(draft)
    setEditing(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      commitRename()
    } else if (event.key === 'Escape') {
      setDraft(conversation.title)
      setEditing(false)
    }
  }

  if (editing) {
    return (
      <div className="history-item editing">
        <input
          autoFocus
          value={draft}
          maxLength={80}
          aria-label="Chat title"
          onChange={(event) => { setDraft(event.target.value); }}
          onKeyDown={handleKeyDown}
          onBlur={commitRename}
        />
      </div>
    )
  }

  if (confirming) {
    return (
      <div className="history-item confirming">
        <span>Delete this chat?</span>
        <button
          type="button"
          className="history-confirm"
          onClick={onDelete}
          aria-label="Confirm delete"
        >
          Delete
        </button>
        <button
          type="button"
          onClick={() => { setConfirming(false); }}
          aria-label="Cancel delete"
        >
          Cancel
        </button>
      </div>
    )
  }

  return (
    <div className={`history-item ${active ? 'active' : ''}`}>
      <button
        type="button"
        className="history-title"
        onClick={onSelect}
        title={conversation.title}
        aria-current={active ? 'true' : undefined}
      >
        {conversation.title}
      </button>

      <span className="history-actions">
        <button
          type="button"
          aria-label="Rename chat"
          title="Rename"
          onClick={() => {
            setDraft(conversation.title)
            setEditing(true)
          }}
        >
          ✎
        </button>
        <button
          type="button"
          aria-label="Delete chat"
          title="Delete"
          onClick={() => { setConfirming(true); }}
        >
          ✕
        </button>
      </span>
    </div>
  )
}

export function ChatHistory({
  conversations,
  activeId,
  open,
  onSelect,
  onNew,
  onRename,
  onDelete,
}: ChatHistoryProps) {
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)

  const groups = GROUP_ORDER.map((label) => ({
    label,
    items: sorted.filter(
      (conversation) => groupLabel(conversation.updatedAt) === label,
    ),
  })).filter((group) => group.items.length > 0)

  return (
    <aside
      className={`chat-history ${open ? 'open' : ''}`}
      aria-label="Chat history"
    >
      <div className="chat-history-head">
        <button type="button" className="chat-history-new" onClick={onNew}>
          <span aria-hidden="true">＋</span> New chat
        </button>
      </div>

      <div className="chat-history-list">
        {groups.map((group) => (
          <div key={group.label} className="history-group">
            <span className="history-group-label">{group.label}</span>

            {group.items.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                active={conversation.id === activeId}
                onSelect={() => { onSelect(conversation.id); }}
                onRename={(title) => { onRename(conversation.id, title); }}
                onDelete={() => { onDelete(conversation.id); }}
              />
            ))}
          </div>
        ))}

        {conversations.length === 0 && (
          <p className="chat-history-empty">
            Your conversations are saved here, so you can come back to them
            later.
          </p>
        )}
      </div>
    </aside>
  )
}
