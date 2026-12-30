import type { Screen, User } from '../types'

const navigationItems = [
  {
    label: 'Dashboard',
    icon: '⌂',
    screen: 'dashboard' as Screen,
  },
  {
    label: 'Documents',
    icon: '▤',
    screen: 'documents' as Screen,
  },
  {
    label: 'AI Assistant',
    icon: '✦',
    screen: 'assistant' as Screen,
  },
  {
    label: 'Settings',
    icon: '⚙',
    screen: 'settings' as Screen,
  },
]

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)

  if (parts.length === 0) {
    return 'U'
  }

  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

interface SidebarProps {
  user: User
  activeScreen: Screen
  onNavigate: (screen: Screen) => void
  onLogout: () => void
}

export function Sidebar({
  user,
  activeScreen,
  onNavigate,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">AI</div>
        <div>
          <h1>Knowledge Assistant</h1>
          <span>Enterprise AI</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        <span className="nav-section-title">Workspace</span>

        {navigationItems.map((item) => (
          <button
            key={item.label}
            type="button"
            className={`nav-item ${
              item.screen === activeScreen ? 'active' : ''
            }`}
            onClick={() => { onNavigate(item.screen); }}
          >
            <span className="nav-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="system-status">
          <span className="status-dot" />
          <div>
            <strong>System ready</strong>
            <span>AI services connected</span>
          </div>
        </div>

        <div className="user-card">
          <div className="avatar">{getInitials(user.full_name)}</div>

          <div className="user-info">
            <strong>{user.full_name}</strong>
            <span>{user.email}</span>
          </div>

          <button
            type="button"
            className="logout-button"
            aria-label="Logout"
            onClick={onLogout}
          >
            ↪
          </button>
        </div>
      </div>
    </aside>
  )
}
