import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AssistantPage from '../src/pages/Assistant'
import SettingsPage from '../src/pages/Settings'
import { groupLabel } from '../src/utils/groupLabel'
import type { Conversation } from '../src/hooks/useChats'
import type { DocumentItem } from '../src/services/documents'
import type { User } from '../src/types'
import { SOURCE_A, mockFetch, sse, streamResponse } from './helpers'

const user: User = {
  id: 'user-1',
  email: 'hamza@example.com',
  full_name: 'Hamza Khan',
  role: 'user',
  is_active: true,
  last_login: '2026-12-01T10:00:00Z',
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
}

const documents: DocumentItem[] = [
  {
    id: 'd1',
    filename: 'report.pdf',
    content_type: 'application/pdf',
    file_size: 1000,
    status: 'completed',
    chunks_count: 19,
    uploaded_by: 'user-1',
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  },
]

function answerFor(text: string) {
  return streamResponse([
    sse({ type: 'sources', sources: [SOURCE_A] }),
    sse({ type: 'token', content: text }),
    sse({ type: 'done' }),
  ])
}

function renderAssistant() {
  return render(
    <AssistantPage
      user={user}
      documents={documents}
      onNavigate={vi.fn()}
      onLogout={vi.fn()}
    />,
  )
}

async function ask(actor: ReturnType<typeof userEvent.setup>, question: string) {
  await actor.type(screen.getByLabelText('Your question'), `${question}{Enter}`)
}

function history() {
  return screen.getByLabelText('Chat history')
}

describe('groupLabel', () => {
  const now = new Date('2026-12-20T15:00:00').getTime()

  it('groups conversations by how recent they are', () => {
    expect(groupLabel(new Date('2026-12-20T01:00:00').getTime(), now)).toBe('Today')
    expect(groupLabel(new Date('2026-12-19T23:00:00').getTime(), now)).toBe('Yesterday')
    expect(groupLabel(new Date('2026-12-15T12:00:00').getTime(), now)).toBe('Previous 7 days')
    expect(groupLabel(new Date('2026-11-01T12:00:00').getTime(), now)).toBe('Older')
  })
})

