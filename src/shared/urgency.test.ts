import { describe, expect, it } from 'vitest'
import { addDays, dayKey, endOfWorkday } from './time'
import type { Item, PersistedState } from './types'
import {
  applyAction,
  canCollapse,
  createItem,
  emptyState,
  evaluate,
  isMorningPending,
  itemStatus,
  nudgeMessage,
  openFromToast,
  recordNudge,
  repeatGapMs,
  resolveSnooze,
  sampleState,
} from './urgency'

function at(y: number, m: number, d: number, h = 0, min = 0): Date {
  return new Date(y, m - 1, d, h, min, 0, 0)
}

function state(items: Item[], extra: Partial<PersistedState> = {}): PersistedState {
  return { ...emptyState(), ...extra, items }
}

function todayItem(now: Date, cutoff: Date, extra: Partial<Item> = {}): Item {
  return {
    ...createItem({ kind: 'today', text: 'Send the estimate', now, cutoff: cutoff.toISOString(), id: 'today' }),
    ...extra,
    id: extra.id ?? 'today',
  }
}

describe('strip', () => {
  const now = at(2026, 10, 7, 11, 0)

  it('names a short fuse that is inside a day and keeps the Today count separate', () => {
    const items = [
      todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Send the estimate' }),
      todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Book the walkthrough' }),
      createItem({
        kind: 'short-fuse',
        text: 'File the payroll correction',
        now,
        dueAt: at(2026, 10, 7, 18).toISOString(),
        consequence: 'people get paid late',
        id: 'fuse',
      }),
    ]
    const strip = evaluate(state(items), now).strip
    expect(strip.todayCount).toBe(2)
    expect(strip.line).toBe('File the payroll correction is due inside a day.')
    expect(strip.hotFuse).toBe(true)
    expect(itemStatus(items[2], now)).not.toContain('people get paid late')
  })

  it('says overdue in plain words and ignores done items', () => {
    const done = todayItem(now, at(2026, 10, 7, 18), { doneAt: now.toISOString(), text: 'Already sent' })
    const fuse = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now,
      dueAt: at(2026, 10, 6, 18).toISOString(),
      id: 'fuse',
    })
    const strip = evaluate(state([done, fuse]), now).strip
    expect(strip.todayCount).toBe(0)
    expect(strip.line).toBe('Payroll is overdue.')
  })

  it('shows a rolled Today item when nothing is closer', () => {
    const item = todayItem(now, at(2026, 10, 7, 18), { rolledDays: 2, text: 'Send the estimate' })
    const strip = evaluate(state([item]), now).strip
    expect(strip.line).toBe('Send the estimate · rolled 2 days')
    expect(itemStatus(item, now)).toBe('by 6pm · rolled 2 days')
  })
})

describe('today', () => {
  it('stays quiet before the late part of the day', () => {
    const now = at(2026, 10, 7, 11, 0)
    const item = todayItem(now, at(2026, 10, 7, 18))
    expect(evaluate(state([item]), now).modal).toBeNull()
  })

  it('shakes in the late part of the day', () => {
    const now = at(2026, 10, 7, 15, 30)
    const item = todayItem(now, at(2026, 10, 7, 18))
    const modal = evaluate(state([item]), now).modal
    expect(modal?.reason).toBe('today-late')
    expect(modal?.intensity).toBe('shake')
  })

  it('does not move a Today item that is past cutoff', () => {
    const now = at(2026, 10, 7, 18, 5)
    const item = todayItem(now, at(2026, 10, 7, 18), { rolledDays: 1 })
    const before = item.cutoff
    const ev = evaluate(state([item]), now)
    expect(ev.modal?.reason).toBe('today-cutoff')
    expect(item.cutoff).toBe(before)
    expect(ev.strip.line).toContain('rolled 1 day')
  })

  it('rolls only when asked, onto the next workday, and counts the day', () => {
    const now = at(2026, 10, 7, 18, 5)
    const item = todayItem(now, at(2026, 10, 7, 18), { rolledDays: 1 })
    const next = applyAction(state([item]), { type: 'roll', id: 'today' }, now)
    const rolled = next.items[0]
    expect(rolled.rolledDays).toBe(2)
    expect(rolled.cutoff && new Date(rolled.cutoff).getHours()).toBe(18)
    expect(dayKey(new Date(rolled.cutoff!))).toBe(dayKey(addDays(now, 1)))
    expect(evaluate(state([item]), now).modal?.reason).toBe('today-cutoff')
  })

  it('does not roll before the cutoff', () => {
    const now = at(2026, 10, 7, 15, 0)
    const item = todayItem(now, at(2026, 10, 7, 18))
    const next = applyAction(state([item]), { type: 'roll', id: 'today' }, now)
    expect(next.items[0].rolledDays).toBe(0)
  })
})

