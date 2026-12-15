import type {
  DataAction,
  DayLedger,
  Evaluation,
  FlashNote,
  Item,
  Kind,
  ModalPlan,
  NudgeMessage,
  NudgePresentation,
  NudgeReason,
  PersistedState,
  RuleOptions,
  SnoozeChoice,
  SnoozeOption,
  StripModel,
} from './types'
import {
  addDays,
  atLocal,
  calendarDaysFrom,
  dayKey,
  defaultTodayCutoff,
  endOfWorkday,
  formatClock,
  formatDue,
  formatWait,
  isWeekend,
  LUNCH_HOUR,
  LUNCH_MINUTE,
  MORNING_HOUR,
  MORNING_MINUTE,
  nextOpenDay,
  sampleCutoff,
} from './time'
import { KINDS } from './types'
import { isAssigned, nextFollowUps } from './followUps'
import { createRecurringTemplate, normalizeRecurring } from './recurring'

/** Pure rules for what gets nagged, and how hard. No Electron, no DOM. */

export const LOOSE_SIT_DAYS = 3
export const LOOSE_PRUNE_AFTER = 7
export const OBJECTIVE_POKE_DAYS = 7
export const OBJECTIVE_IGNORES_BEFORE_SHAKE = 2
export const TEXT_LIMIT = 180

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

export function ruleOptionsFromDebug(debug: boolean): RuleOptions {
  if (!debug) return {}
  return { forceWindows: true, compressTime: true }
}

export function emptyState(): PersistedState {
  return {
    version: 1,
    items: [],
    meetingMute: false,
    autostart: true,
    autoMute: true,
    businessDays: true,
    theme: 'dark',
    pruneSnoozes: 0,
    recurring: [],
  }
}

export function openItems(items: Item[]): Item[] {
  return items.filter((item) => !item.doneAt && !isAssigned(item))
}

export function loosePile(items: Item[]): Item[] {
  return openItems(items).filter((item) => item.kind === 'loose' && !item.keptAt)
}

export function isSnoozed(item: Item, now: Date): boolean {
  return !!item.snoozeUntil && new Date(item.snoozeUntil).getTime() > now.getTime()
}

export function urgencyScore(item: Item, now: Date): number {
  if (item.doneAt) return -1
  if (item.kind === 'short-fuse' && item.dueAt) {
    const due = new Date(item.dueAt).getTime()
    const ms = due - now.getTime()
    if (ms <= 0) return 10_000 + Math.min(1_000, Math.floor((now.getTime() - due) / DAY_MS) * 50)
    if (ms <= DAY_MS) return 5_000 - ms / 100_000
    return 2_500 - calendarDaysFrom(now, new Date(item.dueAt)) * 10
  }
  if (item.kind === 'today') {
    let score = 2_000 + item.rolledDays * 15
    if (item.cutoff && now.getTime() >= new Date(item.cutoff).getTime()) score += 3_000
    return score
  }
  if (item.kind === 'objective') {
    let score = 500 + item.ignoredCheckIns * 100
    if (item.targetDate) {
      const days = calendarDaysFrom(now, new Date(item.targetDate))
      score += days < 0 ? 400 : Math.max(0, 200 - days)
    }
    return score
  }
  return 100 + calendarDaysFrom(new Date(item.createdAt), now)
}

export function hottestItem(items: Item[], now: Date): Item | null {
  let best: Item | null = null
  let bestScore = -1
  for (const item of openItems(items)) {
    const score = urgencyScore(item, now)
    if (score > bestScore) {
      best = item
      bestScore = score
    }
  }
  return best
}

function shortFuseTiming(item: Item, now: Date): 'overdue' | 'inside-24h' | 'later' | null {
  if (item.kind !== 'short-fuse' || !item.dueAt || item.doneAt) return null
  const ms = new Date(item.dueAt).getTime() - now.getTime()
  if (ms <= 0) return 'overdue'
  if (ms <= DAY_MS) return 'inside-24h'
  return 'later'
}

function focusInstant(item: Item): string | undefined {
  if (item.kind === 'today') return item.cutoff
  if (item.kind === 'short-fuse' || item.kind === 'loose') return item.dueAt
  return item.targetDate
}

function stripAside(item: Item, now: Date): string | undefined {
  const snoozes = item.snoozeDay === dayKey(now) ? item.snoozesToday : 0
  if (snoozes >= 4) return 'Parked four times. Still here.'
  if (snoozes === 3) return 'Snoozed three times today.'
  if (snoozes === 2) return 'Snoozed twice. Still yours.'
  if (snoozes === 1) return 'Snoozed once today.'
  if (item.rolledDays >= 2) return `Rolled ${item.rolledDays} days. Same task.`
  if (item.rolledDays === 1) return 'Rolled once. Finish it.'
  const iso = focusInstant(item)
  if (!iso) return undefined
  const due = new Date(iso)
  if (!Number.isFinite(due.getTime())) return undefined
  if (calendarDaysFrom(now, due) < 0 || due.getTime() < now.getTime()) return 'Past the deadline.'
  return undefined
}

function clockLabel(iso: string | undefined, now: Date): string | undefined {
  if (!iso) return undefined
  const due = new Date(iso)
  if (!Number.isFinite(due.getTime())) return undefined
  const clock = `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`
  const days = calendarDaysFrom(now, due)
  if (days < 0) return `late ${clock}`
  if (days === 0) return clock
  if (days === 1) return `tom ${clock}`
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][due.getDay()]
  return `${weekday} ${clock}`
}

export function buildStrip(state: PersistedState, now: Date, alert = false): StripModel {
  const todayCount = openItems(state.items).length
  const fuses = openItems(state.items).filter((item) => item.kind === 'short-fuse')
  const overdue = fuses
    .filter((item) => shortFuseTiming(item, now) === 'overdue')
    .sort((a, b) => urgencyScore(b, now) - urgencyScore(a, now))
  const inside = fuses
    .filter((item) => shortFuseTiming(item, now) === 'inside-24h')
    .sort((a, b) => urgencyScore(b, now) - urgencyScore(a, now))
  const hotFuse = overdue.length > 0 || inside.length > 0

  const top = KINDS.map((kind) => groupOpen(state.items)[kind][0]).find((item) => item !== undefined)
  const followUps = nextFollowUps(state.items, now)
  let line = 'Nothing that can hurt you today.'
  let focusId: string | undefined
  let focusWhen = top ? clockLabel(focusInstant(top), now) : undefined
  if (top) {
    focusId = top.id
    line = top.text
  }

  const finishedToday = state.dayLedger?.day === dayKey(now) ? state.dayLedger.finished : 0
  if (!top && !alert && finishedToday > 0) line = 'Nothing on Today.'
  const followUpId = followUps.due?.id
  const secondaryLine = top ? stripAside(top, now) : undefined

  return {
    todayCount,
    line,
    focusId,
    secondaryLine,
    followUpId,
    followUpDue: !!followUps.due,
    alert,
    meetingMute: state.meetingMute,
    muteNote: state.meetingMute && state.muteSource === 'auto' ? state.muteNote : undefined,
    hotFuse,
    focusKind: top?.kind,
    focusWhen,
  }
}

export function isLateDay(now: Date, opts: RuleOptions): boolean {
  if (opts.forceWindows) return true
  return now.getHours() >= 15
}

