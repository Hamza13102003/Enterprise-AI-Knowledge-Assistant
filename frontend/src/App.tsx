import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ChangeEvent } from 'react'
import './App.css'
import Login from './pages/Login'
import Register from './pages/Register'
import {
  authenticatedFetch,
  clearAccessToken,
  getAccessToken,
  parseApiError,
} from './services/api'
import {
  deleteDocument,
  getDocuments,
  uploadDocument,
} from './services/documents'
import type { DocumentItem } from './services/documents'
import { Sidebar } from './components/Sidebar'
import AssistantPage from './pages/Assistant'
import SettingsPage from './pages/Settings'
import type { Screen, User } from './types'

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

interface DashboardProps {
  user: User
  documents: DocumentItem[]
  isLoadingDocuments: boolean
  documentError: string
  onNavigate: (screen: Screen) => void
  onUpload: (file: File) => Promise<void>
  onLogout: () => void
}

function Dashboard({
  user,
  documents,
  isLoadingDocuments,
  documentError,
  onNavigate,
  onUpload,
  onLogout,
}: DashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')

  const totalChunks = useMemo(
    () =>
      documents.reduce(
        (total, document) => total + document.chunks_count,
        0,
      ),
    [documents],
  )

  const handleUploadClick = () => {
    setUploadError('')
    fileInputRef.current?.click()
  }

  const handleFileChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]

    if (!file) {
      return
    }

    setUploadError('')
    setUploading(true)

    try {
      await onUpload(file)
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : 'Unable to upload the document.',
      )
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        activeScreen="dashboard"
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">Workspace</span>
            <h2>Dashboard</h2>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button"
              aria-label="Notifications"
            >
              !
            </button>

            <button type="button" className="help-button">
              Help
            </button>
          </div>
        </header>

        <section className="dashboard">
          <div className="welcome-card">
            <div>
              <span className="card-label">Enterprise Knowledge</span>

              <h3>
                Your knowledge,
                <br />
                <span>intelligently connected.</span>
              </h3>

              <p>
                Upload your organization's documents and use AI to find
                answers grounded in your private knowledge base.
              </p>

              <div className="welcome-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={handleUploadClick}
                  disabled={uploading}
                >
                  {uploading ? 'Uploading...' : '+ Upload document'}
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onNavigate('documents')}
                >
                  View documents
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={handleFileChange}
                hidden
              />

              {uploadError && (
                <p className="dashboard-error">{uploadError}</p>
              )}
            </div>

            <div className="welcome-visual" aria-hidden="true">
              <div className="visual-orbit orbit-one" />
              <div className="visual-orbit orbit-two" />
              <div className="visual-core">✦</div>
            </div>
          </div>

          <div className="section-heading">
            <div>
              <span className="card-label">Overview</span>
              <h3>Knowledge workspace</h3>
            </div>

            <span className="workspace-badge">Ready</span>
          </div>

          <div className="stats-grid">
            <article className="stat-card">
              <div className="stat-icon">▤</div>
              <span>Documents</span>
              <strong>
                {isLoadingDocuments ? '...' : documents.length}
              </strong>
              <small>
                {documents.length === 0
                  ? 'No documents uploaded yet'
                  : 'Documents in your knowledge base'}
              </small>
            </article>

            <article className="stat-card">
              <div className="stat-icon">✦</div>
              <span>AI Queries</span>
              <strong>—</strong>
              <small>Ask the AI assistant</small>
            </article>

            <article className="stat-card">
              <div className="stat-icon">◈</div>
              <span>Knowledge Chunks</span>
              <strong>
                {isLoadingDocuments ? '...' : totalChunks}
              </strong>
              <small>Indexed knowledge</small>
            </article>

            <article className="stat-card">
              <div className="stat-icon">●</div>
              <span>System Status</span>
              <strong>Ready</strong>
              <small>All core services available</small>
            </article>
          </div>

          {documentError && (
            <section className="dashboard-message error">
              {documentError}
            </section>
          )}

          <section className="quick-start">
            <div className="quick-start-content">
              <span className="card-label">Get started</span>
              <h3>Build your private AI knowledge base</h3>
              <p>
                Upload PDFs, DOCX, or TXT documents. The assistant will
                process and index them so you can ask questions using
                retrieval-augmented generation.
              </p>
            </div>

            <div className="pipeline">
              <span>Document</span>
              <i>→</i>
              <span>Chunk</span>
              <i>→</i>
              <span>Embed</span>
              <i>→</i>
              <span>Retrieve</span>
              <i>→</i>
              <span>Answer</span>
            </div>
          </section>
        </section>
      </main>
    </div>
  )
}

interface DocumentsPageProps {
  user: User
  documents: DocumentItem[]
  isLoading: boolean
  error: string
  onNavigate: (screen: Screen) => void
  onUpload: (file: File) => Promise<void>
  onDelete: (documentId: string) => Promise<void>
  onLogout: () => void
}

