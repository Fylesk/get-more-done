export type ThemeChoice = 'dark' | 'light' | 'system'

export type Kind = 'today' | 'short-fuse' | 'loose' | 'objective'

/** One order and one name per kind, used by tabs, the composer, and every label. */
export const KINDS: Kind[] = ['today', 'short-fuse', 'loose', 'objective']

export const KIND_LABEL: Record<Kind, string> = {
  today: 'Today',
  'short-fuse': 'Tomorrow',
  loose: 'Loose',
  objective: 'Objective',
}

export type SnoozeChoice = '10m' | '1h' | 'after-lunch' | 'tomorrow-morning'

export type NudgeReason =
  | 'overdue-short-fuse'
  | 'today-cutoff'
  | 'short-fuse-cutoff'
  | 'short-fuse-due-today'
  | 'today-late'
  | 'short-fuse-day-before'
  | 'objective-escalated'
  | 'short-fuse-morning'
  | 'objective-weekly'
  | 'loose-prune'
  | 'loose-tap'

export interface Item {
  id: string
  kind: Kind
  text: string
  createdAt: string
  doneAt?: string
  cutoff?: string
  rolledDays: number
  dueAt?: string
  consequence?: string
  targetDate?: string
  nextStep?: string
  lastCheckInAt?: string
  ignoredCheckIns: number
  snoozeUntil?: string
  snoozeCount: number
  snoozesToday: number
  snoozeDay?: string
  lastNudgeAt?: string
  nudgesToday: number
  nudgeDay?: string
  firedSlots: string[]
  keptAt?: string
  sourceObjectiveId?: string
  /** Dormant with a third party until the follow-up clock wakes it. */
  assignedAt?: string
  followUpAt?: string
  /** Generated occurrence of a recurring template. */
  sourceRecurringId?: string
  recurrenceKey?: string
  /** Order in All. Lower comes first. The lowest open rank is the strip. */
  rank: number
  /** Order inside this item's own kind tab, separate from All. */
  sectionRank: number
}

export interface WindowSpot {
  x: number
  y: number
  displayId: number
}

export interface PendingNudge {
  reason: NudgeReason
  intensity: 'shake' | 'quiet'
  itemId?: string
  slot?: string
  firedAt: string
}

/** Facts for the local day. Costs (rolled, parked) are not wins. */
export interface DayLedger {
  day: string
  finished: number
  rolled: number
  cutLoose: number
  stepsOnToday: number
  nudgeFinished: number
}

export interface FlashNote {
  text: string
  at: string
}

export interface PersistedState {
  version: 1
  items: Item[]
  meetingMute: boolean
  autostart: boolean
  lastMorningAckDate?: string
  pruneSnoozeUntil?: string
  pruneSnoozes: number
  pruneSnoozeDay?: string
  pendingNudge?: PendingNudge
  window?: WindowSpot
  shortcutsCreated?: boolean
  dayLedger?: DayLedger
  flash?: FlashNote
  /** Turn meeting mute on while the mic or camera is in use. */
  autoMute: boolean
  /** Tomorrow means the next weekday. Off means the next calendar day. */
  businessDays: boolean
  /** Dark, light, or the PC appearance. */
  theme: ThemeChoice
  /** Who turned meeting mute on. Only an automatic mute is lifted automatically. */
  muteSource?: 'auto' | 'manual'
  /** The user lifted an automatic mute during a call. Hold off until the devices go quiet. */
  autoMuteHeld?: boolean
  /** What triggered the automatic mute, e.g. "Mic · Teams". */
  muteNote?: string
  recurring: RecurringTemplate[]
}

export type RecurrencePattern =
  | { type: 'daily'; weekdaysOnly: boolean }
  | { type: 'weekly'; weekdays: number[] }
  | { type: 'monthly'; day: number; useLastDay: boolean }
  | { type: 'interval'; everyDays: number }

export interface RecurringTemplate {
  id: string
  text: string
  pattern: RecurrencePattern
  startDate: string
  endDate?: string
  createMode: 'start-of-day' | 'time'
  createTime: string
  deadlineTime: string
  skipIfOpen: boolean
  paused: boolean
  createdAt: string
}

export type RecurringDraft = Omit<RecurringTemplate, 'id' | 'createdAt' | 'paused'>

export interface DeviceUse {
  mic: boolean
  camera: boolean
  apps: string[]
}

