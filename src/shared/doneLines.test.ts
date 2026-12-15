import { describe, expect, it } from 'vitest'
import { DONE_LINES, pickDoneLine } from './doneLines'

describe('done lines', () => {
  it('keeps a short library, including the house lines', () => {
    const today = DONE_LINES.today
    expect(today.length).toBeGreaterThanOrEqual(6)
    expect(new Set(today).size).toBe(today.length)
    expect(today).toContain('well fucking done')
    expect(today).toContain('finally, eh')
    for (const lines of Object.values(DONE_LINES)) {
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(28)
    }
    expect(DONE_LINES.objective[0].length).toBeGreaterThan(DONE_LINES.today[0].length)
  })

  it('picks from the library', () => {
    expect(pickDoneLine(() => 0)).toBe(DONE_LINES.today[0])
    expect(pickDoneLine('objective', () => 0.999)).toBe(DONE_LINES.objective[DONE_LINES.objective.length - 1])
  })
})