function dayBeforePhase(now: Date, opts: RuleOptions): 'morning' | 'afternoon' | null {
  if (opts.forceWindows) return 'afternoon'
  const hour = now.getHours()
  if (hour >= 8 && hour < 13) return 'morning'
  if (hour >= 13 && hour < 18) return 'afternoon'
  return null
}

function inMorningMentionWindow(now: Date, opts: RuleOptions): boolean {
  if (opts.forceWindows) return true
  const hour = now.getHours()
  return hour >= 8 && hour < 12
}

function slotBlocks(item: Item, slot: string | undefined, now: Date): boolean {
  if (!slot || !item.firedSlots.includes(slot)) return false
  if (item.snoozeUntil) {
    const until = new Date(item.snoozeUntil).getTime()
    const last = item.lastNudgeAt ? new Date(item.lastNudgeAt).getTime() : 0
    if (now.getTime() >= until && last < until) return false
  }
  return true
}

export function repeatGapMs(reason: NudgeReason, snoozesToday: number, opts: RuleOptions): number {
  const cutoff =
    reason === 'today-cutoff' || reason === 'short-fuse-cutoff' || reason === 'overdue-short-fuse'
  let ms = cutoff ? 12 * 60_000 : 45 * 60_000
  if (snoozesToday >= 4) ms = cutoff ? 4 * 60_000 : 8 * 60_000
  else if (snoozesToday >= 2) ms = cutoff ? 6 * 60_000 : 20 * 60_000
  if (opts.compressTime) return Math.max(3_000, Math.round(ms / 60))
  return ms
}

function coolingDown(item: Item, now: Date, gapMs: number): boolean {
  if (isSnoozed(item, now)) return true
  if (!item.lastNudgeAt) return false
  const last = new Date(item.lastNudgeAt).getTime()
  if (item.snoozeUntil) {
    const until = new Date(item.snoozeUntil).getTime()
    if (now.getTime() >= until && last < until) return false
  }
  return now.getTime() - last < gapMs
}

type RawPlan = Omit<ModalPlan, 'delivery'>

function nudgedEarlierToday(item: Item, now: Date): boolean {
  if (!item.lastNudgeAt || dayKey(new Date(item.lastNudgeAt)) !== dayKey(now)) return false
  if (!item.snoozeUntil) return true
  const until = new Date(item.snoozeUntil).getTime()
  const last = new Date(item.lastNudgeAt).getTime()
  return now.getTime() < until || last >= until
}

export function nudgesSoFarToday(item: Item, now: Date): number {
  return item.nudgeDay === dayKey(now) ? item.nudgesToday : 0
}

/** Shake-level nudges arrive as ordinary pop-ups this many times a day before the full nudge. */
export const TOASTS_BEFORE_SHAKE = 2

export function deliveryFor(plan: RawPlan, item: Item | undefined, now: Date): ModalPlan['delivery'] {
  if (!item || plan.reason === 'loose-prune') return 'modal'
  if (plan.intensity === 'quiet') return 'toast'
  return nudgesSoFarToday(item, now) < TOASTS_BEFORE_SHAKE ? 'toast' : 'modal'
}

function planForItem(item: Item, now: Date, opts: RuleOptions): RawPlan | null {
  if (item.doneAt || isSnoozed(item, now)) return null

  if (item.kind === 'short-fuse' && item.dueAt) {
    const due = new Date(item.dueAt)
    const days = calendarDaysFrom(now, due)
    if (now.getTime() >= due.getTime() && days < 0) {
      return { reason: 'overdue-short-fuse', intensity: 'shake', itemId: item.id, priority: 1000 }
    }
    if (now.getTime() >= due.getTime()) {
      const gap = repeatGapMs('short-fuse-cutoff', item.snoozesToday, opts)
      if (coolingDown(item, now, gap)) return null
      return { reason: 'short-fuse-cutoff', intensity: 'shake', itemId: item.id, priority: 930 }
    }
    if (days === 0) {
      if (!isLateDay(now, opts)) return null
      const gap = repeatGapMs('short-fuse-due-today', item.snoozesToday, opts)
      if (coolingDown(item, now, gap)) return null
      return { reason: 'short-fuse-due-today', intensity: 'shake', itemId: item.id, priority: 860 }
    }
    if (days === 1) {
      const phase = dayBeforePhase(now, opts)
      if (!phase) return null
      const slot = `sf-eve:${dayKey(now)}:${phase}`
      if (slotBlocks(item, slot, now)) return null
      return {
        reason: 'short-fuse-day-before',
        intensity: 'shake',
        itemId: item.id,
        slot,
        priority: phase === 'afternoon' ? 720 : 700,
      }
    }
    if (days > 1 && days <= 7 && inMorningMentionWindow(now, opts)) {
      const slot = `sf-mention:${dayKey(now)}`
      if (slotBlocks(item, slot, now)) return null
      return { reason: 'short-fuse-morning', intensity: 'quiet', itemId: item.id, slot, priority: 300 }
    }
    return null
  }

  if (item.kind === 'today' && item.cutoff) {
    const cutoff = new Date(item.cutoff)
    if (now.getTime() >= cutoff.getTime()) {
      const gap = repeatGapMs('today-cutoff', item.snoozesToday, opts)
      if (coolingDown(item, now, gap)) return null
      return { reason: 'today-cutoff', intensity: 'shake', itemId: item.id, priority: 940 }
    }
    if (!isLateDay(now, opts)) return null
    const gap = repeatGapMs('today-late', item.snoozesToday, opts)
    if (coolingDown(item, now, gap)) return null
    return { reason: 'today-late', intensity: 'shake', itemId: item.id, priority: 820 }
  }

  if (item.kind === 'loose') {
    const age = calendarDaysFrom(new Date(item.createdAt), now)
    if (age < LOOSE_SIT_DAYS) return null
    if (nudgedEarlierToday(item, now)) return null
    return { reason: 'loose-tap', intensity: 'quiet', itemId: item.id, priority: 120 }
  }

  if (item.kind === 'objective') {
    const anchor = new Date(item.lastCheckInAt ?? item.createdAt)
    if (calendarDaysFrom(anchor, now) < OBJECTIVE_POKE_DAYS) return null
    if (item.ignoredCheckIns >= OBJECTIVE_IGNORES_BEFORE_SHAKE) {
      const gap = repeatGapMs('objective-escalated', item.snoozesToday, opts)
      if (coolingDown(item, now, gap)) return null
      return { reason: 'objective-escalated', intensity: 'shake', itemId: item.id, priority: 560 }
    }
    if (nudgedEarlierToday(item, now)) return null
    return { reason: 'objective-weekly', intensity: 'quiet', itemId: item.id, priority: 250 }
  }

  return null
}

function prunePlan(state: PersistedState, now: Date): RawPlan | null {
  if (loosePile(state.items).length <= LOOSE_PRUNE_AFTER) return null
  if (state.pruneSnoozeUntil && new Date(state.pruneSnoozeUntil).getTime() > now.getTime()) return null
  return { reason: 'loose-prune', intensity: 'quiet', priority: 180 }
}

