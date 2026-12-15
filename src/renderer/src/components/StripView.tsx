import { useEffect, useRef, useState } from 'react'
import { Check, CornerDownLeft, Mic, Plus, X } from 'lucide-react'
import { pickDoneLine } from '@shared/doneLines'
import { KIND_LABEL, KINDS, type Action, type Kind, type StripModel } from '@shared/types'
import { addDays, dateInputValue, defaultTodayCutoff, endOfWorkday, fromDateAndTime, nextOpenDay, timeInputValue } from '@shared/time'
import { KindIcon } from '@/components/KindIcon'
import { WindowControls } from '@/components/WindowControls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const PLACEHOLDER: Record<Kind, string> = {
  today: 'Today task',
  'short-fuse': 'Tomorrow task',
  loose: 'Loose task',
  objective: 'Objective, target in 14 days',
}

export function StripView({
  strip,
  businessDays = true,
  onOpen,
  onAct,
}: {
  strip: StripModel
  businessDays?: boolean
  onOpen: () => void
  onAct: (action: Action) => void
}) {
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<Kind | null>(null)
  const [text, setText] = useState('')
  const [details, setDetails] = useState(false)
  const [whenDate, setWhenDate] = useState('')
  const [whenTime, setWhenTime] = useState('18:00')
  const [cheer, setCheer] = useState<string | null>(null)
  const finishing = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const alert = strip.alert

  useEffect(() => {
    if (!kind) return
    const now = new Date()
    if (kind === 'today') {
      const cutoff = defaultTodayCutoff(now)
      setWhenDate(dateInputValue(cutoff))
      setWhenTime(timeInputValue(cutoff))
    } else if (kind === 'short-fuse') {
      setWhenDate(dateInputValue(nextOpenDay(now, businessDays)))
      setWhenTime('18:00')
    } else if (kind === 'objective') {
      setWhenDate(dateInputValue(addDays(now, 14)))
      setWhenTime('18:00')
    } else if (kind === 'loose') {
      setWhenDate(dateInputValue(addDays(now, 7)))
      setWhenTime('18:00')
    }
    setDetails(false)
  }, [businessDays, kind])

  useEffect(() => {
    if (adding && kind && !details) inputRef.current?.focus()
  }, [adding, details, kind])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if (typing) return
      if (adding && event.key === 'Escape') {
        event.preventDefault()
        cancel()
        return
      }
      const picked = adding && !kind ? KINDS[Number(event.key) - 1] : undefined
      if (picked) {
        event.preventDefault()
        setKind(picked)
        return
      }
      if ((event.key === 'd' || event.key === 'x') && strip.focusId) {
        event.preventDefault()
        finish(strip.focusId)
      } else if (event.key === 'n' || event.key === '+') {
        event.preventDefault()
        setKind(null)
        setAdding(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adding, kind, onAct, strip.focusId])

  function cancel() {
    setText('')
    setKind(null)
    setDetails(false)
    setAdding(false)
  }

  function submit() {
    const line = text.trim()
    if (!line || !kind) return
    if (!details) {
      setDetails(true)
      return
    }
    if (kind === 'today') {
      const when = fromDateAndTime(whenDate, whenTime)
      if (!when) return
      onAct({ type: 'add', kind, text: line, cutoff: when.toISOString() })
    } else if (kind === 'short-fuse') {
      const when = fromDateAndTime(dateInputValue(nextOpenDay(new Date(), businessDays)), whenTime)
      if (!when) return
      onAct({ type: 'add', kind, text: line, dueAt: when.toISOString() })
    } else if (kind === 'loose') {
      const when = fromDateAndTime(whenDate, whenTime)
      if (!when) return
      onAct({ type: 'add', kind, text: line, dueAt: when.toISOString() })
    } else if (kind === 'objective') {
      const when = fromDateAndTime(whenDate, '18:00')
      if (!when) return
      onAct({ type: 'add', kind, text: line, targetDate: endOfWorkday(when).toISOString() })
    } else {
      onAct({ type: 'add', kind, text: line })
    }
    cancel()
  }

  function finish(id: string) {
    if (finishing.current) return
    finishing.current = true
    const doneKind = strip.focusKind ?? 'today'
    setCheer(pickDoneLine(doneKind))
    const ms = doneKind === 'objective' ? 2180 : doneKind === 'short-fuse' ? 1760 : doneKind === 'loose' ? 1460 : 1560
    window.setTimeout(() => {
      finishing.current = false
      setCheer(null)
      onAct({ type: 'done', id })
    }, ms)
  }

  return (
    <div className={cn('drag flex h-full items-center gap-3 bg-ink px-3 text-paper', alert && 'border-l-2 border-l-signal')}>
      {adding ? (
        kind ? (
          <form
            className="no-drag flex min-w-0 flex-1 items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 shrink-0 gap-1 px-2 text-[11px]"
              title="Change category"
              aria-label={`Category: ${KIND_LABEL[kind]}. Change category`}
              onClick={() => {
                setDetails(false)
                setKind(null)
              }}
            >
              <KindIcon kind={kind} size={13} strokeWidth={2.25} />
              {KIND_LABEL[kind]}
            </Button>
            {details ? (
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{text}</span>
            ) : (
              <Input
                ref={inputRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    cancel()
                  }
                }}
                placeholder={PLACEHOLDER[kind]}
                aria-label={`New ${KIND_LABEL[kind]} task`}
                maxLength={180}
                className="h-8"
              />
            )}
            {details && (kind === 'loose' || kind === 'objective') && (
              <input
                type="date"
                autoFocus
                aria-label={kind === 'objective' ? 'Target' : 'Due date'}
                value={whenDate}
                onChange={(event) => setWhenDate(event.target.value)}
                className="no-drag h-8 w-[7.2rem] shrink-0 rounded-md border border-paper/20 bg-transparent px-1 text-[12px]"
              />
            )}
            {details && (kind === 'today' || kind === 'short-fuse' || kind === 'loose') && (
              <input
                type="time"
                autoFocus={kind !== 'loose'}
                aria-label={kind === 'today' ? 'Cutoff' : 'Due time'}
                value={whenTime}
                onChange={(event) => setWhenTime(event.target.value)}
                className="no-drag h-8 w-36 shrink-0 rounded-md border border-paper/20 bg-transparent px-2 text-sm"
              />
            )}
            <Button
              type="submit"
              size="icon"
              className="h-9 w-9"
              title="Add (Enter)"
              aria-label="Add"
            >
              <CornerDownLeft size={16} strokeWidth={2.25} />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" title="Cancel (Esc)" aria-label="Cancel" onClick={cancel}>
              <X size={16} strokeWidth={2.25} />
            </Button>
          </form>
        ) : (
          <div className="no-drag flex min-w-0 flex-1 items-center gap-1" role="group" aria-label="Category">
            {KINDS.map((option, index) => (
              <Button
                key={option}
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  'h-8 min-w-0 flex-1 gap-1 rounded-[9px] border-2 px-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-paper/80',
                )}
                title={`${KIND_LABEL[option]} (${index + 1})`}
                onClick={() => setKind(option)}
              >
                <KindIcon kind={option} size={13} strokeWidth={2.25} />
                <span className="truncate">{KIND_LABEL[option]}</span>
              </Button>
            ))}
            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Cancel (Esc)" aria-label="Cancel" onClick={cancel}>
              <X size={16} strokeWidth={2.25} />
            </Button>
          </div>
        )
      ) : (
        <>
          <button
            type="button"
            className={cn(
              'no-drag group relative flex min-w-0 flex-1 items-center gap-3 overflow-hidden text-left',
              cheer && `nag-reward-${strip.focusKind ?? 'today'}`,
            )}
            onClick={onOpen}
            title="Open the list"
          >
            <span className="flex w-12 shrink-0 flex-col items-center gap-1">
              <span className="font-display text-[20px] font-black leading-none">{strip.todayCount}</span>
              <span className="font-mono text-[12px] leading-none text-paper/55">tasks</span>
            </span>
            <span className="h-8 w-px shrink-0 bg-paper/20" aria-hidden />
            {strip.focusWhen && (
              <span className="w-[54px] shrink-0 font-mono text-[13px] tabular-nums text-paper/70">{strip.focusWhen}</span>
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-mono text-[15px] font-medium leading-none">{strip.line}</span>
              {strip.secondaryLine && (
                <span className="truncate font-mono text-[12px] leading-none text-paper/55">{strip.secondaryLine}</span>
              )}
            </span>
            {strip.meetingMute && (
              <Mic size={14} strokeWidth={2.25} className="text-paper/50" aria-label={strip.muteNote ? `Muted: ${strip.muteNote}` : 'Meeting mute on'} />
            )}
            {cheer && (
              <span className="nag-done-banner pointer-events-none absolute inset-0 flex items-center justify-end rounded-2xl bg-paper pr-3 text-[14px] font-semibold tracking-tight text-ink">
                {cheer}
              </span>
            )}
          </button>

          {strip.focusId ? (
            <Button
              type="button"
              size="sm"
              className="no-drag h-8 gap-1.5 rounded-[10px] border-2 border-ink bg-signal px-3 font-bold text-ink shadow-[0_2px_0_0_#0C0C0C] hover:bg-signal/90"
              title="Done (d)"
              onClick={() => finish(strip.focusId!)}
            >
              <Check size={15} strokeWidth={2.75} />
              Done
            </Button>
          ) : null}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="no-drag h-8 w-8 rounded-[10px] border-2 border-paper/30"
            title="Add a task (n)"
            aria-label="Add a task"
            onClick={() => {
              setKind(null)
              setAdding(true)
            }}
          >
            <Plus size={17} strokeWidth={2.25} />
          </Button>
        </>
      )}

      <span className="h-5 w-px shrink-0 bg-paper/15" aria-hidden />
      <WindowControls onAct={onAct} canCollapse={false} expanded={false} tone="dark" />
    </div>
  )
}
