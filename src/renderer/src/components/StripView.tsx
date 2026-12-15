import { useEffect, useRef, useState } from 'react'
import { BellOff, Check, CornerDownLeft, Flame, MessageCircle, Mic, Plus, X } from 'lucide-react'
import { pickDoneLine } from '@shared/doneLines'
import { KIND_LABEL, KINDS, type Action, type Kind, type StripModel } from '@shared/types'
import { addDays, endOfWorkday } from '@shared/time'
import { CountTick } from '@/components/CountTick'
import { KindIcon } from '@/components/KindIcon'
import { Mark } from '@/components/Mark'
import { WindowControls } from '@/components/WindowControls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const PLACEHOLDER: Record<Kind, string> = {
  today: 'Today task',
  'short-fuse': 'Short fuse, due tomorrow 6pm',
  loose: 'Loose task',
  objective: 'Objective, target in 14 days',
}

export function StripView({
  strip,
  onOpen,
  onFollowUp,
  onAct,
}: {
  strip: StripModel
  onOpen: () => void
  onFollowUp: () => void
  onAct: (action: Action) => void
}) {
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<Kind | null>(null)
  const [text, setText] = useState('')
  const [cheer, setCheer] = useState<string | null>(null)
  const finishing = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const alert = strip.alert

  useEffect(() => {
    if (adding && kind) inputRef.current?.focus()
  }, [adding, kind])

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
    setAdding(false)
  }

  function finish(id: string) {
    if (finishing.current) return
    finishing.current = true
    setCheer(pickDoneLine())
    window.setTimeout(() => {
      finishing.current = false
      setCheer(null)
      onAct({ type: 'done', id })
    }, 700)
  }

  function submit() {
    const line = text.trim()
    if (!line || !kind) return
    const now = new Date()
    if (kind === 'short-fuse') {
      onAct({ type: 'add', kind, text: line, dueAt: endOfWorkday(addDays(now, 1)).toISOString() })
    } else if (kind === 'objective') {
      onAct({ type: 'add', kind, text: line, targetDate: endOfWorkday(addDays(now, 14)).toISOString() })
    } else {
      onAct({ type: 'add', kind, text: line })
    }
    cancel()
  }

  const ghost = alert ? 'text-ink/75 hover:bg-ink/15 hover:text-ink' : undefined

  return (
    <div
      className={cn(
        'drag flex h-full items-center gap-2 pl-3 pr-2',
        alert ? 'bg-signal text-ink' : 'bg-ink text-paper',
        strip.followUpDue && !alert && 'ring-2 ring-inset ring-signal',
      )}
    >
      <Mark size={22} tone={alert ? 'ink' : 'signal'} />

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
              className={cn('h-9 shrink-0 gap-1 px-2 text-[11px]', alert && 'border-ink/30 text-ink hover:border-ink hover:bg-ink/10')}
              title="Change category"
              aria-label={`Category: ${KIND_LABEL[kind]}. Change category`}
              onClick={() => setKind(null)}
            >
              <KindIcon kind={kind} size={13} strokeWidth={2.25} className={alert ? undefined : 'text-signal'} />
              {KIND_LABEL[kind]}
            </Button>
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
              className={cn('h-9', alert && 'border-ink/30 bg-ink/10 text-ink placeholder:text-ink/50 focus-visible:border-ink')}
            />
            <Button
              type="submit"
              size="icon"
              className={cn('h-9 w-9', alert && 'bg-ink text-paper hover:bg-ink/90')}
              title="Add (Enter)"
              aria-label="Add"
            >
              <CornerDownLeft size={16} strokeWidth={2.25} />
            </Button>
            <Button type="button" size="icon" variant="ghost" className={cn('h-9 w-9', ghost)} title="Cancel (Esc)" aria-label="Cancel" onClick={cancel}>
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
                  'h-8 min-w-0 flex-1 gap-1 px-1.5 text-[11px]',
                  alert ? 'border-ink/30 text-ink hover:border-ink hover:bg-ink/10' : 'text-paper/80',
                )}
                title={`${KIND_LABEL[option]} (${index + 1})`}
                onClick={() => setKind(option)}
              >
                <KindIcon kind={option} size={13} strokeWidth={2.25} className={alert ? undefined : 'text-signal'} />
                <span className="truncate">{KIND_LABEL[option]}</span>
              </Button>
            ))}
            <Button type="button" size="icon" variant="ghost" className={cn('h-8 w-8 shrink-0', ghost)} title="Cancel (Esc)" aria-label="Cancel" onClick={cancel}>
              <X size={16} strokeWidth={2.25} />
            </Button>
          </div>
        )
      ) : (
        <>
          <button
            type="button"
            className="no-drag group relative flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-md py-1.5 pr-2 text-left"
            onClick={strip.followUpDue ? onFollowUp : onOpen}
            title="Open the list"
          >
            <span
              className={cn(
                'flex h-6 shrink-0 items-center gap-1 rounded-full px-2 font-mono text-[11px] font-medium tracking-[0.08em]',
                alert ? 'bg-ink/15 text-ink' : 'bg-paper/10 text-paper',
              )}
            >
              <CountTick token={strip.todayCount}>{strip.todayCount}</CountTick>
              <span className="opacity-70">TODAY</span>
            </span>
            {strip.hotFuse && !alert && (
              <Flame size={14} strokeWidth={2.5} className="-ml-1 shrink-0 text-signal" aria-label="A short fuse is due inside a day" />
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[14px] font-medium leading-none group-hover:underline group-hover:decoration-current/30 group-hover:underline-offset-4">
                {strip.line}
              </span>
              {strip.secondaryLine && (
                <span className="truncate font-mono text-[10px] leading-none text-signal">{strip.secondaryLine}</span>
              )}
            </span>
            {strip.meetingMute && (
              <span title={strip.muteNote ? `Muted: ${strip.muteNote}` : 'Meeting mute on'} className="flex shrink-0">
                {strip.muteNote ? (
                  <Mic size={14} strokeWidth={2.25} className={alert ? 'text-ink' : 'text-signal'} aria-label={`Muted: ${strip.muteNote}`} />
                ) : (
                  <BellOff size={14} strokeWidth={2.25} className={alert ? 'text-ink' : 'text-signal'} aria-label="Meeting mute on" />
                )}
              </span>
            )}
            {cheer && (
              <span className="nag-done-banner pointer-events-none absolute inset-0 flex items-center justify-end rounded-md bg-signal pr-3 text-[14px] font-semibold tracking-tight text-ink">
                {cheer}
              </span>
            )}
          </button>

          {strip.followUpDue ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="no-drag h-8 gap-1.5 rounded-full border-signal pl-2 pr-3 text-[12px] text-signal"
              title="Open assigned follow-ups"
              onClick={onFollowUp}
            >
              <MessageCircle size={14} strokeWidth={2.5} />
              Follow up
            </Button>
          ) : strip.focusId ? (
            <Button
              type="button"
              size="sm"
              className={cn(
                'no-drag h-8 gap-1.5 rounded-full pl-2 pr-3 text-[13px]',
                alert && 'bg-ink text-paper hover:bg-ink/90',
              )}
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
            className={cn('no-drag', ghost)}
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

      <span className={cn('h-5 w-px shrink-0', alert ? 'bg-ink/20' : 'bg-paper/15')} aria-hidden />
      <WindowControls onAct={onAct} canCollapse={false} expanded={false} tone={alert ? 'alert' : 'dark'} />
    </div>
  )
}