export function evaluate(state: PersistedState, now: Date, opts: RuleOptions = {}): Evaluation {
  if (state.pendingNudge) {
    const pending = state.pendingNudge
    const alert =
      pending.intensity === 'shake' && state.meetingMute && pending.reason !== 'overdue-short-fuse'
    return { strip: buildStrip(state, now, alert), modal: null }
  }

  const plans: RawPlan[] = []
  const pruning = loosePile(state.items).length > LOOSE_PRUNE_AFTER
  for (const item of openItems(state.items)) {
    if (pruning && item.kind === 'loose') continue
    const plan = planForItem(item, now, opts)
    if (plan) plans.push(plan)
  }
  const prune = prunePlan(state, now)
  if (prune) plans.push(prune)

  plans.sort((a, b) => b.priority - a.priority || scorePlan(state, b, now) - scorePlan(state, a, now))
  const top = plans[0]
  if (!top) return { strip: buildStrip(state, now, false), modal: null }
  const item = top.itemId ? state.items.find((entry) => entry.id === top.itemId) : undefined
  const best: ModalPlan = { ...top, delivery: deliveryFor(top, item, now) }
  if (state.meetingMute && best.reason !== 'overdue-short-fuse') {
    if (best.intensity === 'shake') return { strip: buildStrip(state, now, true), modal: null }
    if (best.delivery === 'toast') return { strip: buildStrip(state, now, false), modal: null }
  }
  return { strip: buildStrip(state, now, false), modal: best }
}

function scorePlan(state: PersistedState, plan: RawPlan, now: Date): number {
  if (!plan.itemId) return 0
  const item = state.items.find((entry) => entry.id === plan.itemId)
  return item ? urgencyScore(item, now) : 0
}

export function nudgeMessage(item: Item | null, reason: NudgeReason, snoozesToday: number, now: Date): NudgeMessage {
  let headline = 'Still open.'
  let detail: string | undefined

  switch (reason) {
    case 'overdue-short-fuse':
      headline = 'Overdue.'
      break
    case 'today-cutoff':
    case 'short-fuse-cutoff':
      headline = 'Past the cutoff. Finish it or roll it.'
      break
    case 'short-fuse-day-before':
      headline = 'Due tomorrow.'
      break
    case 'short-fuse-due-today':
      headline = 'Due today.'
      break
    case 'short-fuse-morning':
      headline = 'Coming up.'
      break
    case 'today-late':
      headline = 'Still on today.'
      break
    case 'loose-tap':
      headline = item ? `${sitLabel(item, now)} It's small. It's still yours.` : 'This has been sitting.'
      break
    case 'loose-prune':
      headline = 'Too many loose tasks.'
      detail = 'Pick one for today, delete it, or keep it on purpose.'
      break
    case 'objective-weekly':
      headline = 'What is the next physical piece?'
      break
    case 'objective-escalated':
      headline = item?.nextStep ? 'Check-ins ignored.' : 'No next step. This is fiction.'
      if (item?.nextStep) detail = `The next piece is still “${item.nextStep}”.`
      break
    default:
      break
  }

  if (
    snoozesToday >= 4 &&
    (reason === 'today-late' ||
      reason === 'today-cutoff' ||
      reason === 'short-fuse-due-today' ||
      reason === 'short-fuse-cutoff' ||
      reason === 'overdue-short-fuse')
  ) {
    headline = "This is the one you're avoiding."
  }

  if (item && item.consequence && (reason === 'overdue-short-fuse' || reason.startsWith('short-fuse'))) {
    detail = `If this slips: ${item.consequence}`
  }

  let snoozeLine: string | undefined
  if (snoozesToday >= 4) snoozeLine = 'Enough parking this.'
  else if (snoozesToday >= 2) snoozeLine = `Snoozed ${snoozesToday} times today.`

  return { headline, detail, snoozeLine }
}

function sitLabel(item: Item, now: Date): string {
  const days = calendarDaysFrom(new Date(item.createdAt), now)
  if (days <= 1) return 'This has been sitting.'
  return `Sitting ${days} days.`
}

export function allowsRoll(reason: NudgeReason): boolean {
  return reason === 'today-cutoff' || reason === 'short-fuse-cutoff' || reason === 'overdue-short-fuse'
}

export function nudgeView(state: PersistedState, now: Date): NudgePresentation | null {
  const pending = state.pendingNudge
  if (!pending) return null
  if (pending.intensity === 'shake' && state.meetingMute && pending.reason !== 'overdue-short-fuse') return null
  const item = pending.itemId ? (state.items.find((entry) => entry.id === pending.itemId && !entry.doneAt) ?? null) : null
  if (pending.itemId && !item) return null
  const snoozesToday = item && item.snoozeDay === dayKey(now) ? item.snoozesToday : 0
  return {
    reason: pending.reason,
    intensity: pending.intensity,
    item,
    message: nudgeMessage(item, pending.reason, snoozesToday, now),
    allowRoll: item ? allowsRoll(pending.reason) : false,
    pruneItems: pending.reason === 'loose-prune' ? loosePile(state.items) : [],
    askNextStep: pending.reason === 'objective-weekly' || pending.reason === 'objective-escalated',
    snoozesToday,
    ignoresMute: pending.reason === 'overdue-short-fuse' && state.meetingMute,
  }
}

export function snoozeFactor(alreadySnoozedToday: number): number {
  if (alreadySnoozedToday >= 4) return 0.25
  if (alreadySnoozedToday >= 2) return 0.5
  return 1
}

export function alreadySnoozedToday(item: Item | null, now: Date): number {
  if (!item || item.snoozeDay !== dayKey(now)) return 0
  return item.snoozesToday
}

export function resolveSnooze(choice: SnoozeChoice, already: number, now: Date, opts: RuleOptions = {}): Date {
  const factor = snoozeFactor(already)
  let target: Date
  if (choice === '10m') target = new Date(now.getTime() + 10 * 60_000 * factor)
  else if (choice === '1h') target = new Date(now.getTime() + HOUR_MS * factor)
  else if (choice === 'after-lunch') {
    const lunch = atLocal(now, LUNCH_HOUR, LUNCH_MINUTE)
    if (factor === 1 && lunch.getTime() > now.getTime() + 5 * 60_000) target = lunch
    else target = new Date(now.getTime() + 90 * 60_000 * factor)
  } else if (factor === 1) {
    target = atLocal(addDays(now, 1), MORNING_HOUR, MORNING_MINUTE)
  } else {
    const hours = factor === 0.25 ? 1 : 2
    target = new Date(now.getTime() + hours * HOUR_MS)
  }

  if (opts.compressTime) {
    const ms = Math.max(4_000, Math.min(20_000, Math.round((target.getTime() - now.getTime()) / 60)))
    return new Date(now.getTime() + ms)
  }
  if (target.getTime() < now.getTime() + 60_000) return new Date(now.getTime() + 60_000)
  return target
}

const SNOOZE_LABELS: Record<SnoozeChoice, string> = {
  '10m': '10 minutes',
  '1h': '1 hour',
  'after-lunch': 'After lunch',
  'tomorrow-morning': 'Tomorrow morning',
}

export function snoozeOptions(already: number, now: Date, opts: RuleOptions = {}): SnoozeOption[] {
  const choices: SnoozeChoice[] = ['10m', '1h', 'after-lunch', 'tomorrow-morning']
  return choices.map((choice) => {
    const until = resolveSnooze(choice, already, now, opts)
    const factor = snoozeFactor(already)
    let label = SNOOZE_LABELS[choice]
    if (choice === 'tomorrow-morning' && factor < 1) label = 'Sooner than tomorrow'
    if (choice === 'after-lunch' && factor < 1) label = 'A shorter break'
    return { choice, label, hint: formatWait(until, now), until: until.toISOString() }
  })
}

