import { describe, expect, it } from 'vitest'
import { DONE_LINES, pickDoneLine } from './doneLines'

describe('done lines', () => {
  it('keeps a short library, including the house lines', () => {
    expect(DONE_LINES.length).toBeGreaterThanOrEqual(12)
    expect(new Set(DONE_LINES).size).toBe(DONE_LINES.length)
    expect(DONE_LINES).toContain('well fucking done')
    expect(DONE_LINES).toContain('finally, eh')
    for (const line of DONE_LINES) expect(line.length).toBeLessThanOrEqual(24)
  })

  it('picks from the library', () => {
    expect(pickDoneLine(() => 0)).toBe(DONE_LINES[0])
    expect(pickDoneLine(() => 0.999)).toBe(DONE_LINES[DONE_LINES.length - 1])
  })
})
