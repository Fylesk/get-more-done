import type { Item, PersistedState, RecurrencePattern, RecurringDraft, RecurringTemplate } from './types'
import { calendarDaysFrom, dayKey } from './time'

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function minutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

function localDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0)
  return Number.isFinite(date.getTime()) ? date : null
}

export function validateRecurringDraft(draft: RecurringDraft): string | null {
  if (!draft.text.trim()) return 'Type the task first.'
  const start = localDate(draft.startDate)
  if (!start) return 'Pick a start date.'
  if (draft.endDate) {
    const end = localDate(draft.endDate)
    if (!end || end < start) return 'The end date must be after the start date.'
  }
  const create = draft.createMode === 'start-of-day' ? 0 : minutes(draft.createTime)
  const deadline = minutes(draft.deadlineTime)
  if (create === null) return 'Pick a valid creation time.'
  if (deadline === null) return 'Pick a valid deadline.'
  if (deadline <= create) return 'The same-day deadline must be later than creation.'
  if (draft.pattern.type === 'weekly' && draft.pattern.weekdays.length === 0) return 'Pick at least one weekday.'
  if (draft.pattern.type === 'monthly' && (draft.pattern.day < 1 || draft.pattern.day > 31)) return 'Day of month must be 1–31.'
  if (draft.pattern.type === 'interval' && (draft.pattern.everyDays < 2 || draft.pattern.everyDays > 365)) {
    return 'The interval must be 2–365 days.'
  }
  return null
}

export function createRecurringTemplate(
  draft: RecurringDraft,
  now: Date,
  idFactory: () => string = () => crypto.randomUUID(),
): RecurringTemplate | null {
  if (validateRecurringDraft(draft)) return null
  return {
    ...draft,
    text: draft.text.trim().slice(0, 180),
    pattern: normalizePattern(draft.pattern),
    id: idFactory(),
    createdAt: now.toISOString(),
    paused: false,
  }
}

function normalizePattern(pattern: RecurrencePattern): RecurrencePattern {
  if (pattern.type === 'weekly') return { ...pattern, weekdays: [...new Set(pattern.weekdays)].sort() }
  return pattern
}

function lastDay(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function occursOn(template: RecurringTemplate, day: Date): boolean {
  if (template.paused) return false
  const start = localDate(template.startDate)
  if (!start || calendarDaysFrom(start, day) < 0) return false
  if (template.endDate) {
    const end = localDate(template.endDate)
    if (!end || calendarDaysFrom(day, end) < 0) return false
  }
  const weekday = day.getDay()
  switch (template.pattern.type) {
    case 'daily':
      return !template.pattern.weekdaysOnly || (weekday >= 1 && weekday <= 5)
    case 'weekly':
      return template.pattern.weekdays.includes(weekday)
    case 'monthly': {
      const max = lastDay(day.getFullYear(), day.getMonth())
      const target = template.pattern.useLastDay ? Math.min(template.pattern.day, max) : template.pattern.day
      return day.getDate() === target && (template.pattern.useLastDay || template.pattern.day <= max)
    }
    case 'interval':
      return calendarDaysFrom(start, day) % template.pattern.everyDays === 0
  }
}

export function creationReached(template: RecurringTemplate, now: Date): boolean {
  if (!occursOn(template, now)) return false
  const at = template.createMode === 'start-of-day' ? 0 : (minutes(template.createTime) ?? Number.POSITIVE_INFINITY)
  if (now.getHours() * 60 + now.getMinutes() < at) return false
  const created = new Date(template.createdAt)
  const deadline = atMinutes(now, template.deadlineTime)
  // A template made after today's deadline starts with its next scheduled date, not an instant overdue task.
  if (dayKey(created) === dayKey(now) && created.getTime() > deadline.getTime()) return false
  return true
}

function atMinutes(day: Date, value: string): Date {
  const total = minutes(value) ?? 0
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(total / 60), total % 60, 0, 0)
}

export function describeRecurrence(template: RecurringTemplate): string {
  const pattern = template.pattern
  let schedule = 'daily'
  if (pattern.type === 'daily' && pattern.weekdaysOnly) schedule = 'weekdays'
  if (pattern.type === 'weekly') schedule = pattern.weekdays.map((day) => WEEKDAY_LABELS[day]).join(', ')
  if (pattern.type === 'monthly') schedule = `day ${pattern.day}${pattern.useLastDay ? ' (or last day)' : ''}`
  if (pattern.type === 'interval') schedule = `every ${pattern.everyDays} days`
  const created = template.createMode === 'start-of-day' ? 'start of day' : template.createTime
  return `${schedule} · create ${created} · due ${template.deadlineTime}`
}

export function materializeRecurring(
  state: PersistedState,
  now: Date,
  idFactory: () => string = () => crypto.randomUUID(),
): PersistedState {
  const day = dayKey(now)
  const candidates = state.recurring.filter((template) => creationReached(template, now))
  const generated: Item[] = []
  for (const template of candidates) {
    const key = `${template.id}:${day}`
    if (state.items.some((item) => item.recurrenceKey === key)) continue
    if (
      template.skipIfOpen &&
      state.items.some((item) => item.sourceRecurringId === template.id && !item.doneAt)
    ) {
      continue
    }
    generated.push({
      id: idFactory(),
      kind: 'today',
      text: template.text,
      createdAt: now.toISOString(),
      cutoff: atMinutes(now, template.deadlineTime).toISOString(),
      rolledDays: 0,
      ignoredCheckIns: 0,
      snoozeCount: 0,
      snoozesToday: 0,
      nudgesToday: 0,
      firedSlots: [],
      rank: 0,
      sectionRank: 0,
      sourceRecurringId: template.id,
      recurrenceKey: key,
    })
  }
  if (generated.length === 0) return state
  const openRanks = state.items.filter((item) => !item.doneAt).map((item) => item.rank)
  const todayRanks = state.items.filter((item) => !item.doneAt && item.kind === 'today').map((item) => item.sectionRank)
  const firstRank = (openRanks.length ? Math.min(...openRanks) : 0) - generated.length
  const firstToday = (todayRanks.length ? Math.min(...todayRanks) : 0) - generated.length
  const ranked = generated.map((item, index) => ({ ...item, rank: firstRank + index, sectionRank: firstToday + index }))
  return { ...state, items: [...state.items, ...ranked] }
}

export function normalizeRecurring(raw: unknown): RecurringTemplate | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<RecurringTemplate>
  if (typeof value.id !== 'string' || typeof value.text !== 'string' || typeof value.createdAt !== 'string') return null
  if (!value.pattern || typeof value.pattern !== 'object') return null
  const draft: RecurringDraft = {
    text: value.text,
    pattern: value.pattern,
    startDate: value.startDate ?? '',
    endDate: value.endDate,
    createMode: value.createMode === 'time' ? 'time' : 'start-of-day',
    createTime: value.createTime ?? '00:00',
    deadlineTime: value.deadlineTime ?? '18:00',
    skipIfOpen: value.skipIfOpen === true,
  }
  if (validateRecurringDraft(draft)) return null
  return { ...draft, pattern: normalizePattern(draft.pattern), id: value.id, createdAt: value.createdAt, paused: value.paused === true }
}