export function itemStatus(item: Item, now: Date): string {
  if (item.kind === 'today' && item.cutoff) {
    const cutoff = new Date(item.cutoff)
    const when = now.getTime() >= cutoff.getTime() ? 'past cutoff' : `by ${formatClock(cutoff)}`
    const rolled =
      item.rolledDays > 0 ? ` · rolled ${item.rolledDays} ${item.rolledDays === 1 ? 'day' : 'days'}` : ''
    return `${when}${rolled}`
  }
  if (item.kind === 'short-fuse' && item.dueAt) return formatDue(new Date(item.dueAt), now)
  if (item.kind === 'loose') {
    if (item.keptAt) return 'kept on purpose'
    const days = calendarDaysFrom(new Date(item.createdAt), now)
    const sitting = days <= 0 ? 'added today' : days === 1 ? 'sitting 1 day' : `sitting ${days} days`
    if (!item.dueAt) return sitting
    const due = new Date(item.dueAt)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `by ${due.getDate()} ${months[due.getMonth()]} ${formatClock(due)} · ${sitting}`
  }
  if (item.kind === 'objective') {
    const target = item.targetDate ? formatDue(new Date(item.targetDate), now) : 'no target'
    const next = item.nextStep ? ` · next: ${item.nextStep}` : ' · no next step'
    const missed =
      item.ignoredCheckIns > 0
        ? ` · missed ${item.ignoredCheckIns} check-in${item.ignoredCheckIns === 1 ? '' : 's'}`
        : ''
    return `${target}${next}${missed}`
  }
  return ''
}

export function canRoll(item: Item, now: Date): boolean {
  if (item.doneAt) return false
  if (item.kind === 'today' && item.cutoff) return now.getTime() >= new Date(item.cutoff).getTime()
  if (item.kind === 'short-fuse' && item.dueAt) return now.getTime() >= new Date(item.dueAt).getTime()
  return false
}

export function isMorningPending(state: PersistedState, now: Date): boolean {
  return state.lastMorningAckDate !== dayKey(now)
}

export function canCollapse(state: PersistedState, now: Date): boolean {
  if (isMorningPending(state, now)) return false
  const pending = state.pendingNudge
  if (!pending) return true
  if (pending.intensity === 'shake' && state.meetingMute && pending.reason !== 'overdue-short-fuse') return true
  return false
}

export function ledgerFor(state: PersistedState, now: Date): DayLedger {
  const key = dayKey(now)
  const current = state.dayLedger
  if (!current || current.day !== key) {
    return { day: key, finished: 0, rolled: 0, cutLoose: 0, stepsOnToday: 0, nudgeFinished: 0 }
  }
  return current
}

/** Snoozes today, summed across items. A cost, not a win. */
export function parkedToday(items: Item[], now: Date): number {
  const key = dayKey(now)
  return items.reduce((sum, item) => (item.snoozeDay === key ? sum + item.snoozesToday : sum), 0)
}

function bumpLedger(
  state: PersistedState,
  now: Date,
  delta: Partial<Pick<DayLedger, 'finished' | 'rolled' | 'cutLoose' | 'stepsOnToday' | 'nudgeFinished'>>,
): PersistedState {
  const base = ledgerFor(state, now)
  const add = (key: keyof typeof delta) => Math.max(0, (base[key] ?? 0) + (delta[key] ?? 0))
  return {
    ...state,
    dayLedger: {
      day: dayKey(now),
      finished: add('finished'),
      rolled: add('rolled'),
      cutLoose: add('cutLoose'),
      stepsOnToday: add('stepsOnToday'),
      nudgeFinished: add('nudgeFinished'),
    },
  }
}

function withFlash(state: PersistedState, text: string, now: Date): PersistedState {
  const flash: FlashNote = { text, at: now.toISOString() }
  return { ...state, flash }
}

function looseCutFlash(before: PersistedState, after: PersistedState, now: Date): PersistedState {
  const was = loosePile(before.items).length
  const left = loosePile(after.items).length
  if (was <= LOOSE_PRUNE_AFTER || left >= was) return after
  const text = left <= LOOSE_PRUNE_AFTER ? 'Pile is back under 7.' : `Cut. Still ${left} loose.`
  return withFlash(after, text, now)
}

export function doneTodayCount(items: Item[], now: Date): number {
  const key = dayKey(now)
  return items.filter((item) => item.doneAt && dayKey(new Date(item.doneAt)) === key).length
}

export function recentlyDone(items: Item[], now: Date, days = 7): Item[] {
  const since = addDays(now, -days).getTime()
  return items
    .filter((item) => item.doneAt && new Date(item.doneAt).getTime() >= since)
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
}

export function compareRank(a: Item, b: Item): number {
  if (a.rank !== b.rank) return a.rank - b.rank
  const created = a.createdAt.localeCompare(b.createdAt)
  if (created !== 0) return created
  return a.id.localeCompare(b.id)
}

/** Open tasks in the order the user set. The first one is the strip. */
export function orderedOpen(items: Item[]): Item[] {
  return openItems(items).slice().sort(compareRank)
}

export function compareSection(a: Item, b: Item): number {
  if (a.sectionRank !== b.sectionRank) return a.sectionRank - b.sectionRank
  return compareRank(a, b)
}

/** Each kind keeps its own order, separate from All. */
export function groupOpen(items: Item[]): Record<Kind, Item[]> {
  const open = openItems(items)
  const by = (kind: Kind) => open.filter((item) => item.kind === kind).sort(compareSection)
  return {
    today: by('today'),
    loose: by('loose'),
    'short-fuse': by('short-fuse'),
    objective: by('objective'),
  }
}

export interface CreateItemInput {
  kind: Kind
  text: string
  now: Date
  id?: string
  createdAt?: Date
  cutoff?: string
  dueAt?: string
  consequence?: string
  targetDate?: string
  nextStep?: string
  rolledDays?: number
  ignoredCheckIns?: number
  lastCheckInAt?: string
  rank?: number
  sectionRank?: number
}

export function createItem(input: CreateItemInput): Item {
  const text = input.text.trim().slice(0, TEXT_LIMIT)
  const item: Item = {
    id: input.id ?? crypto.randomUUID(),
    kind: input.kind,
    text,
    createdAt: (input.createdAt ?? input.now).toISOString(),
    rolledDays: input.rolledDays ?? 0,
    ignoredCheckIns: input.ignoredCheckIns ?? 0,
    snoozeCount: 0,
    snoozesToday: 0,
    nudgesToday: 0,
    firedSlots: [],
    rank: input.rank ?? 0,
    sectionRank: input.sectionRank ?? 0,
  }
  if (input.kind === 'today') {
    item.cutoff = input.cutoff ?? defaultTodayCutoff(input.now).toISOString()
  }
  if (input.kind === 'short-fuse' && input.dueAt) {
    item.dueAt = input.dueAt
    if (input.consequence?.trim()) item.consequence = input.consequence.trim().slice(0, TEXT_LIMIT)
  }
  if (input.kind === 'objective') {
    if (input.targetDate) item.targetDate = input.targetDate
    if (input.nextStep?.trim()) item.nextStep = input.nextStep.trim().slice(0, TEXT_LIMIT)
    if (input.lastCheckInAt) item.lastCheckInAt = input.lastCheckInAt
  }
  return item
}

