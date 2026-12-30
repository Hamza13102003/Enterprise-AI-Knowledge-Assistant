import { useState } from 'react'
import './Settings.css'
import { Sidebar } from '../components/Sidebar'
import {
  clearStoredConversations,
  loadStoredConversations,
} from '../hooks/useChat'
import { MAX_TOP_K, MIN_TOP_K, useSettings } from '../hooks/useSettings'
import type { Screen, User } from '../types'

interface SettingsPageProps {
  user: User
  onNavigate: (screen: Screen) => void
  onLogout: () => void
}

function formatDate(value: string | null): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
}

function countChats(userId: string) {
  const { conversations } = loadStoredConversations(userId)

  return {
    conversations: conversations.length,
    messages: conversations.reduce(
      (total, conversation) => total + conversation.messages.length,
      0,
    ),
  }
}

export default function SettingsPage({
  user,
  onNavigate,
  onLogout,
}: SettingsPageProps) {
  const [settings, updateSettings] = useSettings()
  const [chatCount, setChatCount] = useState(() => countChats(user.id))
  const [confirmingClear, setConfirmingClear] = useState(false)

  const clearHistory = () => {
    clearStoredConversations(user.id)
    setChatCount(countChats(user.id))
    setConfirmingClear(false)
  }

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        activeScreen="settings"
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">Workspace</span>
            <h2>Settings</h2>
          </div>
        </header>

        <section className="settings-page">
          <article className="settings-card">
            <h3>Profile</h3>
            <p className="settings-help">Your account details.</p>

            <dl className="settings-list">
              <div>
                <dt>Name</dt>
                <dd>{user.full_name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{user.role}</dd>
              </div>
              <div>
                <dt>Member since</dt>
                <dd>{formatDate(user.created_at)}</dd>
              </div>
              <div>
                <dt>Last sign-in</dt>
                <dd>{formatDate(user.last_login)}</dd>
              </div>
            </dl>
          </article>

          <article className="settings-card">
            <h3>Answers</h3>
            <p className="settings-help">
              How many passages from your documents the assistant reads for
              each question. More sources give broader answers but take a
              little longer. This applies to your next question.
            </p>

            <div className="settings-slider">
              <label htmlFor="top-k">Sources per answer</label>
              <input
                id="top-k"
                type="range"
                min={MIN_TOP_K}
                max={MAX_TOP_K}
                step={1}
                value={settings.topK}
                onChange={(event) => { updateSettings({ topK: Number(event.target.value) }); }
                }
              />
              <output htmlFor="top-k">{settings.topK}</output>
            </div>
          </article>

          <article className="settings-card">
            <h3>Chat history</h3>
            <p className="settings-help">
              Your conversations are stored in this browser only. They are not
              shared with anyone and are not available on other devices.
            </p>

            <p className="settings-stat">
              {chatCount.conversations}{' '}
              {chatCount.conversations === 1 ? 'conversation' : 'conversations'}
              {' · '}
              {chatCount.messages}{' '}
              {chatCount.messages === 1 ? 'message' : 'messages'}
            </p>

            {confirmingClear ? (
              <div className="settings-confirm" role="alertdialog">
                <span>Delete all conversations? This cannot be undone.</span>
                <button
                  type="button"
                  className="settings-danger"
                  onClick={clearHistory}
                >
                  Yes, delete all
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => { setConfirmingClear(false); }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="secondary-button"
                disabled={chatCount.conversations === 0}
                onClick={() => { setConfirmingClear(true); }}
              >
                Clear chat history
              </button>
            )}
          </article>

          <article className="settings-card">
            <h3>Session</h3>
            <p className="settings-help">Sign out of this device.</p>

            <button type="button" className="secondary-button" onClick={onLogout}>
              Log out
            </button>
          </article>
        </section>
      </main>
    </div>
  )
}
