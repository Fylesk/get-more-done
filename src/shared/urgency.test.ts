import { describe, expect, it } from 'vitest'
import { addDays, dayKey, defaultTodayCutoff, endOfWorkday } from './time'
import type { Item, PersistedState } from './types'
import {
  applyAction,
  alignOpenDeadlines,
  canCollapse,
  createItem,
  emptyState,
  evaluate,
  groupOpen,
  isMorningPending,
  itemStatus,
  normalizeState,
  nudgeMessage,
  openFromToast,
  orderedOpen,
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

  it('names the first task in order, and still marks a hot fuse', () => {
    const items = [
      todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Send the estimate', rank: 0 }),
      todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Book the walkthrough', rank: 1 }),
      createItem({
        kind: 'short-fuse',
        text: 'File the payroll correction',
        now,
        dueAt: at(2026, 10, 7, 18).toISOString(),
        consequence: 'people get paid late',
        id: 'fuse',
        rank: 2,
      }),
    ]
    const strip = evaluate(state(items), now).strip
    expect(strip.todayCount).toBe(3)
    expect(strip.line).toBe('Send the estimate')
    expect(strip.focusId).toBe('a')
    expect(strip.hotFuse).toBe(true)
    expect(itemStatus(items[2], now)).not.toContain('people get paid late')
  })

  it('shows the top Today task ahead of a Tomorrow task', () => {
    const items = [
      todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Send the estimate', rank: 1 }),
      createItem({
        kind: 'short-fuse',
        text: 'File the payroll correction',
        now,
        dueAt: at(2026, 10, 7, 18).toISOString(),
        id: 'fuse',
        rank: 0,
      }),
    ]
    const strip = evaluate(state(items), now).strip
    expect(strip.line).toBe('Send the estimate')
    expect(strip.focusWhen).toBe('18:00')
    expect(strip.focusId).toBe('a')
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
    expect(strip.todayCount).toBe(1)
    expect(strip.line).toBe('Payroll')
    expect(strip.focusWhen).toBe('late 18:00')
    expect(strip.focusId).toBe('fuse')
  })

  it('shows a rolled Today item when nothing is closer', () => {
    const item = todayItem(now, at(2026, 10, 7, 18), { rolledDays: 2, text: 'Send the estimate' })
    const strip = evaluate(state([item]), now).strip
    expect(strip.line).toBe('Send the estimate')
    expect(strip.focusWhen).toBe('18:00')
    expect(strip.focusId).toBe('today')
    expect(strip.secondaryLine).toBe('Rolled 2 days. Same task.')
    expect(itemStatus(item, now)).toBe('by 6pm · rolled 2 days')
  })

  it('drops the focus when the strip is only saying Today is clear', () => {
    const done = applyAction(state([todayItem(now, at(2026, 10, 7, 18))]), { type: 'done', id: 'today' }, now)
    const strip = evaluate(done, now).strip
    expect(strip.line).toBe('Nothing on Today.')
    expect(strip.focusId).toBeUndefined()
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
    expect(ev.strip.line).toBe('Send the estimate')
    expect(ev.strip.focusWhen).toBe('18:00')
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

  it('changes a Today cutoff when asked, and keeps the day', () => {
    const now = at(2026, 10, 7, 11, 0)
    const item = todayItem(now, at(2026, 10, 7, 18))
    const next = applyAction(state([item]), { type: 'set-cutoff', id: 'today', at: at(2026, 10, 7, 16, 30).toISOString() }, now)
    const cutoff = new Date(next.items[0].cutoff!)
    expect(cutoff.getHours()).toBe(16)
    expect(cutoff.getMinutes()).toBe(30)
    expect(dayKey(cutoff)).toBe(dayKey(now))
    expect(itemStatus(next.items[0], now)).toBe('by 4:30pm')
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
    expect(ev.strip.todayCount).toBe(6)
    expect(ev.strip.focusId).toBe(sample.items[0].id)
    expect(ev.strip.line).toBe('Send the revised estimate')
    expect(ev.strip.hotFuse).toBe(true)
    expect(ev.modal?.reason).toBe('short-fuse-due-today')
    expect(sample.items.find((item) => item.kind === 'short-fuse')?.consequence).toBe('people get paid late')
  })
})

describe('order', () => {
  const now = at(2026, 10, 7, 16, 0)

  it('puts a new line on top, and that line is the strip', () => {
    const first = todayItem(now, at(2026, 10, 7, 18), { id: 'first', text: 'First', rank: 0 })
    const added = applyAction(state([first]), { type: 'add', kind: 'today', text: 'Just added' }, now)
    const top = added.items.find((item) => item.text === 'Just added')
    expect(top?.rank).toBeLessThan(first.rank)
    expect(evaluate(added, now).strip.focusId).toBe(top?.id)
    expect(evaluate(added, now).strip.line).toBe('Just added')
  })

  it('drags the top task down and the strip follows', () => {
    const a = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Alpha', rank: 0 })
    const b = todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Beta', rank: 1 })
    const c = todayItem(now, at(2026, 10, 7, 18), { id: 'c', text: 'Gamma', rank: 2 })
    const moved = applyAction(state([a, b, c]), { type: 'reorder', id: 'a', toIndex: 2 }, now)
    expect(orderedOpen(moved.items).map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(evaluate(moved, now).strip.focusId).toBe('b')
    const back = applyAction(moved, { type: 'reorder', id: 'a', toIndex: 0 }, now)
    expect(orderedOpen(back.items).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(evaluate(back, now).strip.focusId).toBe('a')
  })

  it('clamps a drop past either end', () => {
    const a = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Alpha', rank: 0 })
    const b = todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Beta', rank: 1 })
    const same = applyAction(state([a, b]), { type: 'reorder', id: 'a', toIndex: -4 }, now)
    expect(orderedOpen(same.items).map((item) => item.id)).toEqual(['a', 'b'])
    const last = applyAction(state([a, b]), { type: 'reorder', id: 'a', toIndex: 99 }, now)
    expect(orderedOpen(last.items).map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('keeps a kind tab in its own order, apart from All', () => {
    const a = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Alpha', rank: 0, sectionRank: 0 })
    const b = todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Beta', rank: 2, sectionRank: 1 })
    const loose = createItem({ kind: 'loose', text: 'Loose one', now, id: 'l', rank: 1, sectionRank: 0 })
    const moved = applyAction(state([a, b, loose]), { type: 'reorder', id: 'b', toIndex: 0, scope: 'today' }, now)
    expect(groupOpen(moved.items).today.map((item) => item.id)).toEqual(['b', 'a'])
    expect(orderedOpen(moved.items).map((item) => item.id)).toEqual(['a', 'l', 'b'])
    expect(evaluate(moved, now).strip.focusId).toBe('b')
    const all = applyAction(moved, { type: 'reorder', id: 'l', toIndex: 0 }, now)
    expect(orderedOpen(all.items).map((item) => item.id)).toEqual(['l', 'a', 'b'])
    expect(groupOpen(all.items).today.map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('puts a new task on top of its own kind tab too', () => {
    const a = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Alpha', rank: 0, sectionRank: 0 })
    const added = applyAction(state([a]), { type: 'add', kind: 'today', text: 'Fresh' }, now)
    expect(groupOpen(added.items).today[0].text).toBe('Fresh')
  })

  it('seeds each kind order from the old single order', () => {
    const raw = {
      version: 1,
      items: [
        { id: 'x', kind: 'today', text: 'Second today', createdAt: now.toISOString(), rank: 2 },
        { id: 'y', kind: 'loose', text: 'Loose', createdAt: now.toISOString(), rank: 1 },
        { id: 'z', kind: 'today', text: 'First today', createdAt: now.toISOString(), rank: 0 },
      ],
    }
    const loaded = normalizeState(raw)
    expect(groupOpen(loaded.items).today.map((item) => item.id)).toEqual(['z', 'x'])
    expect(loaded.items.every((item) => Number.isFinite(item.sectionRank))).toBe(true)
  })

  it('keeps a fuse from taking the strip when it is not first', () => {
    const fuse = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now,
      dueAt: at(2026, 10, 6, 18).toISOString(),
      id: 'fuse',
      rank: 1,
    })
    const task = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'Alpha', rank: 0 })
    const strip = evaluate(state([fuse, task]), now).strip
    expect(strip.focusId).toBe('a')
    expect(strip.line).toBe('Alpha')
    expect(strip.hotFuse).toBe(true)
  })
})

describe('day ledger', () => {
  const now = at(2026, 10, 7, 16, 0)

  it('counts a finish, and not a snooze or an add', () => {
    const item = todayItem(now, at(2026, 10, 7, 18))
    const added = applyAction(state([item]), { type: 'add', kind: 'loose', text: 'Buy tape' }, now)
    expect(added.dayLedger).toBeUndefined()
    const parked = applyAction(state([item]), { type: 'snooze', id: 'today', choice: '10m' }, now)
    expect(parked.dayLedger).toBeUndefined()
    expect(parked.flash).toBeUndefined()
    const done = applyAction(state([item]), { type: 'done', id: 'today' }, now)
    expect(done.dayLedger).toMatchObject({ finished: 1, rolled: 0, nudgeFinished: 0 })
    expect(done.flash?.text).toBe('Today is empty. You finished it.')
    expect(evaluate(done, now).strip.line).toBe('Nothing on Today.')
    expect(evaluate(done, now).strip.todayCount).toBe(0)
  })

  it('does not call the strip clear when a fuse is still hot', () => {
    const item = todayItem(now, at(2026, 10, 7, 18))
    const fuse = createItem({
      kind: 'short-fuse',
      text: 'Payroll',
      now,
      dueAt: at(2026, 10, 7, 18).toISOString(),
      id: 'fuse',
    })
    const done = applyAction(state([item, fuse]), { type: 'done', id: 'today' }, now)
    const strip = evaluate(done, now).strip
    expect(strip.todayCount).toBe(1)
    expect(strip.hotFuse).toBe(true)
    expect(strip.line).toBe('Payroll')
    expect(strip.focusWhen).toBe('18:00')
  })

  it('names a rolled day in the clear line, and treats roll as a cost', () => {
    const first = todayItem(now, at(2026, 10, 7, 18), { id: 'a', text: 'One' })
    const second = todayItem(now, at(2026, 10, 7, 18), { id: 'b', text: 'Two' })
    const rolled = applyAction(state([first, second]), { type: 'roll', id: 'a' }, at(2026, 10, 7, 18, 5))
    expect(rolled.dayLedger?.rolled).toBe(1)
    expect(rolled.flash).toBeUndefined()
    const one = applyAction(rolled, { type: 'done', id: 'a' }, at(2026, 10, 7, 18, 6))
    expect(one.flash).toBeUndefined()
    const done = applyAction(one, { type: 'done', id: 'b' }, at(2026, 10, 7, 18, 7))
    expect(done.flash?.text).toBe('Today is empty. You still rolled 1 earlier.')
    expect(done.dayLedger).toMatchObject({ finished: 2, rolled: 1 })
  })

  it('answers a nudge with done, and stays quiet on snooze', () => {
    const item = todayItem(now, at(2026, 10, 7, 18), { snoozesToday: 2, snoozeDay: dayKey(now) })
    const pending = {
      ...state([item]),
      pendingNudge: {
        reason: 'today-late' as const,
        intensity: 'shake' as const,
        itemId: 'today',
        firedAt: now.toISOString(),
      },
    }
    const snoozed = applyAction(pending, { type: 'snooze', id: 'today', choice: '1h' }, now)
    expect(snoozed.flash).toBeUndefined()
    expect(snoozed.dayLedger?.nudgeFinished ?? 0).toBe(0)
    const done = applyAction(pending, { type: 'done', id: 'today' }, now)
    expect(done.dayLedger?.nudgeFinished).toBe(1)
    expect(done.flash?.text).toBe('Today is empty. You finished it.')
  })

  it('says finally when a nudged item was parked and Today is not empty', () => {
    const nudged = todayItem(now, at(2026, 10, 7, 18), { id: 'hot', snoozesToday: 2, snoozeDay: dayKey(now) })
    const other = todayItem(now, at(2026, 10, 7, 18), { id: 'other', text: 'Still here' })
    const pending = {
      ...state([nudged, other]),
      pendingNudge: {
        reason: 'today-late' as const,
        intensity: 'shake' as const,
        itemId: 'hot',
        firedAt: now.toISOString(),
      },
    }
    const done = applyAction(pending, { type: 'done', id: 'hot' }, now)
    expect(done.flash?.text).toBe('Done. Finally.')
    const plain = todayItem(now, at(2026, 10, 7, 18), { id: 'hot' })
    const quiet = applyAction(
      {
        ...state([plain, other]),
        pendingNudge: {
          reason: 'today-late' as const,
          intensity: 'quiet' as const,
          itemId: 'hot',
          firedAt: now.toISOString(),
        },
      },
      { type: 'done', id: 'hot' },
      now,
    )
    expect(quiet.flash?.text).toBe("Done. That's the right answer.")
  })

  it('undoes a same-day finish and drops the clear line', () => {
    const item = todayItem(now, at(2026, 10, 7, 18))
    const done = applyAction(state([item]), { type: 'done', id: 'today' }, now)
    const undone = applyAction(done, { type: 'undo-done', id: 'today' }, now)
    expect(undone.dayLedger?.finished).toBe(0)
    expect(undone.flash).toBeUndefined()
    expect(evaluate(undone, now).strip.line).not.toBe('Nothing on Today.')
  })

  it('resets the ledger on the next calendar day', () => {
    const item = todayItem(now, at(2026, 10, 7, 18))
    const later = todayItem(addDays(now, 1), at(2026, 10, 8, 18), { id: 'next', text: 'Tomorrow' })
    const done = applyAction(state([item, later]), { type: 'done', id: 'today' }, now)
    const next = applyAction(done, { type: 'done', id: 'next' }, addDays(now, 1))
    expect(next.dayLedger).toMatchObject({ day: dayKey(addDays(now, 1)), finished: 1, rolled: 0 })
  })

  it('flashes a loose cut only when the pile was over 7, and never for keep', () => {
    const loose = Array.from({ length: 8 }, (_, index) =>
      createItem({ kind: 'loose', text: `Loose ${index}`, now, createdAt: addDays(now, -4), id: `l${index}` }),
    )
    const cut = applyAction(state(loose), { type: 'delete', id: 'l0' }, now)
    expect(cut.dayLedger?.cutLoose).toBe(1)
    expect(cut.flash?.text).toBe('Pile is back under 7.')
    const still = applyAction(state(loose), { type: 'make-today', id: 'l0' }, now)
    expect(still.dayLedger?.cutLoose).toBe(1)
    const nine = [
      ...loose,
      createItem({ kind: 'loose', text: 'Loose extra', now, createdAt: addDays(now, -4), id: 'lx' }),
    ]
    const over = applyAction(state(nine), { type: 'delete', id: 'lx' }, now)
    expect(over.flash?.text).toBe('Cut. Still 8 loose.')
    const kept = applyAction(state(loose), { type: 'keep', id: 'l0' }, now)
    expect(kept.dayLedger).toBeUndefined()
    expect(kept.flash).toBeUndefined()
  })

  it('lands a next step on Today and ignores a check-in that stays on the objective', () => {
    const objective = createItem({
      kind: 'objective',
      text: 'Close the write-up',
      now,
      targetDate: at(2026, 10, 20, 18).toISOString(),
      nextStep: 'Draft the risks',
      id: 'obj',
    })
    const saved = applyAction(state([objective]), { type: 'check-in', id: 'obj', text: 'Draft the risks' }, now)
    expect(saved.dayLedger).toBeUndefined()
    expect(saved.flash).toBeUndefined()
    const spawned = applyAction(state([objective]), { type: 'spawn-today', id: 'obj' }, now)
    expect(spawned.dayLedger?.stepsOnToday).toBe(1)
    expect(spawned.flash?.text).toBe('Next piece is on Today.')
    expect(spawned.items.some((item) => item.kind === 'today' && item.text === 'Draft the risks')).toBe(true)
  })

  it('moves a task to another kind and fills the date that kind needs', () => {
    const now = at(2026, 10, 7, 11, 0)
    const today = todayItem(now, at(2026, 10, 7, 16, 30))
    const loose = applyAction(state([today]), { type: 'set-kind', id: 'today', kind: 'loose' }, now)
    expect(loose.items[0].kind).toBe('loose')
    expect(loose.items[0].cutoff).toBeUndefined()
    expect(loose.dayLedger?.cutLoose).toBeUndefined()

    const fuse = applyAction(state([today]), { type: 'set-kind', id: 'today', kind: 'short-fuse' }, now)
    expect(fuse.items[0].kind).toBe('short-fuse')
    expect(fuse.items[0].dueAt).toBe(endOfWorkday(at(2026, 10, 8)).toISOString())
    expect(fuse.items[0].cutoff).toBeUndefined()

    const objective = createItem({
      kind: 'objective',
      text: 'Ship it',
      now,
      targetDate: at(2026, 10, 21, 18).toISOString(),
      nextStep: 'Write the note',
      id: 'obj',
      sectionRank: 4,
    })
    const back = applyAction(state([objective, today]), { type: 'set-kind', id: 'obj', kind: 'today' }, now)
    const moved = back.items.find((item) => item.id === 'obj')
    expect(moved?.kind).toBe('today')
    expect(moved?.cutoff).toBe(defaultTodayCutoff(now).toISOString())
    expect(moved?.targetDate).toBeUndefined()
    expect(moved?.sectionRank).toBeLessThan(today.sectionRank)
    expect(applyAction(state([today]), { type: 'set-kind', id: 'today', kind: 'today' }, now).items[0]).toEqual(today)

    const done = applyAction(state([{ ...today, doneAt: now.toISOString() }]), { type: 'set-kind', id: 'today', kind: 'loose' }, now)
    expect(done.items[0].kind).toBe('today')
  })

  it('counts a loose task as cut when it leaves the pile', () => {
    const now = at(2026, 10, 7, 16, 0)
    const item = createItem({ kind: 'loose', text: 'Batteries', now, id: 'old' })
    const next = applyAction(state([item]), { type: 'set-kind', id: 'old', kind: 'objective' }, now)
    expect(next.items[0].kind).toBe('objective')
    expect(next.items[0].targetDate).toBe(endOfWorkday(addDays(now, 14)).toISOString())
    expect(next.dayLedger?.cutLoose).toBe(1)
  })
})

describe('tomorrow', () => {
  const friday = at(2026, 10, 9, 11, 0)

  it('moves a task due today into Today and a later deadline into Tomorrow', () => {
    const later = createItem({
      kind: 'today',
      text: 'Monday item',
      now: friday,
      id: 'later',
      cutoff: endOfWorkday(at(2026, 10, 12, 11, 0)).toISOString(),
    })
    const dueToday = createItem({
      kind: 'short-fuse',
      text: 'Due now',
      now: friday,
      id: 'due',
      dueAt: endOfWorkday(friday).toISOString(),
    })
    const next = alignOpenDeadlines(state([later, dueToday]), friday)
    expect(next.items.find((item) => item.id === 'later')?.kind).toBe('short-fuse')
    expect(next.items.find((item) => item.id === 'due')?.kind).toBe('today')
  })

  it('pushes Today to the next weekday when weekends are skipped', () => {
    const item = todayItem(friday, endOfWorkday(friday))
    const next = applyAction(state([item], { businessDays: true }), { type: 'push-tomorrow', id: item.id }, friday)
    const moved = next.items[0]
    expect(moved.kind).toBe('short-fuse')
    expect(dayKey(new Date(moved.dueAt!))).toBe('2026-10-12')
  })

  it('pushes Today to the next calendar day when weekends count', () => {
    const item = todayItem(friday, endOfWorkday(friday))
    const next = applyAction(state([item], { businessDays: false }), { type: 'push-tomorrow', id: item.id }, friday)
    expect(dayKey(new Date(next.items[0].dueAt!))).toBe('2026-10-10')
  })

  it('saves a new name and follows the deadline', () => {
    const item = todayItem(friday, endOfWorkday(friday))
    const next = applyAction(
      state([item]),
      { type: 'edit-item', id: item.id, text: 'Renamed', kind: 'today', deadline: endOfWorkday(at(2026, 10, 12, 11, 0)).toISOString() },
      friday,
    )
    expect(next.items[0].text).toBe('Renamed')
    expect(next.items[0].kind).toBe('short-fuse')
  })
})