export function recordNudge(state: PersistedState, plan: ModalPlan, now: Date): PersistedState {
  const pending = {
    reason: plan.reason,
    intensity: plan.intensity,
    itemId: plan.itemId,
    slot: plan.slot,
    firedAt: now.toISOString(),
  }
  const today = dayKey(now)
  const items = state.items.map((item) => {
    if (item.id !== plan.itemId) return item
    const firedSlots = plan.slot && !item.firedSlots.includes(plan.slot) ? [...item.firedSlots, plan.slot] : item.firedSlots
    const unanswered =
      plan.reason === 'objective-weekly' &&
      !!item.lastNudgeAt &&
      (!item.lastCheckInAt || item.lastNudgeAt > item.lastCheckInAt)
    return {
      ...item,
      lastNudgeAt: now.toISOString(),
      firedSlots,
      nudgesToday: nudgesSoFarToday(item, now) + 1,
      nudgeDay: today,
      ignoredCheckIns: unanswered ? item.ignoredCheckIns + 1 : item.ignoredCheckIns,
    }
  })
  return { ...state, items, pendingNudge: plan.delivery === 'modal' ? pending : state.pendingNudge }
}

/** A clicked pop-up opens the panel on that item without shaking it. */
export function openFromToast(state: PersistedState, reason: NudgeReason, itemId: string, now: Date): PersistedState {
  const item = state.items.find((entry) => entry.id === itemId && !entry.doneAt)
  if (!item) return state
  return { ...state, pendingNudge: { reason, intensity: 'quiet', itemId, firedAt: now.toISOString() } }
}

export function reconcile(state: PersistedState): PersistedState {
  let next = state
  const pending = next.pendingNudge
  if (pending?.itemId) {
    const item = next.items.find((entry) => entry.id === pending.itemId && !entry.doneAt)
    if (!item) next = { ...next, pendingNudge: undefined }
  }
  if (next.pendingNudge?.reason === 'loose-prune' && loosePile(next.items).length <= LOOSE_PRUNE_AFTER) {
    next = { ...next, pendingNudge: undefined }
  }
  return next
}

function clearItemPending(state: PersistedState, id: string): PersistedState {
  if (state.pendingNudge?.itemId !== id) return state
  return { ...state, pendingNudge: undefined }
}

function maybeClearPrune(state: PersistedState): PersistedState {
  if (state.pendingNudge?.reason === 'loose-prune' && loosePile(state.items).length <= LOOSE_PRUNE_AFTER) {
    return { ...state, pendingNudge: undefined }
  }
  return state
}

function bumpSnooze(item: Item, now: Date): Pick<Item, 'snoozeCount' | 'snoozesToday' | 'snoozeDay'> {
  const today = dayKey(now)
  const snoozesToday = item.snoozeDay === today ? item.snoozesToday + 1 : 1
  return { snoozeCount: item.snoozeCount + 1, snoozesToday, snoozeDay: today }
}

export function applyAction(state: PersistedState, action: DataAction, now: Date, opts: RuleOptions = {}): PersistedState {
  switch (action.type) {
    case 'add':
      return addItem(state, action, now)
    case 'done':
      return finishItem(state, action.id, now)
    case 'undo-done':
      return undoDone(state, action.id, now)
    case 'delete':
      return deleteItem(state, action.id, now)
    case 'snooze':
      return snoozeItem(state, action.id, action.choice, now, opts)
    case 'roll':
      return rollItem(state, action.id, now)
    case 'keep':
      return maybeClearPrune({
        ...state,
        items: state.items.map((item) =>
          item.id === action.id && item.kind === 'loose' ? { ...item, keptAt: now.toISOString() } : item,
        ),
      })
    case 'make-today':
      return setKind(state, action.id, 'today', now)
    case 'set-kind':
      return alignOpenDeadlines(setKind(state, action.id, action.kind, now), now)
    case 'ack-morning':
      return { ...state, lastMorningAckDate: dayKey(now) }
    case 'toggle-mute':
      if (state.meetingMute) {
        return {
          ...state,
          meetingMute: false,
          muteSource: undefined,
          muteNote: undefined,
          autoMuteHeld: state.muteSource === 'auto' ? true : state.autoMuteHeld,
        }
      }
      return { ...state, meetingMute: true, muteSource: 'manual', muteNote: undefined }
    case 'set-autostart':
      return { ...state, autostart: action.on }
    case 'set-auto-mute':
      if (action.on) return { ...state, autoMute: true }
      return {
        ...state,
        autoMute: false,
        autoMuteHeld: undefined,
        ...(state.muteSource === 'auto' ? { meetingMute: false, muteSource: undefined, muteNote: undefined } : {}),
      }
    case 'set-business-days':
      return alignOpenDeadlines({ ...state, businessDays: action.on }, now)
    case 'set-theme':
      return { ...state, theme: action.theme }
    case 'push-tomorrow':
      return pushTomorrow(state, action.id, now)
    case 'edit-item':
      return editItem(state, action, now)
    case 'set-next-step':
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? { ...item, nextStep: action.text.trim().slice(0, TEXT_LIMIT) || undefined } : item,
        ),
      }
    case 'spawn-today':
      return spawnToday(state, action.id, action.text, now)
    case 'check-in':
      return checkIn(state, action.id, action.text, now)
    case 'snooze-prune':
      return snoozePrune(state, action.choice, now, opts)
    case 'reorder':
      return reorderItem(state, action.id, action.toIndex, action.scope)
    case 'assign':
      return assignItem(state, action.id, action.followUpAt, now)
    case 'unassign':
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? { ...item, assignedAt: undefined, followUpAt: undefined } : item,
        ),
      }
    case 'add-recurring': {
      const template = createRecurringTemplate(action.template, now)
      return template ? { ...state, recurring: [...state.recurring, template] } : state
    }
    case 'toggle-recurring':
      return {
        ...state,
        recurring: state.recurring.map((template) =>
          template.id === action.id ? { ...template, paused: !template.paused } : template,
        ),
      }
    case 'delete-recurring':
      return { ...state, recurring: state.recurring.filter((template) => template.id !== action.id) }
    case 'set-cutoff':
      return alignOpenDeadlines(setCutoff(state, action.id, action.at), now)
    default:
      return state
  }
}

function snapDeadline(when: Date, now: Date, businessDays: boolean): Date {
  if (!businessDays || calendarDaysFrom(now, when) <= 0 || !isWeekend(when)) return when
  let moved = when
  while (isWeekend(moved)) moved = addDays(moved, 1)
  return new Date(moved.getFullYear(), moved.getMonth(), moved.getDate(), when.getHours(), when.getMinutes(), 0, 0)
}

