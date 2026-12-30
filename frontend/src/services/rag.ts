import { authenticatedFetch, parseApiError } from './api'

function parseSSE(buffer: string): { events: unknown[]; rest: string } {
  const events: unknown[] = []
  const frames = buffer.split(/\r?\n\r?\n/)
  const rest = frames.pop() ?? ''

  for (const frame of frames) {
    const data = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')

    if (data) {
      try {
        events.push(JSON.parse(data) as unknown)
      } catch {
        // Ignore malformed server-sent events.
      }
    }
  }

  return { events, rest }
}

export interface RAGSource {
  chunk_id: string
  document_id: string
  content: string
  score: number
  filename?: string | null
  page_number?: number | null
  chunk_index?: number | null
}

export interface RAGResponse {
  answer: string
  sources: RAGSource[]
}

interface RAGAPIResponse {
  success: boolean
  message: string
  data: RAGResponse
}

export interface RAGQueryRequest {
  query: string
  top_k?: number
}

export async function queryRAG(
  payload: RAGQueryRequest,
): Promise<RAGResponse> {
  const response = await authenticatedFetch('/rag/query', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: payload.query,
      top_k: payload.top_k ?? 5,
    }),
  })

  if (!response.ok) {
    throw await parseApiError(
      response,
      'Unable to get an answer from the AI assistant.',
    )
  }

  const result = (await response.json()) as RAGAPIResponse

  if (!result.success || !result.data) {
    throw new Error(
      result.message || 'The AI assistant could not generate an answer.',
    )
  }

  return result.data
}

export type RAGStreamEvent =
  | { type: 'sources'; sources: RAGSource[] }
  | { type: 'token'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

export interface RAGStreamHandlers {
  onSources: (sources: RAGSource[]) => void
  onToken: (token: string) => void
}

function isStreamEvent(value: unknown): value is RAGStreamEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string'
  )
}

/**
 * Ask a question and receive the answer as a stream.
 *
 * The backend sends the retrieved sources first, then the answer token by
 * token. Resolves when the stream finishes; rejects on errors. Aborting the
 * signal rejects with an AbortError.
 */
export async function streamRAG(
  payload: RAGQueryRequest & { signal?: AbortSignal },
  handlers: RAGStreamHandlers,
): Promise<void> {
  const response = await authenticatedFetch('/rag/query/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: payload.query,
      top_k: payload.top_k ?? 5,
    }),
    signal: payload.signal,
  })

  if (!response.ok) {
    throw await parseApiError(
      response,
      'Unable to get an answer from the AI assistant.',
    )
  }

  if (!response.body) {
    throw new Error('The server did not return a response stream.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  const dispatch = (events: unknown[]) => {
    for (const event of events) {
      if (!isStreamEvent(event)) {
        continue
      }

      if (event.type === 'sources') {
        handlers.onSources(event.sources)
      } else if (event.type === 'token') {
        handlers.onToken(event.content)
      } else if (event.type === 'error') {
        throw new Error(event.message || 'The assistant failed to answer.')
      } else if (event.type === 'done') {
        finished = true
      }
    }
  }

  while (true) {
    const { done, value } = await reader.read()

    if (done) {
      break
    }

    buffer += decoder.decode(value, { stream: true })

    const parsed = parseSSE(buffer)
    buffer = parsed.rest
    dispatch(parsed.events)
  }

  // Flush anything left in the buffer when the stream closes.
  dispatch(parseSSE(`${buffer}\n\n`).events)

  if (!finished) {
    throw new Error('The connection closed before the answer was complete.')
  }
}