function DocumentsPage({
  user,
  documents,
  isLoading,
  error,
  onNavigate,
  onUpload,
  onDelete,
  onLogout,
}: DocumentsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [actionError, setActionError] = useState('')

  const handleUpload = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]

    if (!file) {
      return
    }

    setActionError('')
    setUploading(true)

    try {
      await onUpload(file)
    } catch (uploadError) {
      setActionError(
        uploadError instanceof Error
          ? uploadError.message
          : 'Unable to upload the document.',
      )
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  const handleDelete = async (documentId: string) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this document?',
    )

    if (!confirmed) {
      return
    }

    setActionError('')

    try {
      await onDelete(documentId)
    } catch (deleteError) {
      setActionError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete the document.',
      )
    }
  }

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        activeScreen="documents"
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">Workspace</span>
            <h2>Documents</h2>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? 'Uploading...' : '+ Upload document'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              onChange={handleUpload}
              hidden
            />
          </div>
        </header>

        <section className="dashboard">
          <div className="section-heading document-page-heading">
            <div>
              <span className="card-label">Knowledge Base</span>
              <h3>Your documents</h3>
            </div>

            <button
              type="button"
              className="secondary-button"
              onClick={() => onNavigate('dashboard')}
            >
              Back to dashboard
            </button>
          </div>

          {error && (
            <section className="dashboard-message error">
              {error}
            </section>
          )}

          {actionError && (
            <section className="dashboard-message error">
              {actionError}
            </section>
          )}

          {isLoading ? (
            <section className="document-empty">
              <strong>Loading documents...</strong>
              <span>Retrieving your knowledge base.</span>
            </section>
          ) : documents.length === 0 ? (
            <section className="document-empty">
              <div className="stat-icon">▤</div>
              <strong>No documents yet</strong>
              <span>
                Upload a PDF, DOCX, or TXT file to build your knowledge
                base.
              </span>
              <button
                type="button"
                className="primary-button"
                onClick={() => fileInputRef.current?.click()}
              >
                + Upload your first document
              </button>
            </section>
          ) : (
            <section className="documents-list">
              {documents.map((document) => (
                <article className="document-row" key={document.id}>
                  <div className="document-icon">▤</div>

                  <div className="document-main">
                    <strong>{document.filename}</strong>
                    <span>
                      {formatFileSize(document.file_size)} •{' '}
                      {document.chunks_count} chunks •{' '}
                      {formatDate(document.created_at)}
                    </span>
                  </div>

                  <span
                    className={`document-status ${document.status}`}
                  >
                    {document.status}
                  </span>

                  <button
                    type="button"
                    className="document-delete"
                    onClick={() => handleDelete(document.id)}
                    aria-label={`Delete ${document.filename}`}
                  >
                    Delete
                  </button>
                </article>
              ))}
            </section>
          )}
        </section>
      </main>
    </div>
  )
}

function App() {
  const [screen, setScreen] = useState<Screen>('login')
  const [user, setUser] = useState<User | null>(null)
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [isInitializing, setIsInitializing] = useState(true)
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(false)
  const [documentError, setDocumentError] = useState('')

  const loadCurrentUser = async (): Promise<User> => {
    const response = await authenticatedFetch('/me')

    if (!response.ok) {
      throw await parseApiError(
        response,
        'Your session is no longer valid.',
      )
    }

    const result = (await response.json()) as {
      success: boolean
      message: string
      data: User
    }

    if (!result.success || !result.data) {
      throw new Error('Unable to load your account.')
    }

    return result.data
  }

  const loadDocuments = async () => {
    setIsLoadingDocuments(true)
    setDocumentError('')

    try {
      const result = await getDocuments()
      setDocuments(result)
    } catch (error) {
      setDocumentError(
        error instanceof Error
          ? error.message
          : 'Unable to load your documents.',
      )
    } finally {
      setIsLoadingDocuments(false)
    }
  }

  useEffect(() => {
    const restoreSession = async () => {
      const token = getAccessToken()

      if (!token) {
        setIsInitializing(false)
        return
      }

      try {
        const currentUser = await loadCurrentUser()

        setUser(currentUser)
        setScreen('dashboard')
        await loadDocuments()
      } catch {
        clearAccessToken()
        setUser(null)
        setScreen('login')
      } finally {
        setIsInitializing(false)
      }
    }

    void restoreSession()
  }, [])

  const handleLogin = async (accessToken: string) => {
    sessionStorage.setItem('access_token', accessToken)

    try {
      const currentUser = await loadCurrentUser()

      setUser(currentUser)
      setScreen('dashboard')
      await loadDocuments()
    } catch (error) {
      clearAccessToken()
      throw error
    }
  }

  const handleUpload = async (file: File) => {
    await uploadDocument(file)
    await loadDocuments()
  }

  const handleDelete = async (documentId: string) => {
    await deleteDocument(documentId)
    await loadDocuments()
  }

  const handleLogout = () => {
    clearAccessToken()
    setUser(null)
    setDocuments([])
    setScreen('login')
  }

  if (isInitializing) {
    return (
      <div className="app-loading">
        <span>Loading workspace...</span>
      </div>
    )
  }

  if (screen === 'login') {
    return (
      <Login
        onLogin={(token) => {
          void handleLogin(token).catch(() => undefined)
        }}
        onRegister={() => setScreen('register')}
      />
    )
  }

  if (screen === 'register') {
    return (
      <Register
        onRegistered={() => setScreen('login')}
        onLogin={() => setScreen('login')}
      />
    )
  }

  if (!user) {
    return null
  }

  if (screen === 'documents') {
    return (
      <DocumentsPage
        user={user}
        documents={documents}
        isLoading={isLoadingDocuments}
        error={documentError}
        onNavigate={setScreen}
        onUpload={handleUpload}
        onDelete={handleDelete}
        onLogout={handleLogout}
      />
    )
  }

  if (screen === 'assistant') {
    return (
      <AssistantPage
        user={user}
        documents={documents}
        onNavigate={setScreen}
        onLogout={handleLogout}
      />
    )
  }

  if (screen === 'settings') {
    return (
      <SettingsPage
        user={user}
        onNavigate={setScreen}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <Dashboard
      user={user}
      documents={documents}
      isLoadingDocuments={isLoadingDocuments}
      documentError={documentError}
      onNavigate={setScreen}
      onUpload={handleUpload}
      onLogout={handleLogout}
    />
  )
}

export default App
