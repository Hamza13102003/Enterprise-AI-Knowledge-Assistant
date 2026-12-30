import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AssistantPage from '../src/pages/Assistant'
import type { DocumentItem } from '../src/services/documents'
import type { User } from '../src/types'
import {
  SOURCE_A,
  SOURCE_B,
  hangingResponse,
  mockFetch,
  sse,
  streamResponse,
} from './helpers'

const user: User = {
  id: 'user-1',
  email: 'hamza@example.com',
  full_name: 'Hamza Khan',
  role: 'user',
  is_active: true,
  last_login: null,
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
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

function renderPage(docs: DocumentItem[] = documents) {
  return render(
    <AssistantPage
      user={user}
      documents={docs}
      onNavigate={vi.fn()}
      onLogout={vi.fn()}
    />,
  )
}

const goodAnswer = [
  sse({ type: 'sources', sources: [SOURCE_B, SOURCE_A] }),
  sse({ type: 'token', content: 'The metrics are:\n- MAE: 109.25\n' }),
  sse({ type: 'token', content: '- RMSE: 648.10 [Source 1]' }),
  sse({ type: 'done' }),
]

async function ask(question: string) {
  const input = screen.getByLabelText('Your question')
  const actor = userEvent.setup()
  await actor.type(input, `${question}{Enter}`)
  return actor
}

describe('AssistantPage', () => {
  it('shows an empty state with suggestions when documents exist', () => {
    renderPage()

    expect(screen.getByText('Ask your knowledge base')).toBeInTheDocument()
    expect(screen.getByText(/1 uploaded document/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Summarize the main points/ }),
    ).toBeInTheDocument()
  })

  it('asks the user to upload a document first when there are none', () => {
    renderPage([])

    expect(
      screen.getByRole('button', { name: 'Go to documents' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Summarize the main points/ }),
    ).not.toBeInTheDocument()
  })

  it('streams an answer, renders lists and citation chips, and lists sources', async () => {
    // Split mid-event to make sure chunk boundaries are handled.
    const joined = goodAnswer.join('')
    const cut = joined.indexOf('"content":"- RMSE') + 5
    const fetchMock = mockFetch(() =>
      streamResponse([joined.slice(0, cut), joined.slice(cut)]),
    )

    renderPage()
    await ask('Which metrics were used?')

    expect(await screen.findByText('MAE: 109.25')).toBeInTheDocument()
    expect(screen.getByText(/RMSE: 648.10/)).toBeInTheDocument()
    expect(document.querySelector('.chat-user-bubble')).toHaveTextContent(
      'Which metrics were used?',
    )

    // Sources are sorted by relevance: SOURCE_A (0.684) is source 1.
    const sourcesRegion = screen.getByLabelText('Sources')
    const chips = within(sourcesRegion).getAllByRole('button')
    expect(chips).toHaveLength(2)
    expect(chips[0]).toHaveTextContent('report.pdf · p.9')
    expect(chips[1]).toHaveTextContent('report.pdf · p.6')

    expect(
      screen.getByRole('button', { name: 'Open source 1' }),
    ).toBeInTheDocument()

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/rag/query/stream')
    expect(JSON.parse(String(init?.body))).toEqual({
      query: 'Which metrics were used?',
      top_k: 6,
    })

    // The input is cleared and a response time is shown at the end.
    expect(screen.getByLabelText('Your question')).toHaveValue('')
    await waitFor(() => expect(screen.getByText(/\d\.\d s/)).toBeInTheDocument())
  })

  it('opens the source panel from a citation chip and navigates sources', async () => {
    mockFetch(() => streamResponse(goodAnswer))

    renderPage()
    const actor = await ask('Which metrics were used?')

    await actor.click(await screen.findByRole('button', { name: 'Open source 1' }))

    const panel = screen.getByLabelText('Source details')
    expect(within(panel).getByText('Source 1 of 2')).toBeInTheDocument()
    expect(within(panel).getByText('Page 9')).toBeInTheDocument()
    expect(within(panel).getByText('Relevance 68%')).toBeInTheDocument()
    expect(
      within(panel).getByText('The final model got an October MAE of 109.25.'),
    ).toBeInTheDocument()
    expect(
      within(panel).getByRole('button', { name: /Previous/ }),
    ).toBeDisabled()

    await actor.click(within(panel).getByRole('button', { name: /Next/ }))
    expect(within(panel).getByText('Source 2 of 2')).toBeInTheDocument()
    expect(within(panel).getByText('Page 6')).toBeInTheDocument()

    await actor.keyboard('{Escape}')
    expect(screen.queryByLabelText('Source details')).not.toBeInTheDocument()
  })

  it('shows the fallback answer without sources when nothing is relevant', async () => {
    mockFetch(() =>
      streamResponse([
        sse({ type: 'sources', sources: [] }),
        sse({
          type: 'token',
          content: 'The information is not available in the provided documents.',
        }),
        sse({ type: 'done' }),
      ]),
    )

    renderPage()
    await ask('Which cloud provider was used?')

    expect(
      await screen.findByText(/not available in the provided documents/),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Sources')).not.toBeInTheDocument()
  })

  it('shows a stream error and lets the user retry', async () => {
    let calls = 0
    mockFetch(() => {
      calls += 1
      return calls === 1
        ? streamResponse([
            sse({ type: 'sources', sources: [SOURCE_A] }),
            sse({ type: 'error', message: 'RAG query failed.' }),
          ])
        : streamResponse(goodAnswer)
    })

    renderPage()
    const actor = await ask('Which metrics were used?')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('RAG query failed.')

    await actor.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('MAE: 109.25')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // The question is not duplicated by a retry.
    expect(document.querySelectorAll('.chat-user-bubble')).toHaveLength(1)
    expect(calls).toBe(2)
  })

  it('shows the server error message for a failed request', async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ detail: 'Session expired.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    )

    renderPage()
    await ask('Hello?')

    expect(await screen.findByRole('alert')).toHaveTextContent('Session expired.')
  })

  it('treats a stream that ends without "done" as an error', async () => {
    mockFetch(() =>
      streamResponse([
        sse({ type: 'sources', sources: [SOURCE_A] }),
        sse({ type: 'token', content: 'Partial' }),
      ]),
    )

    renderPage()
    await ask('Hello?')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /connection closed/i,
    )
  })

  it('can stop a streaming answer and keeps the partial text', async () => {
    mockFetch((_url, init) =>
      hangingResponse(
        [
          sse({ type: 'sources', sources: [SOURCE_A] }),
          sse({ type: 'token', content: 'Partial answer' }),
        ],
        init.signal,
      ),
    )

    renderPage()
    const actor = await ask('Which metrics were used?')

    expect(await screen.findByText(/Partial answer/)).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Stop generating' }))

    expect(await screen.findByText('Generation stopped.')).toBeInTheDocument()
    expect(screen.getByText(/Partial answer/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Send question' }),
    ).toBeInTheDocument()
  })

  it('keeps the conversation after a reload; New chat starts a fresh one', async () => {
    mockFetch(() => streamResponse(goodAnswer))

    const first = renderPage()
    const actor = await ask('Which metrics were used?')
    await screen.findByText('MAE: 109.25')
    await waitFor(() => expect(screen.getByText(/\d\.\d s/)).toBeInTheDocument())

    first.unmount()
    renderPage()

    // The old conversation is still there after the "reload".
    expect(document.querySelector('.chat-user-bubble')).toHaveTextContent(
      'Which metrics were used?',
    )
    expect(screen.getByText('MAE: 109.25')).toBeInTheDocument()

    // New chat shows an empty chat but does not delete the old one.
    await actor.click(screen.getByRole('button', { name: 'New chat' }))
    expect(screen.getByText('Ask your knowledge base')).toBeInTheDocument()
    expect(localStorage.getItem('kb-chats:user-1')).not.toBeNull()
  })

  it('sends the number of sources chosen in the settings', async () => {
    localStorage.setItem('kb-settings', JSON.stringify({ topK: 4 }))
    const fetchMock = mockFetch(() => streamResponse(goodAnswer))

    renderPage()
    await ask('Which metrics were used?')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).top_k).toBe(4)
  })

  it('renders "[Source 1, Source 2]" style citations as chips', async () => {
    mockFetch(() =>
      streamResponse([
        sse({ type: 'sources', sources: [SOURCE_A, SOURCE_B] }),
        sse({ type: 'token', content: 'Both agree. [Source 1, Source 2]' }),
        sse({ type: 'done' }),
      ]),
    )

    renderPage()
    await ask('Do they agree?')

    expect(
      await screen.findByRole('button', { name: 'Open source 1' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Open source 2' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/\[Source 1, Source 2\]/)).not.toBeInTheDocument()
  })

  it('sends on Enter but inserts a new line on Shift+Enter', async () => {
    const fetchMock = mockFetch(() => streamResponse(goodAnswer))

    renderPage()
    const input = screen.getByLabelText('Your question')
    const actor = userEvent.setup()

    await actor.type(input, 'line one{Shift>}{Enter}{/Shift}line two')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(input).toHaveValue('line one\nline two')

    await actor.type(input, '{Enter}')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })
})
