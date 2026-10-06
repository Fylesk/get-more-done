import { describe, expect, it } from 'vitest'
import { emptyState } from './urgency'
import {
  createRecurringTemplate,
  materializeRecurring,
  occursOn,
  validateRecurringDraft,
} from './recurring'
import type { RecurringDraft, RecurringTemplate } from './types'

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min)
const daily: RecurringDraft = {
  text: 'Daily numbers',
  pattern: { type: 'daily', weekdaysOnly: false },
  startDate: '2026-10-01',
  createMode: 'start-of-day',
  createTime: '00:00',
  deadlineTime: '18:00',
  skipIfOpen: false,
}
function template(draft: RecurringDraft = daily): RecurringTemplate {
  return createRecurringTemplate(draft, at(2026, 10, 1), () => 'repeat')!
}

describe('recurrence schedules', () => {
  it('runs daily or only on weekdays', () => {
    expect(occursOn(template(), at(2026, 10, 3))).toBe(true) // Saturday
    expect(occursOn(template({ ...daily, pattern: { type: 'daily', weekdaysOnly: true } }), at(2026, 10, 3))).toBe(false)
    expect(occursOn(template({ ...daily, pattern: { type: 'daily', weekdaysOnly: true } }), at(2026, 10, 5))).toBe(true)
  })

  it('runs on selected weekdays', () => {
    const mondayWednesday = template({ ...daily, pattern: { type: 'weekly', weekdays: [1, 3] } })
    expect(occursOn(mondayWednesday, at(2026, 10, 5))).toBe(true)
    expect(occursOn(mondayWednesday, at(2026, 10, 6))).toBe(false)
    expect(occursOn(mondayWednesday, at(2026, 10, 7))).toBe(true)
  })

  it('supports an exact monthly day or the last day of a shorter month', () => {
    const exact31 = template({ ...daily, pattern: { type: 'monthly', day: 31, useLastDay: false } })
    const clamp31 = template({ ...daily, pattern: { type: 'monthly', day: 31, useLastDay: true } })
    expect(occursOn(exact31, at(2027, 2, 28))).toBe(false)
    expect(occursOn(clamp31, at(2027, 2, 28))).toBe(true)
    expect(occursOn(exact31, at(2026, 10, 31))).toBe(true)
  })

  it('supports every N days from the start date and optional end date', () => {
    const every3 = template({ ...daily, pattern: { type: 'interval', everyDays: 3 }, endDate: '2026-10-08' })
    expect(occursOn(every3, at(2026, 10, 1))).toBe(true)
    expect(occursOn(every3, at(2026, 10, 4))).toBe(true)
    expect(occursOn(every3, at(2026, 10, 5))).toBe(false)
    expect(occursOn(every3, at(2026, 10, 10))).toBe(false)
  })

  it('honors a specific creation time and a fixed same-day deadline', () => {
    const timed = template({ ...daily, createMode: 'time', createTime: '09:30', deadlineTime: '17:15' })
    const state = { ...emptyState(), recurring: [timed] }
    expect(materializeRecurring(state, at(2026, 10, 7, 9, 29))).toBe(state)
    const made = materializeRecurring(state, at(2026, 10, 7, 9, 30), () => 'occurrence')
    expect(made.items).toHaveLength(1)
    expect(made.items[0]).toMatchObject({
      id: 'occurrence',
      text: 'Daily numbers',
      sourceRecurringId: 'repeat',
      recurrenceKey: 'repeat:2026-10-07',
    })
    expect(new Date(made.items[0].cutoff!).getHours()).toBe(17)
    expect(new Date(made.items[0].cutoff!).getMinutes()).toBe(15)
  })

  it('creates at most once per date, even after a restart', () => {
    const state = { ...emptyState(), recurring: [template()] }
    const first = materializeRecurring(state, at(2026, 10, 7, 12), () => 'one')
    expect(materializeRecurring(first, at(2026, 10, 7, 14), () => 'two')).toBe(first)
  })

  it('does not create an immediately overdue occurrence when the template is new', () => {
    const late = createRecurringTemplate(daily, at(2026, 10, 7, 20), () => 'late')!
    const state = { ...emptyState(), recurring: [late] }
    expect(materializeRecurring(state, at(2026, 10, 7, 20, 1))).toBe(state)
    expect(materializeRecurring(state, at(2026, 10, 8, 8), () => 'tomorrow').items).toHaveLength(1)
  })

  it('can wait for the previous occurrence to close', () => {
    const repeat = template({ ...daily, skipIfOpen: true })
    const state = { ...emptyState(), recurring: [repeat] }
    const first = materializeRecurring(state, at(2026, 10, 7, 12), () => 'one')
    expect(materializeRecurring(first, at(2026, 10, 8, 12), () => 'two').items).toHaveLength(1)
    first.items[0].doneAt = at(2026, 10, 7, 13).toISOString()
    expect(materializeRecurring(first, at(2026, 10, 8, 12), () => 'two').items).toHaveLength(2)
  })

  it('rejects invalid schedules and creation after the deadline', () => {
    expect(validateRecurringDraft({ ...daily, createMode: 'time', createTime: '19:00' })).toContain('deadline')
    expect(validateRecurringDraft({ ...daily, pattern: { type: 'weekly', weekdays: [] } })).toContain('weekday')
    expect(validateRecurringDraft({ ...daily, pattern: { type: 'interval', everyDays: 1 } })).toContain('2–365')
  })
})
