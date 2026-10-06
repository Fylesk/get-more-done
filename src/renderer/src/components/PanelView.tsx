import { useEffect, useRef, useState } from 'react'
import type { Action, HostSnapshot, Item, Kind, NudgePresentation, PersistedState, SnoozeChoice } from '@shared/types'
import { HOTKEY_LABEL } from '@shared/types'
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
import { calendarDaysFrom, dayKey, formatClock } from '@shared/time'
import { Button } from '@/components/ui/button'
import { Composer } from '@/components/Composer'
import { CountTick } from '@/components/CountTick'
import { FlashBar } from '@/components/FlashBar'
import { NudgeView } from '@/components/NudgeView'
import { WindowControls } from '@/components/WindowControls'
import { cn } from '@/lib/utils'

const KIND_BY_KEY: Kind[] = ['today', 'loose', 'short-fuse', 'objective']
const SNOOZE_BY_KEY: Record<string, SnoozeChoice> = {
  '1': '10m',
  '2': '1h',
  '3': 'after-lunch',
  '4': 'tomorrow-morning',
}

const ORDER: Kind[] = ['today', 'short-fuse', 'loose', 'objective']

const SECTION: Record<Kind, string> = {
  today: 'TODAY',
  'short-fuse': 'SHORT FUSE',
  loose: 'LOOSE',
  objective: 'OBJECTIVE',
}

type View = 'all' | Kind | 'done'