/** Move open Today and Tomorrow tasks to the bucket their deadline falls in. */
export function alignOpenDeadlines(state: PersistedState, now: Date): PersistedState {
  const businessDays = state.businessDays !== false
  let changed = false
  const items = state.items.map((item) => {
    if (item.doneAt || isAssigned(item)) return item
    if (item.kind !== 'today' && item.kind !== 'short-fuse') return item
    const raw = item.kind === 'today' ? item.cutoff : item.dueAt
    if (!raw) return item
    const when = new Date(raw)
    if (!Number.isFinite(when.getTime())) return item
    const deadline = snapDeadline(when, now, businessDays)
    const iso = deadline.toISOString()
    if (calendarDaysFrom(now, deadline) <= 0) {
      if (item.kind === 'today' && item.cutoff === iso && !item.dueAt) return item
      changed = true
      return {
        ...item,
        kind: 'today' as const,
        cutoff: iso,
        dueAt: undefined,
        sectionRank: item.kind === 'today' ? item.sectionRank : sectionRankOnTop(state.items, 'today'),
      }
    }
    if (item.kind === 'short-fuse' && item.dueAt === iso && !item.cutoff) return item
    changed = true
    return {
      ...item,
      kind: 'short-fuse' as const,
      dueAt: iso,
      cutoff: undefined,
      sectionRank: item.kind === 'short-fuse' ? item.sectionRank : sectionRankOnTop(state.items, 'short-fuse'),
    }
  })
  return changed ? { ...state, items } : state
}

function pushTomorrow(state: PersistedState, id: string, now: Date): PersistedState {
  const current = state.items.find((item) => item.id === id && item.kind === 'today' && !item.doneAt)
  if (!current) return state
  const due = endOfWorkday(nextOpenDay(now, state.businessDays !== false)).toISOString()
  const items = state.items.map((item) =>
    item.id === id
      ? {
          ...item,
          kind: 'short-fuse' as const,
          dueAt: due,
          cutoff: undefined,
          rolledDays: item.rolledDays + 1,
          snoozeUntil: undefined,
          sectionRank: sectionRankOnTop(state.items, 'short-fuse'),
        }
      : item,
  )
  return alignOpenDeadlines(bumpLedger(clearItemPending({ ...state, items, flash: undefined }, id), now, { rolled: 1 }), now)
}

function editItem(state: PersistedState, action: Extract<DataAction, { type: 'edit-item' }>, now: Date): PersistedState {
  const text = action.text.trim().slice(0, TEXT_LIMIT)
  if (!text) return state
  const item = state.items.find((entry) => entry.id === action.id && !entry.doneAt)
  if (!item) return state
  const parsed = action.deadline ? new Date(action.deadline) : null
  const valid = parsed && Number.isFinite(parsed.getTime()) ? parsed : null
  let nextItem: Item = { ...item, text, kind: action.kind }
  if (action.kind === 'today' || action.kind === 'short-fuse') {
    const when = valid ?? endOfWorkday(action.kind === 'today' ? now : nextOpenDay(now, state.businessDays !== false))
    if (calendarDaysFrom(now, when) <= 0) {
      nextItem = { ...nextItem, kind: 'today', cutoff: when.toISOString(), dueAt: undefined }
    } else {
      nextItem = { ...nextItem, kind: 'short-fuse', dueAt: when.toISOString(), cutoff: undefined }
    }
  } else if (action.kind === 'objective') {
    nextItem = {
      ...nextItem,
      targetDate: (valid ? endOfWorkday(valid) : new Date(item.targetDate ?? endOfWorkday(addDays(now, 14)))).toISOString(),
      cutoff: undefined,
      dueAt: undefined,
    }
  } else {
    nextItem = {
      ...nextItem,
      cutoff: undefined,
      targetDate: undefined,
      dueAt: valid ? endOfWorkday(valid).toISOString() : undefined,
    }
  }
  if (nextItem.kind !== item.kind) nextItem.sectionRank = sectionRankOnTop(state.items, nextItem.kind)
  return alignOpenDeadlines(
    { ...state, items: state.items.map((entry) => (entry.id === item.id ? nextItem : entry)) },
    now,
  )
}

function setCutoff(state: PersistedState, id: string, at: string): PersistedState {
  const when = new Date(at)
  if (!Number.isFinite(when.getTime())) return state
  return {
    ...state,
    items: state.items.map((item) => {
      if (item.id !== id || item.doneAt) return item
      if (item.kind === 'today') return { ...item, cutoff: when.toISOString() }
      if (item.kind === 'short-fuse' || item.kind === 'loose') return { ...item, dueAt: when.toISOString() }
      return item
    }),
  }
}

function assignItem(state: PersistedState, id: string, followUpAt: string, now: Date): PersistedState {
  const due = new Date(followUpAt)
  if (!Number.isFinite(due.getTime()) || due.getTime() <= now.getTime()) return state
  const next = {
    ...state,
    items: state.items.map((item) =>
      item.id === id
        ? {
            ...item,
            assignedAt: now.toISOString(),
            followUpAt: due.toISOString(),
            snoozeUntil: undefined,
          }
        : item,
    ),
  }
  return clearItemPending(next, id)
}

function finishItem(state: PersistedState, id: string, now: Date): PersistedState {
  const item = state.items.find((entry) => entry.id === id && !entry.doneAt)
  if (!item) return state
  const nudged = state.pendingNudge?.itemId === id
  const parked = item.snoozeDay === dayKey(now) ? item.snoozesToday : 0
  let next = clearItemPending(
    {
      ...state,
      items: state.items.map((entry) => (entry.id === id ? { ...entry, doneAt: now.toISOString() } : entry)),
    },
    id,
  )
  next = bumpLedger(next, now, { finished: 1, nudgeFinished: nudged ? 1 : 0 })
  const todayLeft = openItems(next.items).filter((entry) => entry.kind === 'today').length
  if (item.kind === 'today' && todayLeft === 0 && (next.dayLedger?.finished ?? 0) > 0) {
    const rolled = next.dayLedger?.rolled ?? 0
    const text =
      rolled > 0 ? `Today is empty. You still rolled ${rolled} earlier.` : 'Today is empty. You finished it.'
    return withFlash(next, text, now)
  }
  if (nudged) {
    return withFlash(next, parked >= 2 ? 'Done. Finally.' : "Done. That's the right answer.", now)
  }
  return next
}

function undoDone(state: PersistedState, id: string, now: Date): PersistedState {
  const item = state.items.find((entry) => entry.id === id && entry.doneAt)
  if (!item?.doneAt) return state
  const sameDay = dayKey(new Date(item.doneAt)) === dayKey(now)
  let next: PersistedState = {
    ...state,
    items: state.items.map((entry) => (entry.id === id ? { ...entry, doneAt: undefined } : entry)),
    flash: undefined,
  }
  if (sameDay) next = bumpLedger(next, now, { finished: -1 })
  return next
}

function deleteItem(state: PersistedState, id: string, now: Date): PersistedState {
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return state
  let next = maybeClearPrune(clearItemPending({ ...state, items: state.items.filter((entry) => entry.id !== id) }, id))
  if (item.kind === 'loose' && !item.doneAt) {
    next = bumpLedger(next, now, { cutLoose: 1 })
    next = looseCutFlash(state, next, now)
  }
  return next
}