describe('loose', () => {
  const now = at(2026, 10, 7, 16, 0)

  it('waits a few days, then taps once, quietly', () => {
    const young = createItem({ kind: 'loose', text: 'Young', now, createdAt: addDays(now, -2), id: 'young' })
    const old = createItem({ kind: 'loose', text: 'Batteries', now, createdAt: addDays(now, -3), id: 'old' })
    expect(evaluate(state([young]), now).modal).toBeNull()
    const first = evaluate(state([old]), now)
    expect(first.modal?.reason).toBe('loose-tap')
    expect(first.modal?.intensity).toBe('quiet')
    const recorded = recordNudge(state([old]), first.modal!, now)
    expect(evaluate(recorded, now).modal).toBeNull()
    expect(evaluate({ ...recorded, pendingNudge: undefined }, now).modal).toBeNull()
  })

  it('comes back after a snooze even on the same day', () => {
    const now = at(2026, 10, 7, 10, 0)
    const old = createItem({ kind: 'loose', text: 'Batteries', now, createdAt: addDays(now, -4), id: 'old' })
    const first = evaluate(state([old]), now)
    let next = recordNudge(state([old]), first.modal!, now)
    next = applyAction(next, { type: 'snooze', id: 'old', choice: '10m' }, now)
    expect(evaluate(next, now).modal).toBeNull()
    const later = new Date(now.getTime() + 11 * 60_000)
    expect(evaluate(next, later).modal?.reason).toBe('loose-tap')
  })

  it('asks for a prune once more than about seven are open', () => {
    const loose = (n: number, kept = false): Item => ({
      ...createItem({ kind: 'loose', text: `Loose ${n}`, now, id: `l${n}` }),
      keptAt: kept ? now.toISOString() : undefined,
    })
    const seven = Array.from({ length: 7 }, (_, i) => loose(i))
    expect(evaluate(state(seven), now).modal?.reason).not.toBe('loose-prune')
    const eight = [...seven, loose(7)]
    expect(evaluate(state(eight), now).modal?.reason).toBe('loose-prune')
    const kept = [...seven, loose(7, true)]
    expect(evaluate(state(kept), now).modal?.reason).not.toBe('loose-prune')
  })
})

