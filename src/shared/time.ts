export const WORKDAY_END_HOUR = 18
export const LATE_DAY_HOUR = 15
export const LUNCH_HOUR = 13
export const LUNCH_MINUTE = 15
export const MORNING_HOUR = 8
export const MORNING_MINUTE = 30

export function atLocal(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0)
}

export function startOfLocalDay(day: Date): Date {
  return atLocal(day, 0, 0)
}

export function addDays(day: Date, days: number): Date {
  const next = new Date(day.getTime())
  next.setDate(next.getDate() + days)
  return next
}

export function isWeekend(day: Date): boolean {
  const weekday = day.getDay()
  return weekday === 0 || weekday === 6
}

/** The day Tomorrow means. Business days skip Saturday and Sunday. */
export function nextOpenDay(now: Date, businessDays: boolean): Date {
  let next = addDays(startOfLocalDay(now), 1)
  if (!businessDays) return next
  while (isWeekend(next)) next = addDays(next, 1)
  return next
}

export function dayKey(day: Date): string {
  const y = day.getFullYear()
  const m = String(day.getMonth() + 1).padStart(2, '0')
  const d = String(day.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Calendar days from `from` to `to` in local time. Negative when `to` is earlier. */
export function calendarDaysFrom(from: Date, to: Date): number {
  const a = startOfLocalDay(from).getTime()
  const b = startOfLocalDay(to).getTime()
  return Math.round((b - a) / 86_400_000)
}

export function endOfWorkday(day: Date): Date {
  return atLocal(day, WORKDAY_END_HOUR, 0)
}

export function defaultTodayCutoff(now: Date): Date {
  const six = endOfWorkday(now)
  if (now.getTime() < six.getTime() - 30 * 60_000) return six
  const ten = atLocal(now, 22, 0)
  if (now.getTime() < ten.getTime() - 15 * 60_000) return ten
  return endOfWorkday(addDays(now, 1))
}

/** A cutoff later today, so a sample list stays "due today" even in the evening. */
export function sampleCutoff(now: Date): Date {
  const six = endOfWorkday(now)
  if (six.getTime() - now.getTime() > 30 * 60_000) return six
  const plus = new Date(now.getTime() + 2 * 60 * 60_000)
  if (calendarDaysFrom(now, plus) === 0) return plus
  return new Date(now.getTime() + 20 * 60_000)
}

export function formatClock(day: Date): string {
  const h = day.getHours()
  const m = day.getMinutes()
  const suffix = h >= 12 ? 'pm' : 'am'
  const hr = h % 12 || 12
  if (m === 0) return `${hr}${suffix}`
  return `${hr}:${String(m).padStart(2, '0')}${suffix}`
}

export function formatDue(due: Date, now: Date): string {
  const days = calendarDaysFrom(now, due)
  if (days < 0) {
    const n = -days
    return n === 1 ? '1 day overdue' : `${n} days overdue`
  }
  if (days === 0) return now.getTime() >= due.getTime() ? 'past due' : `today ${formatClock(due)}`
  if (days === 1) return `tomorrow ${formatClock(due)}`
  if (days <= 14) return `in ${days} days`
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${due.getDate()} ${months[due.getMonth()]}`
}

export function dateInputValue(day: Date): string {
  return dayKey(day)
}

export function timeInputValue(day: Date): string {
  return `${String(day.getHours()).padStart(2, '0')}:${String(day.getMinutes()).padStart(2, '0')}`
}

export function fromDateAndTime(date: string, time: string): Date | null {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (time || '00:00').split(':').map(Number)
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null
  const value = new Date(y, m - 1, d, hh, mm, 0, 0)
  if (Number.isNaN(value.getTime())) return null
  return value
}

export function formatWait(until: Date, now: Date): string {
  const ms = until.getTime() - now.getTime()
  const mins = Math.round(ms / 60_000)
  if (mins < 1) {
    const secs = Math.max(1, Math.round(ms / 1000))
    return `back in ${secs}s`
  }
  if (mins < 60) return `back in ${mins} min`
  if (calendarDaysFrom(now, until) === 0) return `back at ${formatClock(until)}`
  if (calendarDaysFrom(now, until) === 1 && until.getHours() < 12) return `back ${formatClock(until)} tomorrow`
  return `back ${formatClock(until)}`
}
