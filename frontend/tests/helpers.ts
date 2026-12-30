import { vi } from 'vitest'

const encoder = new TextEncoder()

export function sse(event: object): string {
  return `data: ${JSON.stringify(event)}\n\n`
}

export const SOURCE_A = {
  chunk_id: 'c1',
  document_id: 'd1',
  content: 'The final model got an October MAE of 109.25.',
  score: 0.684,
  filename: 'report.pdf',
  page_number: 9,
  chunk_index: 18,
}

export const SOURCE_B = {
  chunk_id: 'c2',
  document_id: 'd1',
  content: 'Table 7. October 2025 holdout metrics.',
  score: 0.661,
  filename: 'report.pdf',
  page_number: 6,
  chunk_index: 11,
}

/** A response that sends the given text chunks and then closes. */
export function streamResponse(chunks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

/** A response that sends the first chunks and then never finishes until aborted. */
export function hangingResponse(
  chunks: string[],
  signal: AbortSignal | null | undefined,
): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }

      signal?.addEventListener('abort', () => {
        controller.error(new DOMException('Aborted', 'AbortError'))
      })
    },
  })

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

export function mockFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(String(input), init ?? {})),
  )

  vi.stubGlobal('fetch', fn)
  return fn
}
