import { describe, expect, it } from 'vitest'
import { applyAction, createItem, emptyState, evaluate } from './urgency'
import { assignedItems, followUpStage } from './followUps'

const at = (hour: number, minute = 0) => new Date(2026, 9, 7, hour, minute)

describe('assigned follow-ups', () => {
  it('stays dormant until three quarters of the wait has passed', () => {
    const item = {
      ...createItem({ kind: 'today', text: 'Waiting on legal', now: at(8), id: 'x' }),
      assignedAt: at(8).toISOString(),
      followUpAt: at(12).toISOString(),
    }
    expect(followUpStage(item, at(10, 59))).toBe('hidden')
    expect(followUpStage(item, at(11))).toBe('soon')
    expect(evaluate({ ...emptyState(), items: [item] }, at(11)).strip.secondaryLine).toBe(
      'Follow up soon: Waiting on legal',
    )
  })

  it('replaces the strip when due, without making a nudge', () => {
    const active = createItem({ kind: 'today', text: 'My top task', now: at(8), id: 'active', rank: 0 })
    const assigned = {
      ...createItem({ kind: 'loose', text: 'Vendor answer', now: at(8), id: 'assigned', rank: 1 }),
      assignedAt: at(8).toISOString(),
      followUpAt: at(10).toISOString(),
    }
    const ev = evaluate({ ...emptyState(), items: [active, assigned] }, at(10))
    expect(ev.strip.line).toBe('Follow up: Vendor answer')
    expect(ev.strip.followUpId).toBe('assigned')
    expect(ev.strip.followUpDue).toBe(true)
    expect(ev.strip.focusId).toBeUndefined()
    expect(ev.modal).toBeNull()
  })

  it('assigns a task, removes it from active Today, and can bring it back', () => {
    const item = createItem({ kind: 'today', text: 'Send for review', now: at(8), id: 'x' })
    const assigned = applyAction(
      { ...emptyState(), items: [item] },
      { type: 'assign', id: 'x', followUpAt: at(12).toISOString() },
      at(8),
    )
    expect(assignedItems(assigned.items).map((entry) => entry.id)).toEqual(['x'])
    expect(evaluate(assigned, at(9)).strip.todayCount).toBe(0)
    expect(evaluate(assigned, at(9)).modal).toBeNull()
    const active = applyAction(assigned, { type: 'unassign', id: 'x' }, at(9))
    expect(assignedItems(active.items)).toEqual([])
    expect(evaluate(active, at(9)).strip.todayCount).toBe(1)
  })

  it('resets the clock when a follow-up is scheduled again', () => {
    const item = createItem({ kind: 'loose', text: 'Agency response', now: at(8), id: 'x' })
    const first = applyAction(
      { ...emptyState(), items: [item] },
      { type: 'assign', id: 'x', followUpAt: at(12).toISOString() },
      at(8),
    )
    const again = applyAction(first, { type: 'assign', id: 'x', followUpAt: at(14).toISOString() }, at(10))
    expect(again.items[0].assignedAt).toBe(at(10).toISOString())
    expect(followUpStage(again.items[0], at(12, 59))).toBe('hidden')
    expect(followUpStage(again.items[0], at(13))).toBe('soon')
  })
})
