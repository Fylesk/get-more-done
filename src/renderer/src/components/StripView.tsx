import { useEffect, useRef, useState } from 'react'
import type { Action, StripModel } from '@shared/types'
import { CountTick } from '@/components/CountTick'
import { WindowControls } from '@/components/WindowControls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export function StripView({
  strip,
  onOpen,
  onAct,
}: {
  strip: StripModel
  onOpen: () => void
  onAct: (action: Action) => void
}) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const alert = strip.alert

  useEffect(() => {
    if (adding) inputRef.current?.focus()
  }, [adding])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if (typing) return
      if ((event.key === 'd' || event.key === 'x') && strip.focusId) {
        event.preventDefault()
        onAct({ type: 'done', id: strip.focusId })
      } else if (event.key === 'n' || event.key === '+') {
        event.preventDefault()
        setAdding(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onAct, strip.focusId])

  function cancel() {
    setText('')
    setAdding(false)
  }

  function submit() {
    const line = text.trim()
    if (!line) return
    onAct({ type: 'add', kind: 'today', text: line })
    cancel()
  }

  return (
    <div className={`drag flex h-full items-stretch ${alert ? 'bg-signal text-ink' : 'bg-ink text-paper'}`}>
      <div className="flex w-3 shrink-0 items-center justify-center text-[10px] tracking-tighter text-current/40" aria-hidden>
        ||
      </div>
      {adding ? (
        <form
          className="no-drag flex min-w-0 flex-1 items-center gap-2 px-2"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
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
            placeholder="Today. One line."
            aria-label="New task"
            className={cn('h-8', alert && 'border-ink/30 text-ink placeholder:text-ink/50 focus-visible:ring-ink')}
          />
          <Button type="submit" size="sm" className={cn('h-8', alert && 'bg-ink text-paper hover:bg-ink/90')}>
            Add
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={cn('h-8 px-2', alert && 'text-ink hover:bg-ink/15 hover:text-ink')}
            onClick={cancel}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <>
          <button
            type="button"
            className={`no-drag flex min-w-0 flex-1 items-center gap-3 px-2 text-left ${
              strip.hotFuse && !alert ? 'border-l-4 border-signal pl-2' : ''
            }`}
            onClick={onOpen}
          >
            <span className="shrink-0 font-mono text-[12px] tracking-[0.14em]">
              <CountTick token={strip.todayCount}>{strip.todayCount}</CountTick> TODAY
            </span>
            <span className="truncate text-[14px] leading-none">{strip.line}</span>
            {strip.meetingMute && (
              <span className={`shrink-0 font-mono text-[10px] tracking-[0.14em] ${alert ? 'text-ink' : 'text-signal'}`}>
                MEETING
              </span>
            )}
          </button>
          {strip.focusId && (
            <div className="flex items-center pr-1">
              <Button
                type="button"
                size="sm"
                className={cn('no-drag h-8', alert && 'bg-ink text-paper hover:bg-ink/90')}
                onClick={() => onAct({ type: 'done', id: strip.focusId! })}
              >
                Done
              </Button>
            </div>
          )}
          <div className="flex items-center pr-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn('no-drag h-8 px-2 font-mono text-base', alert && 'text-ink hover:bg-ink/15 hover:text-ink')}
              title="Add a Today task (n)"
              aria-label="Add a task"
              onClick={() => setAdding(true)}
            >
              +
            </Button>
          </div>
        </>
      )}
      <div className="flex items-center pr-1">
        <WindowControls onAct={onAct} canCollapse={false} expanded={false} tone={alert ? 'alert' : 'dark'} />
      </div>
    </div>
  )
}