export interface RuleOptions {
  /** Open late-day and "getting close" windows so a nudge can fire at any hour. */
  forceWindows?: boolean
  /** Shrink snooze lengths and repeat gaps. */
  compressTime?: boolean
}

export type Delivery = 'toast' | 'modal'

export interface ModalPlan {
  reason: NudgeReason
  intensity: 'shake' | 'quiet'
  delivery: Delivery
  itemId?: string
  slot?: string
  priority: number
}

export interface StripModel {
  todayCount: number
  line: string
  /** The open item the line is about, when the line names one. */
  focusId?: string
  /** A quiet follow-up line shown after 75% of the wait has passed. */
  secondaryLine?: string
  /** An expired follow-up replaces the top task but never creates a nudge. */
  followUpId?: string
  followUpDue: boolean
  alert: boolean
  meetingMute: boolean
  /** Set when the mic or camera turned meeting mute on. */
  muteNote?: string
  hotFuse: boolean
  /** Kind of the task the strip can mark done, when there is one. */
  focusKind?: Kind
  /** Deadline clock for the strip task, for example "6pm" or "tom 6pm". */
  focusWhen?: string
}

export interface Evaluation {
  strip: StripModel
  modal: ModalPlan | null
}

export interface NudgeMessage {
  headline: string
  detail?: string
  snoozeLine?: string
}

export interface NudgePresentation {
  reason: NudgeReason
  intensity: 'shake' | 'quiet'
  item: Item | null
  message: NudgeMessage
  allowRoll: boolean
  pruneItems: Item[]
  askNextStep: boolean
  snoozesToday: number
  ignoresMute: boolean
}

export interface SnoozeOption {
  choice: SnoozeChoice
  label: string
  hint: string
  until: string
}

export type DataAction =
  | {
      type: 'add'
      kind: Kind
      text: string
      cutoff?: string
      dueAt?: string
      consequence?: string
      targetDate?: string
      nextStep?: string
    }
  | { type: 'done'; id: string }
  | { type: 'undo-done'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'snooze'; id: string; choice: SnoozeChoice }
  | { type: 'roll'; id: string }
  | { type: 'keep'; id: string }
  | { type: 'make-today'; id: string }
  | { type: 'ack-morning' }
  | { type: 'toggle-mute' }
  | { type: 'set-autostart'; on: boolean }
  | { type: 'set-auto-mute'; on: boolean }
  | { type: 'set-business-days'; on: boolean }
  | { type: 'set-theme'; theme: ThemeChoice }
  | { type: 'push-tomorrow'; id: string }
  | { type: 'edit-item'; id: string; text: string; kind: Kind; deadline?: string }
  | { type: 'set-next-step'; id: string; text: string }
  | { type: 'spawn-today'; id: string; text?: string }
  | { type: 'check-in'; id: string; text: string }
  | { type: 'snooze-prune'; choice: SnoozeChoice }
  /** Without a scope this reorders All (and the strip). With one, only that kind's tab. */
  | { type: 'reorder'; id: string; toIndex: number; scope?: Kind }
  | { type: 'assign'; id: string; followUpAt: string }
  | { type: 'unassign'; id: string }
  | { type: 'add-recurring'; template: RecurringDraft }
  | { type: 'toggle-recurring'; id: string }
  | { type: 'delete-recurring'; id: string }
  | { type: 'set-cutoff'; id: string; at: string }
  /** Move an open task to another kind. Dates that the new kind needs are filled in. */
  | { type: 'set-kind'; id: string; kind: Kind }

export type Action =
  | DataAction
  | { type: 'set-expanded'; expanded: boolean }
  | { type: 'minimize' }
  | { type: 'hide' }
  | { type: 'quit' }

export interface HostSnapshot {
  state: PersistedState
  expanded: boolean
  debug: boolean
  loadError?: string
  trayOk: boolean
  shakeNonce: number
}

export interface NagApi {
  getSnapshot: () => Promise<HostSnapshot>
  act: (action: Action) => Promise<HostSnapshot>
  checkUpdate: () => Promise<string>
  onSnapshot: (cb: (snapshot: HostSnapshot) => void) => () => void
}

export const IPC = {
  get: 'nag:get',
  act: 'nag:act',
  state: 'nag:state',
  checkUpdate: 'nag:check-update',
} as const

export const HOTKEY = 'CommandOrControl+Shift+Space'
export const HOTKEY_LABEL = 'Ctrl+Shift+Space'
