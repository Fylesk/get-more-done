import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Action, HostSnapshot, Item, Kind, NudgePresentation, PersistedState, SnoozeChoice } from '@shared/types'
import { HOTKEY_LABEL, KIND_LABEL, KINDS } from '@shared/types'
import {
  canCollapse,
  canRoll,
  groupOpen,
  itemStatus,
  ledgerFor,
  loosePile,
  orderedOpen,
  parkedToday,
  recentlyDone,
  ruleOptionsFromDebug,
  snoozeOptions,
} from '@shared/urgency'
import { pickDoneLine } from '@shared/doneLines'
import { calendarDaysFrom, dateInputValue, dayKey, formatClock, fromDateAndTime, timeInputValue } from '@shared/time'
import {
  ArrowUpToLine,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  GripVertical,
  Mic,
  MessageCircle,
  Repeat2,
  RotateCcw,
  UserRoundPlus,
  Video,
  List,
  Pin,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Composer } from '@/components/Composer'
import { CountTick } from '@/components/CountTick'
import { FlashBar } from '@/components/FlashBar'
import { FollowUpPicker } from '@/components/FollowUpPicker'
import { KindIcon } from '@/components/KindIcon'
import { Mark } from '@/components/Mark'
import { NudgeView } from '@/components/NudgeView'
import { RecurringView } from '@/components/RecurringView'
import { WindowControls } from '@/components/WindowControls'
import { cn } from '@/lib/utils'
import { assignedItems, followUpStatus } from '@shared/followUps'

const KIND_BY_KEY: Kind[] = KINDS
const SNOOZE_BY_KEY: Record<string, SnoozeChoice> = {
  '1': '10m',
  '2': '1h',
  '3': 'after-lunch',
  '4': 'tomorrow-morning',
}

type View = 'all' | Kind | 'assigned' | 'recurring' | 'done'

const TABS: { id: View; label: string }[] = [
  { id: 'all', label: 'All' },
  ...KINDS.map((kind) => ({ id: kind, label: KIND_LABEL[kind] })),
  { id: 'assigned', label: 'Assigned' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'done', label: 'Done' },
]

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

function SortableRow({
  id,
  disabled,
  className,
  children,
}: {
  id: string
  disabled?: boolean
  className?: string
  children: (dragging: boolean, handle: Record<string, unknown>) => ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  }
  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        className,
        isDragging &&
          'relative z-10 cursor-grabbing bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.45),0_0_0_1px_var(--color-signal)]',
      )}
    >
      {children(isDragging, { ...attributes, ...listeners })}
    </li>
  )
}

function TabIcon({ view, className }: { view: View; className?: string }) {
  const props = { size: 14, strokeWidth: 2.25, className, 'aria-hidden': true }
  if (view === 'all') return <List {...props} />
  if (view === 'assigned') return <UserRoundPlus {...props} />
  if (view === 'recurring') return <Repeat2 {...props} />
  if (view === 'done') return <CheckCheck {...props} />
  return <KindIcon kind={view} {...props} />
}

function EmptyNote({
  icon: Icon,
  kind,
  children,
}: {
  icon?: LucideIcon
  kind?: Kind
  children: string
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-paper/[0.06] text-paper/45">
        {kind ? <KindIcon kind={kind} size={18} strokeWidth={2} /> : Icon ? <Icon size={18} strokeWidth={2} aria-hidden /> : null}
      </span>
      <p className="max-w-[18rem] text-sm leading-relaxed text-paper/60">{children}</p>
    </div>
  )
}

function RowAction({
  icon: Icon,
  label,
  onClick,
  active,
  className,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  className?: string
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className={cn('h-7 w-7 text-paper/55', active && 'bg-paper/10 text-paper', className)}
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      <Icon size={15} strokeWidth={2.25} />
    </Button>
  )
}

function KindPicker({ current, onPick }: { current: Kind; onPick: (kind: Kind) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1 pb-2 pl-[3.25rem] pr-1.5" role="group" aria-label="Category">
      {KINDS.map((kind) => (
        <Button
          key={kind}
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={kind === current}
          className={cn('h-7 gap-1.5', kind === current ? 'border-signal bg-signal/15 text-paper hover:border-signal' : 'text-paper/65')}
          onClick={() => onPick(kind)}
        >
          <KindIcon kind={kind} size={13} strokeWidth={2.25} className={kind === current ? 'text-signal' : undefined} />
          {KIND_LABEL[kind]}
        </Button>
      ))}
    </div>
  )
}

type ExitKind = 'done' | 'snooze' | 'cut' | 'keep'

