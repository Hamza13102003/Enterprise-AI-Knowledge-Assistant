import { describe, expect, it } from 'vitest'
import { parseBlocks } from '../src/utils/parseBlocks'

describe('parseBlocks', () => {
  it('joins wrapped lines into one paragraph', () => {
    expect(parseBlocks('first line\nsecond line')).toEqual([
      { type: 'p', text: 'first line second line' },
    ])
  })

  it('groups bullet and numbered lists', () => {
    const blocks = parseBlocks('Metrics:\n- MAE\n- RMSE\n\n1. one\n2. two')

    expect(blocks).toEqual([
      { type: 'p', text: 'Metrics:' },
      { type: 'ul', items: ['MAE', 'RMSE'] },
      { type: 'ol', items: ['one', 'two'] },
    ])
  })

  it('turns markdown headings into heading blocks', () => {
    expect(parseBlocks('## Results\ntext')).toEqual([
      { type: 'h', text: 'Results' },
      { type: 'p', text: 'text' },
    ])
  })
})