function setKind(state: PersistedState, id: string, kind: Kind, now: Date): PersistedState {
  const item = state.items.find((entry) => entry.id === id && !entry.doneAt)
  if (!item || item.kind === kind) return state
  const nextItem: Item = {
    ...item,
    kind,
    sectionRank: sectionRankOnTop(state.items, kind),
    keptAt: kind === 'loose' ? item.keptAt : undefined,
  }
  if (kind === 'today') {
    nextItem.cutoff = defaultTodayCutoff(now).toISOString()
    nextItem.dueAt = undefined
    nextItem.consequence = undefined
    nextItem.targetDate = undefined
  } else if (kind === 'short-fuse') {
    const carried = item.dueAt ? new Date(item.dueAt) : null
    const future = carried && calendarDaysFrom(now, carried) > 0 ? carried : null
    nextItem.dueAt = (future ?? endOfWorkday(nextOpenDay(now, state.businessDays !== false))).toISOString()
    nextItem.cutoff = undefined
    nextItem.targetDate = undefined
  } else if (kind === 'objective') {
    const due = item.dueAt ? new Date(item.dueAt) : undefined
    const target =
      item.targetDate ??
      (due && calendarDaysFrom(now, due) >= 1 ? endOfWorkday(due).toISOString() : undefined) ??
      endOfWorkday(addDays(now, 14)).toISOString()
    nextItem.targetDate = target
    nextItem.cutoff = undefined
    nextItem.dueAt = undefined
    nextItem.consequence = undefined
  } else {
    nextItem.cutoff = undefined
    nextItem.dueAt = undefined
    nextItem.consequence = undefined
    nextItem.targetDate = undefined
  }
  let next = maybeClearPrune(
    clearItemPending(
      {
        ...state,
        items: state.items.map((entry) => (entry.id === id ? nextItem : entry)),
      },
      id,
    ),
  )
  if (item.kind !== 'loose') return next
  next = bumpLedger(next, now, { cutLoose: 1 })
  return looseCutFlash(state, next, now)
}

function addItem(state: PersistedState, action: Extract<DataAction, { type: 'add' }>, now: Date): PersistedState {
  const text = action.text.trim()
  if (!text) return state
  if (action.kind === 'short-fuse' && !action.dueAt) return state
  if (action.kind === 'objective' && !action.targetDate) return state
  const item = createItem({
    kind: action.kind,
    text,
    now,
    cutoff: action.cutoff,
    dueAt: action.dueAt,
    consequence: action.consequence,
    targetDate: action.targetDate,
    nextStep: action.nextStep,
    rank: rankOnTop(state.items),
    sectionRank: sectionRankOnTop(state.items, action.kind),
  })
  return { ...state, items: [...state.items, item] }
}

function rankOnTop(items: Item[]): number {
  const top = orderedOpen(items)[0]
  return top ? top.rank - 1 : 0
}

function sectionRankOnTop(items: Item[], kind: Kind): number {
  const top = groupOpen(items)[kind][0]
  return top ? top.sectionRank - 1 : 0
}

/** Moves one open item to `toIndex` in All, or inside one kind's tab, and renumbers that list. */
function reorderItem(state: PersistedState, id: string, toIndex: number, scope?: Kind): PersistedState {
  const pool = scope ? groupOpen(state.items)[scope] : orderedOpen(state.items)
  const from = pool.findIndex((item) => item.id === id)
  if (from < 0 || !Number.isFinite(toIndex)) return state
  const to = Math.max(0, Math.min(pool.length - 1, Math.round(toIndex)))
  if (from === to) return state
  const ids = pool.map((item) => item.id)
  ids.splice(from, 1)
  ids.splice(to, 0, id)
  const position = new Map(ids.map((entry, index) => [entry, index]))
  const field = scope ? 'sectionRank' : 'rank'
  return {
    ...state,
    items: state.items.map((item) => (position.has(item.id) ? { ...item, [field]: position.get(item.id)! } : item)),
  }
}

function snoozeItem(state: PersistedState, id: string, choice: SnoozeChoice, now: Date, opts: RuleOptions): PersistedState {
  const current = state.items.find((item) => item.id === id && !item.doneAt)
  if (!current) return state
  const pending = state.pendingNudge
  const countsAsIgnored =
    pending?.itemId === id && (pending.reason === 'objective-weekly' || pending.reason === 'objective-escalated')
  const already = alreadySnoozedToday(current, now)
  const until = resolveSnooze(choice, already, now, opts).toISOString()
  const bumped = bumpSnooze(current, now)
  const items = state.items.map((item) =>
    item.id === id
      ? {
          ...item,
          ...bumped,
          snoozeUntil: until,
          ignoredCheckIns: countsAsIgnored ? item.ignoredCheckIns + 1 : item.ignoredCheckIns,
        }
      : item,
  )
  return clearItemPending({ ...state, items }, id)
}

function rollItem(state: PersistedState, id: string, now: Date): PersistedState {
  const current = state.items.find((item) => item.id === id)
  if (!current || !canRoll(current, now)) return state
  const tomorrow = nextOpenDay(now, state.businessDays !== false)
  const items = state.items.map((item) => {
    if (item.id !== id) return item
    if (item.kind === 'today') {
      return {
        ...item,
        cutoff: endOfWorkday(tomorrow).toISOString(),
        rolledDays: item.rolledDays + 1,
        snoozeUntil: undefined,
      }
    }
    if (item.kind === 'short-fuse' && item.dueAt) {
      const old = new Date(item.dueAt)
      const moved = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), old.getHours(), old.getMinutes(), 0, 0)
      return { ...item, dueAt: moved.toISOString(), rolledDays: item.rolledDays + 1, snoozeUntil: undefined }
    }
    return item
  })
  return bumpLedger(clearItemPending({ ...state, items, flash: undefined }, id), now, { rolled: 1 })
}

function spawnToday(state: PersistedState, id: string, text: string | undefined, now: Date): PersistedState {
  const objective = state.items.find((item) => item.id === id && item.kind === 'objective' && !item.doneAt)
  if (!objective) return state
  const step = (text ?? objective.nextStep ?? '').trim()
  if (!step) return state
  const today = createItem({
    kind: 'today',
    text: step,
    now,
    rank: rankOnTop(state.items),
    sectionRank: sectionRankOnTop(state.items, 'today'),
  })
  today.sourceObjectiveId = objective.id
  const items = state.items.map((item) =>
    item.id === id ? { ...item, nextStep: step.slice(0, TEXT_LIMIT), lastCheckInAt: now.toISOString(), ignoredCheckIns: 0 } : item,
  )
  return withFlash(bumpLedger(clearItemPending({ ...state, items: [...items, today] }, id), now, { stepsOnToday: 1 }), 'Next piece is on Today.', now)
}

function checkIn(state: PersistedState, id: string, text: string, now: Date): PersistedState {
  const step = text.trim()
  if (!step) return state
  const items = state.items.map((item) =>
    item.id === id && item.kind === 'objective'
      ? { ...item, nextStep: step.slice(0, TEXT_LIMIT), lastCheckInAt: now.toISOString(), ignoredCheckIns: 0 }
      : item,
  )
  return clearItemPending({ ...state, items }, id)
}

function snoozePrune(state: PersistedState, choice: SnoozeChoice, now: Date, opts: RuleOptions): PersistedState {
  if (state.pendingNudge?.reason !== 'loose-prune' && loosePile(state.items).length <= LOOSE_PRUNE_AFTER) return state
  const today = dayKey(now)
  const already = state.pruneSnoozeDay === today ? state.pruneSnoozes : 0
  return {
    ...state,
    pruneSnoozeUntil: resolveSnooze(choice, already, now, opts).toISOString(),
    pruneSnoozes: already + 1,
    pruneSnoozeDay: today,
    pendingNudge: state.pendingNudge?.reason === 'loose-prune' ? undefined : state.pendingNudge,
  }
}

