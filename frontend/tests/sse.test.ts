import { describe, expect, it } from 'vitest'
import { parseSSE } from '../src/services/sse'

describe('parseSSE', () => {
  it('parses complete events and keeps the incomplete tail', () => {
    const result = parseSSE(
      'data: {"type":"token","content":"Hi"}\n\ndata: {"type":"tok',
    )

    expect(result.events).toEqual([{ type: 'token', content: 'Hi' }])
    expect(result.rest).toBe('data: {"type":"tok')
  })

  it('handles CRLF line endings', () => {
    const result = parseSSE('data: {"type":"done"}\r\n\r\n')

    expect(result.events).toEqual([{ type: 'done' }])
    expect(result.rest).toBe('')
  })

  it('ignores malformed events and comment lines', () => {
    const result = parseSSE(
      ': keep-alive\n\ndata: not-json\n\ndata: {"type":"done"}\n\n',
    )

    expect(result.events).toEqual([{ type: 'done' }])
  })

  it('works when a chunk boundary splits an event', () => {
    const first = parseSSE('data: {"type":"token",')
    const second = parseSSE(`${first.rest}"content":"x"}\n\n`)

    expect(first.events).toEqual([])
    expect(second.events).toEqual([{ type: 'token', content: 'x' }])
  })
})