const TABS: { id: View; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'short-fuse', label: 'Fuse' },
  { id: 'loose', label: 'Loose' },
  { id: 'objective', label: 'Goals' },
  { id: 'done', label: 'Done' },
]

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
  onAct,
}: {
  host: HostSnapshot
  now: Date
  nudge: NudgePresentation | null
  morning: boolean
  onAct: (action: Action) => void
}) {
  const { state, debug, trayOk } = host
  const rules = ruleOptionsFromDebug(debug)
  const groups = groupOpen(state.items)
  const ordered = orderedOpen(state.items)
  const done = recentlyDone(state.items, now)
  const [view, setView] = useState<View>('all')
  const visibleKinds = view === 'all' ? ORDER : view === 'done' ? [] : [view]
  const flat = view === 'all' ? ordered : view === 'done' ? [] : groups[view]
  const [selectedId, setSelectedId] = useState<string | null>(flat[0]?.id ?? null)
  const [kind, setKind] = useState<Kind>('today')
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null)
  const [exiting, setExiting] = useState<Record<string, ExitKind>>({})
  const exitingRef = useRef<Record<string, ExitKind>>({})
  const [slamming, setSlamming] = useState(false)
  const slamLock = useRef(false)
  const [intakeId, setIntakeId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pile = loosePile(state.items)
  const openCount = ORDER.reduce((sum, section) => sum + groups[section].length, 0)
  const collapsible = canCollapse(state, now)

  const ledger = ledgerParts(state, now)

  function queueExit(id: string, kind: ExitKind, action: Action) {
    if (exitingRef.current[id]) return
    const ms = kind === 'done' ? 280 : kind === 'snooze' ? 220 : kind === 'cut' ? 240 : 180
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
    queueExit(id, 'done', { type: 'done', id })
  }

  function landStep(id: string, text?: string) {
    setIntakeId(id)
    window.setTimeout(() => setIntakeId((current) => (current === id ? null : current)), 400)
    onAct(text === undefined ? { type: 'spawn-today', id } : { type: 'spawn-today', id, text })
  }

  const counts: Record<View, number> = {
    all: openCount,
    today: groups.today.length,
    'short-fuse': groups['short-fuse'].length,
    loose: groups.loose.length,
    objective: groups.objective.length,
    done: done.length,
  }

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
        setKind(KIND_BY_KEY[Number(event.key) - 1])
        inputRef.current?.focus()
      } else if (event.key === 'n') {
        inputRef.current?.focus()
      } else if (
        selectedId &&
        view !== 'done' &&
        event.shiftKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'K' || event.key === 'J')
      ) {
        event.preventDefault()
        const direction = event.key === 'ArrowUp' || event.key === 'K' ? 'up' : 'down'
        onAct({
          type: 'move',
          id: selectedId,
          direction,
          scope: view === 'all' ? undefined : view,
        })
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
  }, [answerDone, collapsible, flat, nudge, now, onAct, queueExit, selectedId, snoozeFor, view])

  function renderItem(item: Item, index: number, total: number) {
    const selected = item.id === selectedId
    const exit = exiting[item.id]
    const choices = snoozeOptions(item.snoozeDay === dayKey(now) ? item.snoozesToday : 0, now, rules)
    return (
      <li
        key={item.id}
        className={cn(
          selected && 'bg-paper/5',
          exit === 'snooze' && 'nag-snooze-exit',
          exit === 'cut' && 'nag-row-collapse',
          exit === 'keep' && 'nag-keep-exit',
        )}
      >
        <div className="flex items-start gap-2 border-b border-paper/10 py-1.5" onClick={() => setSelectedId(item.id)}>
          <div className="mt-0.5 flex flex-col">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-5 w-6 px-0 font-mono text-[11px]"
              disabled={index === 0}
              aria-label="Move up"
              onClick={(event) => {
                event.stopPropagation()
                onAct({ type: 'move', id: item.id, direction: 'up', scope: view === 'all' ? undefined : item.kind })
              }}
            >
              ↑
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-5 w-6 px-0 font-mono text-[11px]"
              disabled={index >= total - 1}
              aria-label="Move down"
              onClick={(event) => {
                event.stopPropagation()
                onAct({ type: 'move', id: item.id, direction: 'down', scope: view === 'all' ? undefined : item.kind })
              }}
            >
              ↓
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="mt-0.5 h-7 px-2"
            onClick={(event) => {
              event.stopPropagation()
              answerDone(item.id, false)
            }}
          >
            Done
          </Button>
          <div className="min-w-0 flex-1">
            <p className={cn('text-[15px] leading-5', exit === 'done' && 'text-paper/50 line-through decoration-paper/30')}>
              {item.text}
            </p>
            <p className={`font-mono text-[11px] leading-4 ${exit === 'done' ? 'text-paper/55' : item.rolledDays > 0 ? 'text-signal' : 'text-paper/55'}`}>
              {exit === 'done'
                ? 'DONE'
                : `${view === 'all' ? `${SECTION[item.kind].toLowerCase()} · ` : ''}${itemStatus(item, now)}`}
            </p>
            {intakeId === item.id && <p className="font-mono text-[11px] text-paper/55">→ TODAY</p>}
            {item.consequence && (
              <p className="text-[12px] leading-4 text-paper/45">If this slips: {item.consequence}</p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => setSnoozeFor(snoozeFor === item.id ? null : item.id)}
            >
              Snooze
            </Button>
            {canRoll(item, now) && (
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => onAct({ type: 'roll', id: item.id })}>
                Roll
              </Button>
            )}
            {item.kind === 'objective' && item.nextStep && (
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => landStep(item.id)}>
                On Today
              </Button>
            )}
          </div>
        </div>
        {item.kind === 'loose' && pile.length > 7 && !item.keptAt && (
          <div className="flex gap-1 py-1">
            <Button type="button" size="sm" variant="outline" onClick={() => queueExit(item.id, 'cut', { type: 'make-today', id: item.id })}>
              Today
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => queueExit(item.id, 'cut', { type: 'delete', id: item.id })}>
              Delete
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => queueExit(item.id, 'keep', { type: 'keep', id: item.id })}>
              Keep
            </Button>
          </div>
        )}
        {snoozeFor === item.id && (
          <div className="flex flex-wrap gap-1 pb-2">
            {choices.map((choice, index) => (
              <Button
                key={choice.choice}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSnoozeFor(null)
                  queueExit(item.id, 'snooze', { type: 'snooze', id: item.id, choice: choice.choice })
                }}
              >
                <span className="font-mono text-[10px] opacity-60">{index + 1}</span>
                {choice.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => queueExit(item.id, 'cut', { type: 'delete', id: item.id })}
            >
              Delete
            </Button>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="flex h-full flex-col bg-ink text-paper">
      <header className="drag flex items-center justify-between gap-2 border-b border-paper/15 py-1 pl-3 pr-1">
        <div className="min-w-0 flex-1">
          <span className="font-mono text-[12px] tracking-[0.18em]">WORK NAG</span>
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
            className="no-drag h-7"
            onClick={() => onAct({ type: 'toggle-mute' })}
          >
            {state.meetingMute ? 'In a meeting' : 'Meeting mute'}
          </Button>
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
            <div className="no-drag flex items-center justify-between gap-3 border-b border-paper/15 px-3 py-2">
              <p className="text-sm">Morning. Look once.</p>
              <Button size="sm" onClick={() => onAct({ type: 'ack-morning' })}>
                I've seen it
              </Button>
            </div>
          )}
          <nav className="no-drag grid grid-cols-6 border-b border-paper/15" aria-label="Show">
            {TABS.map((tab) => {
              const active = tab.id === view
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setView(tab.id)}
                  className={`flex flex-col items-center gap-0.5 border-b-2 py-1.5 text-[12px] ${
                    active ? 'border-signal text-paper' : 'border-transparent text-paper/55 hover:text-paper'
                  }`}
                >
                  <CountTick token={counts[tab.id]} className="font-mono text-[15px] leading-none">
                    {counts[tab.id]}
                  </CountTick>
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="no-drag min-h-0 flex-1 overflow-y-auto px-3 py-2">
            {view === 'done' ? (
              done.length === 0 ? (
                <p className="py-6 text-sm leading-relaxed text-paper/70">Nothing finished this week yet.</p>
              ) : (
                <ul>
                  {done.map((item) => (
                    <li key={item.id} className="flex items-start gap-2 border-b border-paper/10 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] leading-5 text-paper/60 line-through decoration-paper/30">{item.text}</p>
                        <p className="font-mono text-[11px] leading-4 text-paper/45">
                          {SECTION[item.kind].toLowerCase()} · {doneWhen(item, now)}
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => onAct({ type: 'undo-done', id: item.id })}>
                        Undo
                      </Button>
                    </li>
                  ))}
                </ul>
              )
            ) : flat.length === 0 ? (
              <p className="py-6 text-sm leading-relaxed text-paper/70">
                {view === 'all'
                  ? 'Nothing that can hurt you today. Add a line before it slips.'
                  : `No open ${TABS.find((tab) => tab.id === view)?.label.toLowerCase()} items.`}
              </p>
            ) : view === 'all' ? (
              <ul>{flat.map((item, index) => renderItem(item, index, flat.length))}</ul>
            ) : (
              visibleKinds.map((section) => {
                const items = groups[section]
                if (items.length === 0) return null
                return (
                  <section key={section} className="mb-3">
                    <ul>{items.map((item, index) => renderItem(item, index, items.length))}</ul>
                  </section>
                )
              })
            )}
          </div>
          <Composer
            now={now}
            kind={kind}
            onKind={setKind}
            inputRef={inputRef}
            onAdd={(draft) => onAct({ type: 'add', ...draft })}
          />
        </>
      )}

      <footer className="no-drag flex items-center justify-between gap-2 border-t border-paper/10 px-3 py-1.5 font-mono text-[10px] tracking-wide text-paper/45">
        <span className="truncate">
          {nudge
            ? 'd done · r roll · 1–4 snooze'
            : morning
              ? "Look once, then I've seen it"
              : `${HOTKEY_LABEL} · [ ] tabs · x done · shift+↑↓ sort · s snooze`}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {debug && <span className="text-signal">DEBUG</span>}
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