describe('short fuse', () => {
  it('mentions a mid-range fuse once in the morning and stays quiet after that', () => {
    const now = at(2026, 10, 7, 9, 0)
    const item = createItem({
      kind: 'short-fuse',
      text: 'Contract',
      now,
      dueAt: at(2026, 10, 12, 18).toISOString(),
      id: 'fuse',
    })
    const first = evaluate(state([item]), now)
    expect(first.modal?.reason).toBe('short-fuse-morning')
    expect(first.modal?.intensity).toBe('quiet')
    const recorded = recordNudge(state([item]), first.modal!, now)
    expect(evaluate(recorded, now).modal).toBeNull()
    expect(evaluate({ ...recorded, pendingNudge: undefined }, now).modal).toBeNull()
    const afternoon = at(2026, 10, 7, 14, 0)
    const later = createItem({
      kind: 'short-fuse',
      text: 'Contract',
      now: afternoon,
      dueAt: at(2026, 10, 12, 18).toISOString(),
      id: 'fuse',
    })
    expect(evaluate(state([later]), afternoon).modal).toBeNull()
    const far = createItem({
      kind: 'short-fuse',
      text: 'Far',
      now,
      dueAt: at(2026, 11, 1, 18).toISOString(),
      id: 'far',
    })
    expect(evaluate(state([far]), now).modal).toBeNull()
  })

  it('shakes the morning and the afternoon the day before', () => {
    const item = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now: at(2026, 10, 7, 9),
      dueAt: at(2026, 10, 8, 18).toISOString(),
      consequence: 'people get paid late',
      id: 'fuse',
    })
    const morning = at(2026, 10, 7, 9, 30)
    const morningPlan = evaluate(state([item]), morning)
    expect(morningPlan.modal?.reason).toBe('short-fuse-day-before')
    expect(morningPlan.modal?.intensity).toBe('shake')
    const afterMorning = recordNudge(state([item]), morningPlan.modal!, morning)
    expect(evaluate(afterMorning, morning).modal).toBeNull()
    const answered = { ...afterMorning, pendingNudge: undefined }
    expect(evaluate(answered, morning).modal).toBeNull()

    const afternoon = at(2026, 10, 7, 14, 0)
    expect(evaluate(answered, afternoon).modal?.slot).toContain('afternoon')
    const evening = at(2026, 10, 7, 19, 0)
    expect(evaluate(answered, evening).modal).toBeNull()
  })

  it('behaves like Today on the due day and shows the consequence', () => {
    const item = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now: at(2026, 10, 7, 9),
      dueAt: at(2026, 10, 7, 18).toISOString(),
      consequence: 'people get paid late',
      id: 'fuse',
    })
    expect(evaluate(state([item]), at(2026, 10, 7, 10)).modal).toBeNull()
    const late = evaluate(state([item]), at(2026, 10, 7, 15, 30))
    expect(late.modal?.reason).toBe('short-fuse-due-today')
    const message = nudgeMessage(item, 'short-fuse-due-today', 0, at(2026, 10, 7, 15, 30))
    expect(message.headline).toBe('Due today.')
    expect(message.detail).toBe('If this slips: people get paid late')

    const past = evaluate(state([item]), at(2026, 10, 7, 18, 30))
    expect(past.modal?.reason).toBe('short-fuse-cutoff')
  })

  it('keeps shaking when overdue, including through meeting mute', () => {
    const now = at(2026, 10, 7, 10)
    const item = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now,
      dueAt: at(2026, 10, 6, 18).toISOString(),
      consequence: 'people get paid late',
      id: 'fuse',
    })
    const muted = evaluate(state([item], { meetingMute: true }), now)
    expect(muted.modal?.reason).toBe('overdue-short-fuse')
    expect(muted.modal?.intensity).toBe('shake')
    expect(muted.strip.alert).toBe(false)
    expect(nudgeMessage(item, 'overdue-short-fuse', 0, now).detail).toContain('people get paid late')
  })

  it('lets meeting mute turn a due-day shake into a red strip', () => {
    const item = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now: at(2026, 10, 7, 9),
      dueAt: at(2026, 10, 7, 18).toISOString(),
      id: 'fuse',
    })
    const ev = evaluate(state([item], { meetingMute: true }), at(2026, 10, 7, 18, 30))
    expect(ev.modal).toBeNull()
    expect(ev.strip.alert).toBe(true)
  })
})