function ledgerParts(state: PersistedState, now: Date): { text: string; signal: boolean }[] | null {
  const ledger = ledgerFor(state, now)
  const parked = parkedToday(state.items, now)
  if (ledger.finished + ledger.rolled + ledger.cutLoose + ledger.stepsOnToday + parked === 0) return null
  const parts = [
    { text: `${ledger.finished} finished`, signal: false },
    { text: `${ledger.rolled} rolled`, signal: ledger.rolled > 0 },
  ]
  if (parked > 0) parts.push({ text: `${parked} parked`, signal: true })
  if (ledger.cutLoose > 0) parts.push({ text: `${ledger.cutLoose} cut loose`, signal: false })
  if (ledger.stepsOnToday > 0) {
    const count = ledger.stepsOnToday
    parts.push({ text: `${count} ${count === 1 ? 'step' : 'steps'} on Today`, signal: false })
  }
  return parts
}

function doneWhen(item: Item, now: Date): string {
  if (!item.doneAt) return ''
  const at = new Date(item.doneAt)
  const days = calendarDaysFrom(at, now)
  if (days <= 0) return `done ${formatClock(at)}`
  if (days === 1) return 'done yesterday'
  return `done ${days} days ago`
}

export function PanelView({
  host,
  now,
  nudge,
  morning,
  showAssigned,
  onAct,
}: {
  host: HostSnapshot
  now: Date
  nudge: NudgePresentation | null
  morning: boolean
  showAssigned?: boolean
  onAct: (action: Action) => void
}) {
  const { state, debug, trayOk } = host
  const rules = ruleOptionsFromDebug(debug)
  const groups = groupOpen(state.items)
  const ordered = orderedOpen(state.items)
  const assigned = assignedItems(state.items)
  const done = recentlyDone(state.items, now)
  const [view, setView] = useState<View>('all')
  const [dropOrder, setDropOrder] = useState<{ view: View; ids: string[] } | null>(null)
  const allVisual = [...KINDS.flatMap((section) => groups[section]), ...assigned]
  const base =
    view === 'all' ? allVisual : view === 'assigned' ? assigned : view === 'done' || view === 'recurring' ? [] : groups[view]
  const flat =
    dropOrder && dropOrder.view === view
      ? base.slice().sort((a, b) => dropOrder.ids.indexOf(a.id) - dropOrder.ids.indexOf(b.id))
      : base
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const [selectedId, setSelectedId] = useState<string | null>(flat[0]?.id ?? null)
  const [kind, setKind] = useState<Kind>('today')
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null)
  const [assignFor, setAssignFor] = useState<string | null>(null)
  const [kindFor, setKindFor] = useState<string | null>(null)
  const [cutoffFor, setCutoffFor] = useState<string | null>(null)
  const [exiting, setExiting] = useState<Record<string, ExitKind>>({})
  const exitingRef = useRef<Record<string, ExitKind>>({})
  const [slamming, setSlamming] = useState(false)
  const slamLock = useRef(false)
  const cheerRef = useRef<Record<string, string>>({})
  const [intakeId, setIntakeId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pile = loosePile(state.items)
  const openCount = KINDS.reduce((sum, section) => sum + groups[section].length, 0)
  const collapsible = canCollapse(state, now)

  const ledger = ledgerParts(state, now)

  function queueExit(id: string, kind: ExitKind, action: Action) {
    if (exitingRef.current[id]) return
    const ms = kind === 'done' ? 820 : kind === 'snooze' ? 220 : kind === 'cut' ? 240 : 180
    exitingRef.current = { ...exitingRef.current, [id]: kind }
    setExiting(exitingRef.current)
    window.setTimeout(() => {
      const next = { ...exitingRef.current }
      delete next[id]
      exitingRef.current = next
      setExiting(next)
      onAct(action)
    }, ms)
  }

  function answerDone(id: string, fromNudge: boolean) {
    if (fromNudge) {
      if (slamLock.current) return
      slamLock.current = true
      setSlamming(true)
      window.setTimeout(() => {
        slamLock.current = false
        setSlamming(false)
        onAct({ type: 'done', id })
      }, 180)
      return
    }
    if (!cheerRef.current[id]) cheerRef.current[id] = pickDoneLine()
    queueExit(id, 'done', { type: 'done', id })
  }

  function landStep(id: string, text?: string) {
    setIntakeId(id)
    window.setTimeout(() => setIntakeId((current) => (current === id ? null : current)), 400)
    onAct(text === undefined ? { type: 'spawn-today', id } : { type: 'spawn-today', id, text })
  }

  function reorder(id: string, toIndex: number, scope?: Kind) {
    if (view === 'done' || view === 'assigned' || view === 'recurring') return
    onAct({ type: 'reorder', id, toIndex, scope: scope ?? (view === 'all' ? undefined : view) })
  }

  function onDragEnd(event: DragEndEvent, ids = flat.map((item) => item.id), scope?: Kind) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0 || from === to) return
    if (!scope) {
      const next = ids.slice()
      next.splice(from, 1)
      next.splice(to, 0, String(active.id))
      setDropOrder({ view, ids: next })
    }
    const section = scope ?? (view === 'today' || view === 'short-fuse' || view === 'loose' || view === 'objective' ? view : undefined)
    onAct({ type: 'reorder', id: String(active.id), toIndex: to, scope: section })
  }

  useEffect(() => {
    setDropOrder(null)
  }, [state.items])

  const counts: Record<View, number> = {
    all: openCount + assigned.length,
    today: groups.today.length,
    'short-fuse': groups['short-fuse'].length,
    loose: groups.loose.length,
    objective: groups.objective.length,
    assigned: assigned.length,
    recurring: state.recurring.filter((template) => !template.paused).length,
    done: done.length,
  }

  useEffect(() => {
    if (showAssigned) setView('assigned')
  }, [showAssigned])

  useEffect(() => {
    if (!nudge) inputRef.current?.focus()
  }, [nudge])

  useEffect(() => {
    if (selectedId && flat.some((item) => item.id === selectedId)) return
    setSelectedId(flat[0]?.id ?? null)
  }, [flat, selectedId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if ((event.ctrlKey || event.metaKey) && KIND_BY_KEY[Number(event.key) - 1]) {
        event.preventDefault()
        setKind(KIND_BY_KEY[Number(event.key) - 1])
        return
      }
      if (nudge) {
        if (typing) return
        const choice = SNOOZE_BY_KEY[event.key]
        if (choice) {
          event.preventDefault()
          if (nudge.reason === 'loose-prune' || !nudge.item) onAct({ type: 'snooze-prune', choice })
          else onAct({ type: 'snooze', id: nudge.item.id, choice })
        } else if ((event.key === 'd' || event.key === 'x') && nudge.item) {
          event.preventDefault()
          answerDone(nudge.item.id, true)
        } else if (event.key === 'r' && nudge.allowRoll && nudge.item) {
          event.preventDefault()
          onAct({ type: 'roll', id: nudge.item.id })
        }
        return
      }
      if (event.key === 'Escape' && !typing && collapsible) {
        event.preventDefault()
        onAct({ type: 'set-expanded', expanded: false })
        return
      }
      if (typing) return
      if (event.key === '[' || event.key === ']') {
        event.preventDefault()
        const index = TABS.findIndex((tab) => tab.id === view)
        const next = (index + (event.key === ']' ? 1 : TABS.length - 1)) % TABS.length
        setView(TABS[next].id)
      } else if (event.key === 'm') {
        event.preventDefault()
        onAct({ type: 'toggle-mute' })
      } else if (KIND_BY_KEY[Number(event.key) - 1] && !event.altKey && !snoozeFor) {
        const nextKind = KIND_BY_KEY[Number(event.key) - 1]
        if (kindFor) {
          event.preventDefault()
          onAct({ type: 'set-kind', id: kindFor, kind: nextKind })
          setKindFor(null)
          return
        }
        setKind(nextKind)
        inputRef.current?.focus()
      } else if (event.key === 'Delete' && selectedId && view !== 'done' && view !== 'recurring') {
        event.preventDefault()
        queueExit(selectedId, 'cut', { type: 'delete', id: selectedId })
      } else if (event.key === 'n') {
        inputRef.current?.focus()
      } else if (
        selectedId &&
        view !== 'done' &&
        view !== 'assigned' &&
        view !== 'recurring' &&
        event.shiftKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'K' || event.key === 'J')
      ) {
        event.preventDefault()
        const selected = state.items.find((item) => item.id === selectedId)
        if (!selected || selected.assignedAt) return
        const pool = view === 'all' ? groups[selected.kind] : flat
        const index = pool.findIndex((item) => item.id === selectedId)
        if (index >= 0) reorder(selectedId, index + (event.key === 'ArrowUp' || event.key === 'K' ? -1 : 1), view === 'all' ? selected.kind : undefined)
      } else if (event.key === 'j' || event.key === 'ArrowDown' || event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault()
        const index = Math.max(0, flat.findIndex((item) => item.id === selectedId))
        const next = event.key === 'j' || event.key === 'ArrowDown' ? index + 1 : index - 1
        const item = flat[(next + flat.length) % Math.max(flat.length, 1)]
        if (item) setSelectedId(item.id)
      } else if ((event.key === 'x' || event.key === 'd') && selectedId) {
        event.preventDefault()
        answerDone(selectedId, false)
      } else if (event.key === 's' && selectedId) {
        event.preventDefault()
        setSnoozeFor((current) => (current === selectedId ? null : selectedId))
      } else if (event.key === 'r' && selectedId) {
        const item = flat.find((entry) => entry.id === selectedId)
        if (item && canRoll(item, now)) onAct({ type: 'roll', id: selectedId })
      } else if (SNOOZE_BY_KEY[event.key] && snoozeFor) {
        event.preventDefault()
        const id = snoozeFor
        setSnoozeFor(null)
        queueExit(id, 'snooze', { type: 'snooze', id, choice: SNOOZE_BY_KEY[event.key] })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answerDone, collapsible, flat, kindFor, nudge, now, onAct, queueExit, reorder, selectedId, snoozeFor, view])

  function renderItem(item: Item, index: number) {
    const selected = item.id === selectedId
    const exit = exiting[item.id]
    const choices = snoozeOptions(item.snoozeDay === dayKey(now) ? item.snoozesToday : 0, now, rules)
    const onStrip = item.id === ordered[0]?.id
    return (
      <SortableRow
        key={item.id}
        id={item.id}
        disabled={!!exit}
        className={cn(
          'group rounded-lg transition-colors',
          selected ? 'bg-paper/[0.07]' : 'hover:bg-paper/[0.04]',
          exit === 'done' && 'relative nag-done-exit',
          exit === 'snooze' && 'nag-snooze-exit',
          exit === 'cut' && 'nag-row-collapse',
          exit === 'keep' && 'nag-keep-exit',
        )}
      >
        {(dragging, handle) => (
        <>
        {exit === 'done' && (
          <div className="nag-done-banner pointer-events-none absolute inset-0 z-10 flex items-center justify-end rounded-lg bg-signal pr-4 text-ink">
            <span className="text-[15px] font-semibold tracking-tight">{cheerRef.current[item.id]}</span>
          </div>
        )}
        <div className="flex items-center gap-2 py-2 pl-1 pr-1.5" onClick={() => setSelectedId(item.id)}>
          <button
            type="button"
            className={cn(
              'no-drag flex h-8 w-5 shrink-0 cursor-grab items-center justify-center text-paper/40 active:cursor-grabbing',
              dragging ? 'text-signal opacity-100' : selected ? 'opacity-70' : 'opacity-0 group-hover:opacity-70',
            )}
            title="Drag to reorder"
            aria-label="Drag to reorder"
            {...handle}
          >
            <GripVertical size={15} strokeWidth={2.25} />
          </button>

          <button
            type="button"
            title="Done (x)"
            aria-label={`Done: ${item.text}`}
            className={cn(
              'no-drag flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
              exit === 'done'
                ? 'border-signal bg-signal text-ink'
                : 'border-paper/30 text-transparent hover:border-signal hover:bg-signal/10 hover:text-signal',
            )}
            onClick={(event) => {
              event.stopPropagation()
              answerDone(item.id, false)
            }}
          >
            <Check size={13} strokeWidth={3} />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p
                className={cn(
                  'truncate text-[15px] font-medium leading-5',
                  exit === 'done' && 'text-paper/50 line-through decoration-paper/30',
                )}
              >
                {item.text}
              </p>
              {onStrip && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-signal/15 px-1.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.12em] text-signal">
                  <Pin size={9} strokeWidth={2.75} aria-hidden />
                  ON STRIP
                </span>
              )}
            </div>
            <p
              className={cn(
                'mt-0.5 flex items-center gap-1.5 font-mono text-[11px] leading-4',
                exit !== 'done' && item.rolledDays > 0 ? 'text-signal' : 'text-paper/50',
              )}
            >
              {exit === 'done' ? (
                'DONE'
              ) : (
                <>
                  {cutoffFor === item.id && item.kind === 'today' && item.cutoff ? (
                    <input
                      type="time"
                      autoFocus
                      aria-label="Cutoff"
                      defaultValue={timeInputValue(new Date(item.cutoff))}
                      className="no-drag h-6 w-28 rounded border border-signal bg-ink px-1 text-[11px] text-paper outline-none"
                      onPointerDown={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setCutoffFor(null)
                      }}
                      onChange={(event) => {
                        const next = fromDateAndTime(dateInputValue(new Date(item.cutoff!)), event.target.value)
                        if (!next) return
                        onAct({ type: 'set-cutoff', id: item.id, at: next.toISOString() })
                        setCutoffFor(null)
                      }}
                    />
                  ) : cutoffFor === item.id && item.kind === 'short-fuse' && item.dueAt ? (
                    <input
                      type="datetime-local"
                      autoFocus
                      aria-label="Due"
                      defaultValue={`${dateInputValue(new Date(item.dueAt))}T${timeInputValue(new Date(item.dueAt))}`}
                      className="no-drag h-6 w-44 rounded border border-signal bg-ink px-1 text-[11px] text-paper outline-none"
                      onPointerDown={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setCutoffFor(null)
                      }}
                      onChange={(event) => {
                        const next = new Date(event.target.value)
                        if (!Number.isFinite(next.getTime())) return
                        onAct({ type: 'set-cutoff', id: item.id, at: next.toISOString() })
                        setCutoffFor(null)
                      }}
                    />
                  ) : item.kind === 'today' || item.kind === 'short-fuse' ? (
                    <button
                      type="button"
                      className="no-drag flex min-w-0 items-center gap-1.5 text-left underline decoration-transparent underline-offset-2 hover:decoration-current"
                      title="Change the cutoff"
                      onPointerDown={(event) => {
                        event.stopPropagation()
                        setCutoffFor(item.id)
                      }}
                    >
                      <span className="truncate">{itemStatus(item, now)}</span>
                    </button>
                  ) : (
                    <span className="truncate">{itemStatus(item, now)}</span>
                  )}
                </>
              )}
            </p>
            {intakeId === item.id && <p className="font-mono text-[11px] text-paper/55">→ TODAY</p>}
            {item.consequence && (
              <p className="mt-0.5 text-[12px] leading-4 text-paper/45">If this slips: {item.consequence}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <RowAction
              icon={UserRoundPlus}
              label="Assign to someone"
              active={assignFor === item.id}
              onClick={() => {
                setSnoozeFor(null)
                setKindFor(null)
                setAssignFor(assignFor === item.id ? null : item.id)
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={cn('no-drag h-7 w-7 text-paper/55', kindFor === item.id && 'bg-paper/10 text-paper')}
              title="Change category"
              aria-label="Change category"
              aria-expanded={kindFor === item.id}
              onClick={(event) => {
                event.stopPropagation()
                setSelectedId(item.id)
                setSnoozeFor(null)
                setAssignFor(null)
                setKindFor(kindFor === item.id ? null : item.id)
              }}
            >
              <KindIcon kind={item.kind} size={15} strokeWidth={2.25} />
            </Button>
            {item.kind === 'objective' && item.nextStep && (
              <RowAction icon={ArrowUpToLine} label="Put the next step on Today" onClick={() => landStep(item.id)} />
            )}
            {canRoll(item, now) && (
              <RowAction icon={CalendarClock} label="Roll to tomorrow (r)" onClick={() => onAct({ type: 'roll', id: item.id })} />
            )}
            <RowAction
              icon={Clock}
              label="Snooze (s)"
              active={snoozeFor === item.id}
              onClick={() => {
                setAssignFor(null)
                setKindFor(null)
                setSnoozeFor(snoozeFor === item.id ? null : item.id)
              }}
            />
            <RowAction
              icon={Trash2}
              label="Delete"
              className="hover:text-signal"
              onClick={() => queueExit(item.id, 'cut', { type: 'delete', id: item.id })}
            />
          </div>
        </div>

        {assignFor === item.id && (
          <FollowUpPicker
            now={now}
            onCancel={() => setAssignFor(null)}
            onPick={(followUpAt) => {
              setAssignFor(null)
              onAct({ type: 'assign', id: item.id, followUpAt })
            }}
          />
        )}

        {item.kind === 'loose' && pile.length > 7 && !item.keptAt && (
          <div className="flex gap-1 pb-2 pl-[3.25rem]">
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5" onClick={() => queueExit(item.id, 'cut', { type: 'make-today', id: item.id })}>
              <KindIcon kind="today" size={13} strokeWidth={2.25} />
              Today
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5" onClick={() => queueExit(item.id, 'cut', { type: 'delete', id: item.id })}>
              <Trash2 size={13} strokeWidth={2.25} />
              Delete
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5" onClick={() => queueExit(item.id, 'keep', { type: 'keep', id: item.id })}>
              <Pin size={13} strokeWidth={2.25} />
              Keep
            </Button>
          </div>
        )}

        {kindFor === item.id && (
          <KindPicker
            current={item.kind}
            onPick={(kind) => {
              setKindFor(null)
              if (kind !== item.kind) onAct({ type: 'set-kind', id: item.id, kind })
            }}
          />
        )}

        {snoozeFor === item.id && (
          <div className="flex flex-wrap items-center gap-1 pb-2 pl-[3.25rem] pr-1.5">
            {choices.map((choice, index) => (
              <Button
                key={choice.choice}
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1.5"
                onClick={() => {
                  setSnoozeFor(null)
                  queueExit(item.id, 'snooze', { type: 'snooze', id: item.id, choice: choice.choice })
                }}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded bg-paper/10 font-mono text-[9px]">{index + 1}</span>
                {choice.label}
              </Button>
            ))}
          </div>
        )}
        </>
        )}
      </SortableRow>
    )
  }

  function renderAssigned(item: Item) {
    const exit = exiting[item.id]
    const due = item.followUpAt ? now.getTime() >= new Date(item.followUpAt).getTime() : false
    return (
      <li
        key={item.id}
        className={cn(
          'relative overflow-hidden rounded-lg border px-2 py-2',
          due ? 'border-signal/65 bg-signal/[0.07]' : 'border-paper/10 bg-paper/[0.035]',
          exit === 'done' && 'nag-done-exit',
        )}
      >
        {exit === 'done' && (
          <div className="nag-done-banner pointer-events-none absolute inset-0 z-10 flex items-center justify-end rounded-lg bg-signal pr-4 text-ink">
            <span className="text-[15px] font-semibold tracking-tight">{cheerRef.current[item.id]}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            title="Done"
            aria-label={`Done: ${item.text}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-paper/30 text-transparent transition-colors hover:border-signal hover:bg-signal/10 hover:text-signal"
            onClick={() => answerDone(item.id, false)}
          >
            <Check size={13} strokeWidth={3} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{item.text}</p>
            <p className={cn('mt-0.5 flex items-center gap-1.5 font-mono text-[11px]', due ? 'text-signal' : 'text-paper/50')}>
              <UserRoundPlus size={11} strokeWidth={2.25} />
              {followUpStatus(item, now)}
            </p>
          </div>
          <RowAction
            icon={MessageCircle}
            label={due ? 'Followed up — set the next reminder' : 'Change follow-up time'}
            active={assignFor === item.id}
            onClick={() => {
              setKindFor(null)
              setAssignFor(assignFor === item.id ? null : item.id)
            }}
          />
          <RowAction icon={RotateCcw} label="Back to me" onClick={() => onAct({ type: 'unassign', id: item.id })} />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={cn('h-7 w-7 text-paper/55', kindFor === item.id && 'bg-paper/10 text-paper')}
            title="Change category"
            aria-label="Change category"
            aria-expanded={kindFor === item.id}
            onClick={() => {
              setAssignFor(null)
              setKindFor(kindFor === item.id ? null : item.id)
            }}
          >
            <KindIcon kind={item.kind} size={15} strokeWidth={2.25} />
          </Button>
          <RowAction
            icon={Trash2}
            label="Delete"
            className="hover:text-signal"
            onClick={() => queueExit(item.id, 'cut', { type: 'delete', id: item.id })}
          />
        </div>
        {kindFor === item.id && (
          <div className="pl-1">
            <KindPicker
              current={item.kind}
              onPick={(kind) => {
                setKindFor(null)
                if (kind !== item.kind) onAct({ type: 'set-kind', id: item.id, kind })
              }}
            />
          </div>
        )}
        {assignFor === item.id && (
          <div className="mt-2">
            <FollowUpPicker
              now={now}
              rescheduling
              onCancel={() => setAssignFor(null)}
              onPick={(followUpAt) => {
                setAssignFor(null)
                onAct({ type: 'assign', id: item.id, followUpAt })
              }}
            />
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="flex h-full flex-col bg-ink text-paper">
      <header className="drag flex items-center justify-between gap-2 border-b border-paper/10 py-2 pl-3 pr-2">
        <Mark size={26} />
        <div className="min-w-0 flex-1">
          <span className="text-[13px] font-semibold tracking-[0.02em]">Work Nag</span>
          {ledger && (
            <p className="truncate font-mono text-[10px] leading-4 tracking-wide text-paper/55">
              <CountTick token={ledger.map((part) => part.text).join('|')}>
                {ledger.map((part, index) => (
                  <span key={part.text}>
                    {index > 0 ? ' · ' : ''}
                    <span className={part.signal ? 'text-signal' : undefined}>{part.text}</span>
                  </span>
                ))}
              </CountTick>
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={state.meetingMute ? 'default' : 'ghost'}
            className="no-drag h-7 max-w-[13rem] gap-1.5 rounded-full px-2.5"
            title={
              state.muteSource === 'auto'
                ? `Muted because: ${state.muteNote ?? 'mic or camera in use'}. Click to unmute for this call (m).`
                : 'Meeting mute (m)'
            }
            onClick={() => onAct({ type: 'toggle-mute' })}
          >
            {state.meetingMute ? (
              state.muteSource === 'auto' ? (
                state.muteNote?.startsWith('Camera') ? <Video size={14} strokeWidth={2.25} /> : <Mic size={14} strokeWidth={2.25} />
              ) : (
                <BellOff size={14} strokeWidth={2.25} />
              )
            ) : (
              <Bell size={14} strokeWidth={2.25} />
            )}
            <span className="truncate">
              {state.meetingMute ? (state.muteSource === 'auto' ? state.muteNote ?? 'In a meeting' : 'In a meeting') : 'Mute'}
            </span>
          </Button>
          <span className="h-5 w-px bg-paper/15" aria-hidden />
          <WindowControls onAct={onAct} canCollapse={collapsible} expanded />
        </div>
      </header>

      {host.loadError && <p className="no-drag border-b border-signal px-3 py-2 text-sm text-signal">{host.loadError}</p>}

      {!nudge && <FlashBar flash={state.flash} />}

      {nudge ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NudgeView
            nudge={nudge}
            now={now}
            rules={rules}
            debug={debug}
            slamming={slamming}
            onDone={(id) => answerDone(id, true)}
            onRoll={(id) => onAct({ type: 'roll', id })}
            onSnooze={(id, choice) => onAct({ type: 'snooze', id, choice })}
            onSnoozePrune={(choice) => onAct({ type: 'snooze-prune', choice })}
            onSpawn={(id, text) => landStep(id, text)}
            onCheckIn={(id, text) => onAct({ type: 'check-in', id, text })}
            onMakeToday={(id) => onAct({ type: 'make-today', id })}
            onDelete={(id) => onAct({ type: 'delete', id })}
            onKeep={(id) => onAct({ type: 'keep', id })}
          />
        </div>
      ) : (
        <>
          {morning && (
            <div className="no-drag mx-3 mt-2 flex items-center justify-between gap-3 rounded-lg bg-paper/[0.06] py-2 pl-3 pr-2">
              <p className="flex items-center gap-2 text-sm">
                <KindIcon kind="today" size={15} strokeWidth={2.25} className="text-signal" />
                Morning. Look once.
              </p>
              <Button size="sm" className="h-7 gap-1.5 rounded-full" onClick={() => onAct({ type: 'ack-morning' })}>
                <Check size={14} strokeWidth={2.75} />
                I've seen it
              </Button>
            </div>
          )}
          <nav className="no-drag mx-3 mt-2 grid grid-cols-8 gap-0.5 rounded-lg bg-paper/[0.05] p-1" aria-label="Show">
            {TABS.map((tab) => {
              const active = tab.id === view
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  title={`${tab.label} ([ ])`}
                  onClick={() => setView(tab.id)}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] font-medium transition-colors',
                    active ? 'bg-ink text-paper shadow-[0_0_0_1px_rgba(243,236,223,0.12)]' : 'text-paper/50 hover:bg-paper/[0.06] hover:text-paper',
                  )}
                >
                  <span className="flex items-center gap-1">
                    <TabIcon view={tab.id} className={active ? 'text-signal' : undefined} />
                    <CountTick token={counts[tab.id]} className="font-mono text-[13px] leading-none">
                      {counts[tab.id]}
                    </CountTick>
                  </span>
                  <span className="max-w-full truncate">{tab.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="no-drag min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {view === 'recurring' ? (
              <RecurringView
                now={now}
                templates={state.recurring}
                onAdd={(template) => onAct({ type: 'add-recurring', template })}
                onToggle={(id) => onAct({ type: 'toggle-recurring', id })}
                onDelete={(id) => onAct({ type: 'delete-recurring', id })}
              />
            ) : view === 'done' ? (
              done.length === 0 ? (
                <EmptyNote icon={CheckCheck}>Nothing finished this week yet.</EmptyNote>
              ) : (
                <ul>
                  {done.map((item) => (
                    <li key={item.id} className="group flex items-center gap-2 rounded-lg py-2 pl-7 pr-1.5 hover:bg-paper/[0.04]">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-signal text-ink" aria-hidden>
                        <Check size={13} strokeWidth={3} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] leading-5 text-paper/55 line-through decoration-paper/25">{item.text}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] leading-4 text-paper/40">
                          <KindIcon kind={item.kind} size={11} strokeWidth={2.25} />
                          {doneWhen(item, now)}
                        </p>
                      </div>
                      <RowAction icon={Undo2} label="Undo" onClick={() => onAct({ type: 'undo-done', id: item.id })} />
                    </li>
                  ))}
                </ul>
              )
            ) : view === 'all' ? (
              allVisual.length === 0 ? (
                <EmptyNote icon={List}>Nothing that can hurt you today. Add a line before it slips.</EmptyNote>
              ) : (
                <div>
                  {KINDS.map((section) => {
                    const items = groups[section]
                    if (items.length === 0) return null
                    const ids = items.map((item) => item.id)
                    return (
                      <section key={section} className="mb-4">
                        <h2 className="mb-1 flex items-center gap-2 px-2 font-mono text-[11px] tracking-[0.14em] text-paper/45">
                          <KindIcon kind={section} size={12} strokeWidth={2.25} />
                          {KIND_LABEL[section]}
                          <span className="text-paper/30">{items.length}</span>
                        </h2>
                        <DndContext
                          sensors={sensors}
                          collisionDetection={closestCenter}
                          modifiers={[verticalOnly]}
                          onDragEnd={(event) => onDragEnd(event, ids, section)}
                        >
                          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                            <ul className="flex flex-col gap-0.5">
                              {items.map((item, index) => renderItem(item, index))}
                            </ul>
                          </SortableContext>
                        </DndContext>
                      </section>
                    )
                  })}
                  {assigned.length > 0 && (
                    <section>
                      <h2 className="mb-1 flex items-center gap-2 px-2 font-mono text-[11px] tracking-[0.14em] text-paper/45">
                        <UserRoundPlus size={12} strokeWidth={2.25} />
                        Assigned
                        <span className="text-paper/30">{assigned.length}</span>
                      </h2>
                      <ul className="flex flex-col gap-1">{assigned.map(renderAssigned)}</ul>
                    </section>
                  )}
                </div>
              )
            ) : flat.length === 0 ? (
              <EmptyNote icon={view === 'assigned' ? UserRoundPlus : undefined} kind={view === 'assigned' ? undefined : view}>
                {view === 'assigned'
                  ? 'Nothing is with someone else.'
                  : `No open ${TABS.find((tab) => tab.id === view)?.label.toLowerCase()} items.`}
              </EmptyNote>
            ) : view === 'assigned' ? (
              <ul className="flex flex-col gap-1">{flat.map(renderAssigned)}</ul>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={onDragEnd}>
                <SortableContext items={flat.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                  <ul className="flex flex-col gap-0.5">{flat.map((item, index) => renderItem(item, index))}</ul>
                </SortableContext>
              </DndContext>
            )}
          </div>
          {view !== 'recurring' && (
            <Composer
              now={now}
              kind={kind}
              onKind={setKind}
              inputRef={inputRef}
              onAdd={(draft) => onAct({ type: 'add', ...draft })}
            />
          )}
        </>
      )}

      <footer className="no-drag flex items-center justify-between gap-2 border-t border-paper/10 px-3 py-1.5 font-mono text-[10px] tracking-wide text-paper/40">
        <span className="truncate">
          {nudge
            ? 'd done · r roll · 1–4 snooze'
            : morning
              ? "Look once, then I've seen it"
              : `${HOTKEY_LABEL} · drag to sort · [ ] tabs · x done · del delete · s snooze`}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {debug && <span className="text-signal">DEBUG</span>}
          <button
            type="button"
            className="flex items-center gap-1 hover:text-paper"
            title="Turn meeting mute on while the mic or camera is in use"
            onClick={() => onAct({ type: 'set-auto-mute', on: !state.autoMute })}
          >
            <Mic size={11} strokeWidth={2.25} aria-hidden />
            {state.autoMute ? 'Auto mute' : 'Auto mute off'}
          </button>
          <button type="button" className="hover:text-paper" onClick={() => onAct({ type: 'set-autostart', on: !state.autostart })}>
            {state.autostart ? 'Starts at logon' : 'Logon off'}
          </button>
          {!trayOk && (
            <button type="button" className="text-signal hover:text-paper" onClick={() => onAct({ type: 'quit' })}>
              Quit
            </button>
          )}
        </span>
      </footer>
    </div>
  )
}
