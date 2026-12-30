export interface ParsedSSE {
  events: unknown[]
  /** Incomplete trailing data that must be kept for the next chunk. */
  rest: string
}

/**
 * Parse Server-Sent Events out of a text buffer.
 *
 * Complete events end with a blank line. Whatever follows the last blank
 * line is returned as `rest` so it can be prepended to the next chunk.
 */
export function parseSSE(buffer: string): ParsedSSE {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  const events: unknown[] = []

  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')

    if (!data) {
      continue
    }

    try {
      events.push(JSON.parse(data))
    } catch {
      // Ignore malformed events instead of breaking the whole stream.
    }
  }

  return { events, rest }
}