function assignRanks(items: Item[]): Item[] {
  let next = items.reduce((max, item) => (Number.isFinite(item.rank) ? Math.max(max, item.rank) : max), -1) + 1
  const ranked = items.map((item) => {
    if (Number.isFinite(item.rank)) return item
    const withRank = { ...item, rank: next }
    next += 1
    return withRank
  })
  if (ranked.every((item) => Number.isFinite(item.sectionRank))) return ranked
  // Older lists had one order. Each kind starts from that order, then keeps its own.
  const byKind = new Map<Kind, number>()
  for (const item of ranked) {
    if (!Number.isFinite(item.sectionRank)) continue
    byKind.set(item.kind, Math.max(byKind.get(item.kind) ?? -1, item.sectionRank))
  }
  const seeded = new Map<string, number>()
  for (const item of ranked.slice().sort(compareRank)) {
    if (Number.isFinite(item.sectionRank)) continue
    const at = (byKind.get(item.kind) ?? -1) + 1
    seeded.set(item.id, at)
    byKind.set(item.kind, at)
  }
  return ranked.map((item) => (seeded.has(item.id) ? { ...item, sectionRank: seeded.get(item.id)! } : item))
}

export function normalizeItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Item>
  if (value.kind !== 'today' && value.kind !== 'loose' && value.kind !== 'short-fuse' && value.kind !== 'objective') {
    return null
  }
  if (typeof value.text !== 'string' || !value.text.trim()) return null
  if (typeof value.id !== 'string' || typeof value.createdAt !== 'string') return null
  return {
    id: value.id,
    kind: value.kind,
    text: value.text.trim(),
    createdAt: value.createdAt,
    doneAt: value.doneAt,
    cutoff: value.cutoff,
    rolledDays: value.rolledDays ?? 0,
    dueAt: value.dueAt,
    consequence: value.consequence,
    targetDate: value.targetDate,
    nextStep: value.nextStep,
    lastCheckInAt: value.lastCheckInAt,
    ignoredCheckIns: value.ignoredCheckIns ?? 0,
    snoozeUntil: value.snoozeUntil,
    snoozeCount: value.snoozeCount ?? 0,
    snoozesToday: value.snoozesToday ?? 0,
    snoozeDay: value.snoozeDay,
    lastNudgeAt: value.lastNudgeAt,
    nudgesToday: value.nudgesToday ?? 0,
    nudgeDay: value.nudgeDay,
    firedSlots: Array.isArray(value.firedSlots) ? value.firedSlots.filter((slot) => typeof slot === 'string') : [],
    keptAt: value.keptAt,
    sourceObjectiveId: value.sourceObjectiveId,
    assignedAt: value.assignedAt,
    followUpAt: value.followUpAt,
    sourceRecurringId: value.sourceRecurringId,
    recurrenceKey: value.recurrenceKey,
    rank: typeof value.rank === 'number' && Number.isFinite(value.rank) ? value.rank : Number.NaN,
    sectionRank:
      typeof value.sectionRank === 'number' && Number.isFinite(value.sectionRank) ? value.sectionRank : Number.NaN,
  }
}

export function normalizeState(raw: unknown): PersistedState {
  if (!raw || typeof raw !== 'object') return emptyState()
  const value = raw as Partial<PersistedState>
  return {
    version: 1,
    items: assignRanks(Array.isArray(value.items) ? value.items.map(normalizeItem).filter((item): item is Item => item !== null) : []),
    meetingMute: !!value.meetingMute,
    autostart: value.autostart !== false,
    lastMorningAckDate: typeof value.lastMorningAckDate === 'string' ? value.lastMorningAckDate : undefined,
    pruneSnoozeUntil: value.pruneSnoozeUntil,
    pruneSnoozes: value.pruneSnoozes ?? 0,
    pruneSnoozeDay: value.pruneSnoozeDay,
    pendingNudge: value.pendingNudge,
    window: value.window,
    shortcutsCreated: value.shortcutsCreated === true,
    dayLedger: normalizeLedger(value.dayLedger),
    flash: normalizeFlash(value.flash),
    autoMute: value.autoMute !== false,
    businessDays: value.businessDays !== false,
    theme: value.theme === 'light' || value.theme === 'system' || value.theme === 'dark' ? value.theme : 'dark',
    muteSource: value.muteSource === 'auto' || value.muteSource === 'manual' ? value.muteSource : undefined,
    autoMuteHeld: value.autoMuteHeld === true ? true : undefined,
    muteNote: typeof value.muteNote === 'string' ? value.muteNote.slice(0, 80) : undefined,
    recurring: Array.isArray(value.recurring)
      ? value.recurring.map(normalizeRecurring).filter((template): template is NonNullable<typeof template> => template !== null)
      : [],
  }
}

function normalizeLedger(raw: unknown): DayLedger | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Partial<DayLedger>
  if (typeof value.day !== 'string' || !value.day) return undefined
  const count = (entry: unknown) => (typeof entry === 'number' && Number.isFinite(entry) && entry > 0 ? Math.floor(entry) : 0)
  return {
    day: value.day,
    finished: count(value.finished),
    rolled: count(value.rolled),
    cutLoose: count(value.cutLoose),
    stepsOnToday: count(value.stepsOnToday),
    nudgeFinished: count(value.nudgeFinished),
  }
}

function normalizeFlash(raw: unknown): FlashNote | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Partial<FlashNote>
  if (typeof value.text !== 'string' || !value.text.trim()) return undefined
  if (typeof value.at !== 'string') return undefined
  return { text: value.text.trim().slice(0, TEXT_LIMIT), at: value.at }
}

export function sampleState(now: Date): PersistedState {
  const cutoff = sampleCutoff(now).toISOString()
  const estimate = createItem({
    kind: 'today',
    text: 'Send the revised estimate',
    now,
    createdAt: addDays(now, -2),
    cutoff,
    rolledDays: 2,
  })
  const venue = createItem({
    kind: 'today',
    text: 'Book the venue walkthrough',
    now,
    cutoff,
  })
  const payroll = createItem({
    kind: 'short-fuse',
    text: 'File the payroll correction',
    now,
    createdAt: addDays(now, -2),
    dueAt: cutoff,
    consequence: 'people get paid late',
  })
  const batteries = createItem({
    kind: 'loose',
    text: 'Order replacement batteries',
    now,
    createdAt: addDays(now, -5),
  })
  const landlord = createItem({
    kind: 'loose',
    text: 'Reply to the landlord',
    now,
    createdAt: addDays(now, -1),
  })
  const objective = createItem({
    kind: 'objective',
    text: 'Close the Q3 write-up',
    now,
    createdAt: addDays(now, -10),
    targetDate: endOfWorkday(addDays(now, 12)).toISOString(),
    nextStep: 'Draft the risks section',
    lastCheckInAt: addDays(now, -1).toISOString(),
  })
  return {
    ...emptyState(),
    lastMorningAckDate: dayKey(now),
    items: [estimate, venue, payroll, batteries, landlord, objective].map((item, rank) => ({
      ...item,
      rank,
      sectionRank: rank,
    })),
  }
}