describe('meeting mute and escalation copy', () => {
  it('turns a Today shake into a red strip', () => {
    const now = at(2026, 10, 7, 16)
    const item = todayItem(now, at(2026, 10, 7, 18))
    const ev = evaluate(state([item], { meetingMute: true }), now)
    expect(ev.modal).toBeNull()
    expect(ev.strip.alert).toBe(true)
    expect(ev.strip.meetingMute).toBe(true)
  })

  it('holds a quiet loose pop-up until the meeting ends, without a red strip', () => {
    const now = at(2026, 10, 7, 16)
    const old = createItem({ kind: 'loose', text: 'Batteries', now, createdAt: addDays(now, -5), id: 'old' })
    const muted = evaluate(state([old], { meetingMute: true }), now)
    expect(muted.modal).toBeNull()
    expect(muted.strip.alert).toBe(false)
    const after = evaluate(state([old]), now)
    expect(after.modal?.intensity).toBe('quiet')
    expect(after.modal?.delivery).toBe('toast')
  })

  it('sends two ordinary pop-ups before the full nudge', () => {
    const start = at(2026, 10, 7, 15, 30)
    let current = state([todayItem(start, at(2026, 10, 7, 18))])
    const gap = repeatGapMs('today-late', 0, {})

    const first = evaluate(current, start).modal!
    expect(first.delivery).toBe('toast')
    current = recordNudge(current, first, start)
    expect(current.pendingNudge).toBeUndefined()
    expect(evaluate(current, new Date(start.getTime() + gap - 1_000)).modal).toBeNull()

    const t2 = new Date(start.getTime() + gap)
    const second = evaluate(current, t2).modal!
    expect(second.delivery).toBe('toast')
    current = recordNudge(current, second, t2)

    const t3 = new Date(t2.getTime() + gap)
    const third = evaluate(current, t3).modal!
    expect(third.delivery).toBe('modal')
    expect(third.intensity).toBe('shake')
    current = recordNudge(current, third, t3)
    expect(current.pendingNudge?.reason).toBe('today-late')

    current = applyAction(current, { type: 'snooze', id: 'today', choice: '10m' }, t3)
    const t4 = new Date(t3.getTime() + 11 * 60_000)
    expect(evaluate(current, t4).modal?.delivery).toBe('modal')

    const tomorrow = at(2026, 10, 8, 15, 30)
    const fresh = { ...current, items: current.items.map((item) => ({ ...item, cutoff: at(2026, 10, 8, 18).toISOString() })) }
    expect(evaluate(fresh, tomorrow).modal?.delivery).toBe('toast')
  })

  it('opens a clicked pop-up as a quiet panel, not a shake', () => {
    const now = at(2026, 10, 7, 15, 30)
    const opened = openFromToast(state([todayItem(now, at(2026, 10, 7, 18))]), 'today-late', 'today', now)
    expect(opened.pendingNudge?.intensity).toBe('quiet')
    expect(opened.pendingNudge?.itemId).toBe('today')
  })

  it('gets shorter and blunter after repeated snoozes', () => {
    const now = at(2026, 10, 7, 10)
    const ten = (already: number) => resolveSnooze('10m', already, now).getTime() - now.getTime()
    expect(ten(0)).toBe(10 * 60_000)
    expect(ten(1)).toBe(10 * 60_000)
    expect(ten(2)).toBe(5 * 60_000)
    expect(ten(4)).toBe(2.5 * 60_000)

    expect(resolveSnooze('tomorrow-morning', 0, now).getTime()).toBe(at(2026, 10, 8, 8, 30).getTime())
    expect(resolveSnooze('tomorrow-morning', 2, now).getTime() - now.getTime()).toBe(2 * 60 * 60_000)
    expect(resolveSnooze('after-lunch', 0, now).getTime()).toBe(at(2026, 10, 7, 13, 15).getTime())
    expect(resolveSnooze('after-lunch', 0, at(2026, 10, 7, 14)).getTime() - at(2026, 10, 7, 14).getTime()).toBe(90 * 60_000)

    const item = todayItem(now, at(2026, 10, 7, 18))
    expect(nudgeMessage(item, 'today-late', 0, now).snoozeLine).toBeUndefined()
    expect(nudgeMessage(item, 'today-late', 2, now).snoozeLine).toBe('Snoozed 2 times today.')
    expect(nudgeMessage(item, 'today-late', 4, now).headline).toBe("This is the one you're avoiding.")
    expect(nudgeMessage(item, 'today-late', 4, now).snoozeLine).toBe('Enough parking this.')
  })

  it('compresses timers when the debug flag asks', () => {
    const now = at(2026, 10, 7, 10)
    const ms = resolveSnooze('10m', 0, now, { compressTime: true }).getTime() - now.getTime()
    expect(ms).toBe(10_000)
    expect(repeatGapMs('today-late', 0, { compressTime: true })).toBe(45_000)
    const early = at(2026, 10, 7, 9)
    const item = todayItem(early, at(2026, 10, 7, 18))
    expect(evaluate(state([item]), early).modal).toBeNull()
    expect(evaluate(state([item]), early, { forceWindows: true }).modal?.reason).toBe('today-late')
  })
})