describe('chat history', () => {
  it('keeps earlier chats and lets the user switch between them', async () => {
    const answers: Record<string, string> = {
      'First question?': 'First answer text.',
      'Second question?': 'Second answer text.',
    }
    mockFetch((_url, init) => {
      const query = JSON.parse(String(init.body)).query as string
      return answerFor(answers[query])
    })

    renderAssistant()
    const actor = userEvent.setup()

    await ask(actor, 'First question?')
    expect(await screen.findByText('First answer text.')).toBeInTheDocument()

    await actor.click(within(history()).getByRole('button', { name: 'New chat' }))
    expect(screen.getByText('Ask your knowledge base')).toBeInTheDocument()

    await ask(actor, 'Second question?')
    expect(await screen.findByText('Second answer text.')).toBeInTheDocument()
    expect(screen.queryByText('First answer text.')).not.toBeInTheDocument()

    // Both chats are listed, newest first, and the old one can be reopened.
    const titles = within(history()).getAllByRole('button', { name: /question\?/ })
    expect(titles.map((item) => item.textContent)).toEqual([
      'Second question?',
      'First question?',
    ])

    await actor.click(within(history()).getByRole('button', { name: 'First question?' }))
    expect(await screen.findByText('First answer text.')).toBeInTheDocument()
    expect(screen.queryByText('Second answer text.')).not.toBeInTheDocument()
  })

  it('continues an old chat in the same conversation', async () => {
    mockFetch(() => answerFor('Some answer.'))

    renderAssistant()
    const actor = userEvent.setup()

    await ask(actor, 'Question one?')
    await screen.findByText('Some answer.')
    await ask(actor, 'Question two?')
    await waitFor(() => expect(screen.getAllByText('Some answer.')).toHaveLength(2))

    const items = within(history()).getAllByRole('button', { name: /Question/ })
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Question one?')
  })

  it('keeps all chats after a reload', async () => {
    mockFetch(() => answerFor('Saved answer.'))

    const first = renderAssistant()
    const actor = userEvent.setup()
    await ask(actor, 'Remember me?')
    await screen.findByText('Saved answer.')
    await waitFor(() => expect(screen.getByText(/\d\.\d s/)).toBeInTheDocument())

    await actor.click(within(history()).getByRole('button', { name: 'New chat' }))
    first.unmount()
    renderAssistant()

    // The empty "new chat" is shown, and the old chat is still in the list.
    expect(screen.getByText('Ask your knowledge base')).toBeInTheDocument()
    await actor.click(within(history()).getByRole('button', { name: 'Remember me?' }))
    expect(await screen.findByText('Saved answer.')).toBeInTheDocument()
  })

  it('renames a chat', async () => {
    mockFetch(() => answerFor('An answer.'))

    renderAssistant()
    const actor = userEvent.setup()
    await ask(actor, 'Untitled question?')
    await screen.findByText('An answer.')

    await actor.click(within(history()).getByRole('button', { name: 'Rename chat' }))
    const input = within(history()).getByLabelText('Chat title')
    await actor.clear(input)
    await actor.type(input, 'Metrics review{Enter}')

    expect(
      within(history()).getByRole('button', { name: 'Metrics review' }),
    ).toBeInTheDocument()
  })

  it('deletes a chat only after confirmation', async () => {
    mockFetch(() => answerFor('An answer.'))

    renderAssistant()
    const actor = userEvent.setup()
    await ask(actor, 'Delete me?')
    await screen.findByText('An answer.')

    await actor.click(within(history()).getByRole('button', { name: 'Delete chat' }))
    await actor.click(within(history()).getByRole('button', { name: 'Cancel delete' }))
    expect(within(history()).getByRole('button', { name: 'Delete me?' })).toBeInTheDocument()

    await actor.click(within(history()).getByRole('button', { name: 'Delete chat' }))
    await actor.click(within(history()).getByRole('button', { name: 'Confirm delete' }))

    expect(within(history()).queryByRole('button', { name: 'Delete me?' })).not.toBeInTheDocument()
    expect(screen.getByText('Ask your knowledge base')).toBeInTheDocument()
  })

  it('migrates the single conversation saved by the previous version', () => {
    localStorage.setItem(
      'kb-chat:user-1',
      JSON.stringify([
        { id: 'm1', role: 'user', content: 'Old question?', sources: [], status: 'done', createdAt: 1 },
        { id: 'm2', role: 'assistant', content: 'Old answer.', sources: [], status: 'done', createdAt: 2 },
      ]),
    )

    renderAssistant()

    expect(screen.getByText('Old answer.')).toBeInTheDocument()
    expect(within(history()).getByRole('button', { name: 'Old question?' })).toBeInTheDocument()
  })
})

describe('SettingsPage', () => {
  function renderSettings() {
    return render(
      <SettingsPage user={user} onNavigate={vi.fn()} onLogout={vi.fn()} />,
    )
  }

  it('shows the profile details', () => {
    renderSettings()

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getAllByText('Hamza Khan').length).toBeGreaterThan(0)
    expect(screen.getAllByText('hamza@example.com').length).toBeGreaterThan(0)
  })

  it('stores the chosen number of sources', () => {
    renderSettings()

    const slider = screen.getByLabelText('Sources per answer')
    expect(slider).toHaveValue('6')

    // jsdom has no slider UI, so change the value the way React expects.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(slider, '4')
    slider.dispatchEvent(new Event('input', { bubbles: true }))

    expect(JSON.parse(localStorage.getItem('kb-settings')!)).toEqual({ topK: 4 })
  })

  it('clears the chat history after confirmation', async () => {
    localStorage.setItem(
      'kb-chats:user-1',
      JSON.stringify({
        activeId: null,
        conversations: [
          {
            id: 'c1',
            title: 'Q',
            createdAt: 1,
            updatedAt: 1,
            messages: [
              { id: 'm1', role: 'user', content: 'Q', sources: [], status: 'done', createdAt: 1 },
            ],
          },
        ],
      }),
    )

    renderSettings()
    const actor = userEvent.setup()

    expect(screen.getByText(/1 conversation · 1 message/)).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Clear chat history' }))
    await actor.click(screen.getByRole('button', { name: 'Yes, delete all' }))

    expect(screen.getByText(/0 conversations · 0 messages/)).toBeInTheDocument()
    expect(localStorage.getItem('kb-chats:user-1')).toBeNull()
  })
})
