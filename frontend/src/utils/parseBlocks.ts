export type Block =
  | { type: 'p'; text: string }
  | { type: 'h'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }

/** Split an answer into paragraphs, headings and lists. */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'p', text: paragraph.join(' ') })
      paragraph = []
    }
  }

  const flushList = () => {
    if (list) {
      blocks.push(list)
      list = null
    }
  }

  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = line.trim()

    if (!trimmed) {
      flushParagraph()
      flushList()
      continue
    }

    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed)
    const bullet = /^[-*•]\s+(.*)$/.exec(trimmed)
    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed)

    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'h', text: heading[1] })
    } else if (bullet || numbered) {
      flushParagraph()
      const type = bullet ? 'ul' : 'ol'
      const content = (bullet ?? numbered)![1]

      if (!list || list.type !== type) {
        flushList()
        list = { type, items: [] }
      }

      list.items.push(content)
    } else {
      flushList()
      paragraph.push(trimmed)
    }
  }

  flushParagraph()
  flushList()

  return blocks
}
