import { useEffect, useRef, useState } from 'react'
import type { Action, HostSnapshot, Kind, NudgePresentation, SnoozeChoice } from '@shared/types'
import { HOTKEY_LABEL } from '@shared/types'
import { canCollapse, canRoll, doneTodayCount, groupOpen, itemStatus, loosePile, ruleOptionsFromDebug, snoozeOptions } from '@shared/urgency'
import { dayKey } from '@shared/time'
import { Button } from '@/components/ui/button'
import { Composer } from '@/components/Composer'
import { NudgeView } from '@/components/NudgeView'

const KIND_BY_KEY: Kind[] = ['today', 'loose', 'short-fuse', 'objective']
const SNOOZE_BY_KEY: Record<string, SnoozeChoice> = {
  '1': '10m',
  '2': '1h',
  '3': 'after-lunch',
  '4': 'tomorrow-morning',
}

const SECTION: Record<Kind, string> = {
  today: 'TODAY',
  'short-fuse': 'SHORT FUSE',
  loose: 'LOOSE',
  objective: 'OBJECTIVE',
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
  const flat = [...groups.today, ...groups['short-fuse'], ...groups.loose, ...groups.objective]
  const [selectedId, setSelectedId] = useState<string | null>(flat[0]?.id ?? null)
  const [kind, setKind] = useState<Kind>('today')
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pile = loosePile(state.items)
  const doneCount = doneTodayCount(state.items, now)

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
          onAct({ type: 'done', id: nudge.item.id })
        } else if (event.key === 'r' && nudge.allowRoll && nudge.item) {
          event.preventDefault()
          onAct({ type: 'roll', id: nudge.item.id })
        }
        return
      }
      if (event.key === 'Escape' && !typing && canCollapse(state, now)) {
        event.preventDefault()
        onAct({ type: 'set-expanded', expanded: false })
        return
      }
      if (typing) return
      if (event.key === 'm') {
        event.preventDefault()
        onAct({ type: 'toggle-mute' })
      } else if (KIND_BY_KEY[Number(event.key) - 1] && !event.altKey) {
        setKind(KIND_BY_KEY[Number(event.key) - 1])
        inputRef.current?.focus()
      } else if (event.key === 'n') {
        inputRef.current?.focus()
      } else if (event.key === 'j' || event.key === 'ArrowDown' || event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault()
        const index = Math.max(0, flat.findIndex((item) => item.id === selectedId))
        const next = event.key === 'j' || event.key === 'ArrowDown' ? index + 1 : index - 1
        const item = flat[(next + flat.length) % Math.max(flat.length, 1)]
        if (item) setSelectedId(item.id)
      } else if ((event.key === 'x' || event.key === 'd') && selectedId) {
        event.preventDefault()
        onAct({ type: 'done', id: selectedId })
      } else if (event.key === 's' && selectedId) {
        event.preventDefault()
        setSnoozeFor((current) => (current === selectedId ? null : selectedId))
      } else if (event.key === 'r' && selectedId) {
        const item = flat.find((entry) => entry.id === selectedId)
        if (item && canRoll(item, now)) onAct({ type: 'roll', id: selectedId })
      } else if (SNOOZE_BY_KEY[event.key] && snoozeFor) {
        event.preventDefault()
        onAct({ type: 'snooze', id: snoozeFor, choice: SNOOZE_BY_KEY[event.key] })
        setSnoozeFor(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flat, nudge, now, onAct, selectedId, snoozeFor, state])

  return (
    <div className="flex h-full flex-col bg-ink text-paper">
      <header className="drag flex items-center justify-between border-b border-paper/15 px-3 py-2">
        <span className="font-mono text-[12px] tracking-[0.18em]">WORK NAG</span>
        <Button
          type="button"
          size="sm"
          variant={state.meetingMute ? 'default' : 'ghost'}
          className="no-drag"
          onClick={() => onAct({ type: 'toggle-mute' })}
        >
          {state.meetingMute ? 'In a meeting' : 'Meeting mute'}
        </Button>
      </header>

      {host.loadError && <p className="no-drag border-b border-signal px-3 py-2 text-sm text-signal">{host.loadError}</p>}

      {nudge ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NudgeView
            nudge={nudge}
            now={now}
            rules={rules}
            debug={debug}
            onDone={(id) => onAct({ type: 'done', id })}
            onRoll={(id) => onAct({ type: 'roll', id })}
            onSnooze={(id, choice) => onAct({ type: 'snooze', id, choice })}
            onSnoozePrune={(choice) => onAct({ type: 'snooze-prune', choice })}
            onSpawn={(id, text) => onAct({ type: 'spawn-today', id, text })}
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
          <div className="no-drag min-h-0 flex-1 overflow-y-auto">
            <div className="px-3 py-2">
            {flat.length === 0 && (
              <p className="py-6 text-sm leading-relaxed text-paper/70">
                Nothing that can hurt you today. Add a line before it slips.
              </p>
            )}
            {(Object.keys(SECTION) as Kind[]).map((section) => {
              const items = groups[section]
              if (items.length === 0) return null
              return (
                <section key={section} className="mb-3">
                  <h2 className="mb-1 font-mono text-[11px] tracking-[0.16em] text-paper/50">
                    {SECTION[section]} {items.length}
                  </h2>
                  <ul>
                    {items.map((item) => {
                      const selected = item.id === selectedId
                      const choices = snoozeOptions(item.snoozeDay === dayKey(now) ? item.snoozesToday : 0, now, rules)
                      return (
                        <li key={item.id} className={selected ? 'bg-paper/5' : undefined}>
                          <div className="flex items-start gap-2 border-b border-paper/10 py-1.5" onClick={() => setSelectedId(item.id)}>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="mt-0.5 h-7 px-2"
                              onClick={(event) => {
                                event.stopPropagation()
                                onAct({ type: 'done', id: item.id })
                              }}
                            >
                              Done
                            </Button>
                            <div className="min-w-0 flex-1">
                              <p className="text-[15px] leading-5">{item.text}</p>
                              <p className={`font-mono text-[11px] leading-4 ${item.rolledDays > 0 ? 'text-signal' : 'text-paper/55'}`}>
                                {itemStatus(item, now)}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setSnoozeFor(snoozeFor === item.id ? null : item.id)}>
                                Snooze
                              </Button>
                              {canRoll(item, now) && (
                                <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => onAct({ type: 'roll', id: item.id })}>
                                  Roll
                                </Button>
                              )}
                              {item.kind === 'objective' && item.nextStep && (
                                <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => onAct({ type: 'spawn-today', id: item.id })}>
                                  On Today
                                </Button>
                              )}
                            </div>
                          </div>
                          {item.kind === 'loose' && pile.length > 7 && !item.keptAt && (
                            <div className="flex gap-1 py-1">
                              <Button type="button" size="sm" variant="outline" onClick={() => onAct({ type: 'make-today', id: item.id })}>
                                Today
                              </Button>
                              <Button type="button" size="sm" variant="outline" onClick={() => onAct({ type: 'delete', id: item.id })}>
                                Delete
                              </Button>
                              <Button type="button" size="sm" variant="ghost" onClick={() => onAct({ type: 'keep', id: item.id })}>
                                Keep
                              </Button>
                            </div>
                          )}
                          {snoozeFor === item.id && (
                            <div className="flex flex-wrap gap-1 pb-2">
                              {choices.map((choice) => (
                                <Button
                                  key={choice.choice}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    onAct({ type: 'snooze', id: item.id, choice: choice.choice })
                                    setSnoozeFor(null)
                                  }}
                                >
                                  {choice.label}
                                </Button>
                              ))}
                              <Button type="button" size="sm" variant="ghost" onClick={() => onAct({ type: 'delete', id: item.id })}>
                                Delete
                              </Button>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
            </div>
            <Composer
              now={now}
              kind={kind}
              onKind={setKind}
              inputRef={inputRef}
              onAdd={(draft) => onAct({ type: 'add', ...draft })}
            />
          </div>
        </>
      )}

      <footer className="no-drag flex items-center justify-between gap-2 border-t border-paper/10 px-3 py-1.5 font-mono text-[10px] tracking-wide text-paper/45">
        <span className="truncate">
          {nudge
            ? 'd done · r roll · 1–4 snooze'
            : morning
              ? "Look once, then I've seen it"
              : `${HOTKEY_LABEL} · 1–4 kind · x done · s snooze · m mute · esc`}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {doneCount > 0 && <span>{doneCount} done</span>}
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