describe('objectives', () => {
  function objective(now: Date, extra: Partial<Item> = {}): Item {
    return {
      ...createItem({
        kind: 'objective',
        text: 'Close the Q3 write-up',
        now,
        createdAt: addDays(now, -8),
        targetDate: endOfWorkday(addDays(now, 12)).toISOString(),
        id: 'obj',
      }),
      ...extra,
      id: 'obj',
    }
  }

  it('asks once a week and escalates after ignored check-ins', () => {
    const now = at(2026, 10, 7, 9)
    const fresh = objective(now, { lastCheckInAt: addDays(now, -6).toISOString(), nextStep: 'Draft risks' })
    expect(evaluate(state([fresh]), now).modal).toBeNull()

    let current = state([objective(now)])
    let ev = evaluate(current, now)
    expect(ev.modal?.reason).toBe('objective-weekly')
    expect(ev.modal?.intensity).toBe('quiet')
    expect(ev.modal?.delivery).toBe('toast')
    expect(nudgeMessage(current.items[0], 'objective-weekly', 0, now).headline).toBe('What is the next physical piece?')

    current = recordNudge(current, ev.modal!, now)
    expect(current.items[0].ignoredCheckIns).toBe(0)
    expect(evaluate(current, at(2026, 10, 7, 16)).modal).toBeNull()

    const day2 = at(2026, 10, 8, 9)
    ev = evaluate(current, day2)
    expect(ev.modal?.reason).toBe('objective-weekly')
    current = recordNudge(current, ev.modal!, day2)
    expect(current.items[0].ignoredCheckIns).toBe(1)

    const day3 = at(2026, 10, 9, 9)
    current = recordNudge(current, evaluate(current, day3).modal!, day3)
    expect(current.items[0].ignoredCheckIns).toBe(2)

    const later = new Date(day3.getTime() + 60 * 60_000)
    ev = evaluate(current, later)
    expect(ev.modal?.reason).toBe('objective-escalated')
    expect(ev.modal?.intensity).toBe('shake')
    expect(nudgeMessage(current.items[0], 'objective-escalated', 0, later).headline).toBe('No next step. This is fiction.')
  })

  it('can spawn the next step onto Today and resets the check-in', () => {
    const now = at(2026, 10, 7, 9)
    const item = objective(now, { nextStep: 'Draft the risks section', ignoredCheckIns: 2 })
    let current = state([item])
    const ev = evaluate(current, now)
    expect(ev.modal?.reason).toBe('objective-escalated')
    current = recordNudge(current, ev.modal!, now)
    current = applyAction(current, { type: 'spawn-today', id: 'obj', text: 'Draft the risks section' }, now)
    expect(current.pendingNudge).toBeUndefined()
    expect(current.items[0].ignoredCheckIns).toBe(0)
    expect(current.items[0].lastCheckInAt).toBe(now.toISOString())
    const spawned = current.items.find((entry) => entry.kind === 'today')
    expect(spawned?.text).toBe('Draft the risks section')
    expect(spawned?.sourceObjectiveId).toBe('obj')
    expect(evaluate(current, now).modal?.reason).not.toBe('objective-escalated')
  })
})

describe('morning and collapse', () => {
  const now = at(2026, 10, 7, 8, 30)

  it('opens the list once each morning until it is acknowledged', () => {
    expect(isMorningPending(emptyState(), now)).toBe(true)
    const acked = applyAction(emptyState(), { type: 'ack-morning' }, now)
    expect(isMorningPending(acked, now)).toBe(false)
    expect(isMorningPending(acked, addDays(now, 1))).toBe(true)
  })

  it('refuses to collapse during a morning look or an open nudge', () => {
    expect(canCollapse(emptyState(), now)).toBe(false)
    const acked = applyAction(emptyState(), { type: 'ack-morning' }, now)
    expect(canCollapse(acked, now)).toBe(true)
    const pending = {
      ...acked,
      pendingNudge: { reason: 'today-late' as const, intensity: 'shake' as const, itemId: 'today', firedAt: now.toISOString() },
    }
    expect(canCollapse(pending, now)).toBe(false)
    expect(canCollapse({ ...pending, meetingMute: true }, now)).toBe(true)
  })
})

describe('sample day', () => {
  it('builds a list the strip can talk about', () => {
    const now = at(2026, 10, 7, 12, 40)
    const sample = sampleState(now)
    const kinds = new Set(sample.items.map((item) => item.kind))
    expect(kinds).toEqual(new Set(['today', 'loose', 'short-fuse', 'objective']))
    const ev = evaluate(sample, now, { forceWindows: true })
    expect(ev.strip.todayCount).toBe(2)
    expect(ev.strip.line).toContain('due inside a day')
    expect(ev.modal?.reason).toBe('short-fuse-due-today')
    expect(sample.items.find((item) => item.kind === 'short-fuse')?.consequence).toBe('people get paid late')
  })
})
