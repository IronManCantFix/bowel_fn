import { describe, it, expect } from 'vitest'
import { appendTrafficPoint, formatBytes, formatRate } from './format'

describe('traffic ring buffer and formatters', () => {
  it('caps traffic history at 90 samples preserving order', () => {
    let list: { down: number; up: number; ts: number }[] = []
    for (let i = 1; i <= 105; i++) {
      list = appendTrafficPoint(list, { down: i * 10, up: i, ts: i })
    }
    expect(list).toHaveLength(90)
    expect(list[0].down).toBe(160)
    expect(list[89].down).toBe(1050)
  })

  it('formats byte rates and totals cleanly', () => {
    expect(formatRate(0)).toBe('0 B/s')
    expect(formatRate(1536)).toBe('1.5 KB/s')
    expect(formatBytes(1073741824)).toBe('1.00 GB')
  })
})
