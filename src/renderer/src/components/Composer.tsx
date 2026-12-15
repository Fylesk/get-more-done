import { useMemo, useState, type RefObject } from 'react'
import { KIND_LABEL, KINDS, type Kind } from '@shared/types'
import { addDays, dateInputValue, defaultTodayCutoff, endOfWorkday, fromDateAndTime, nextOpenDay, timeInputValue } from '@shared/time'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KindIcon } from '@/components/KindIcon'
import { cn } from '@/lib/utils'

const FIELD = 'rounded-md border border-paper/20 bg-paper/[0.04] px-2 py-1 text-paper outline-none focus:border-signal'

const OPTIONS = KINDS.map((id) => ({ id, label: KIND_LABEL[id] }))

export function Composer({
  now,
  businessDays = true,
  kind,
  onKind,
  inputRef,
  onAdd,
}: {
  now: Date
  businessDays?: boolean
  kind: Kind
  onKind: (kind: Kind) => void
  inputRef: RefObject<HTMLInputElement>
  onAdd: (draft: {
    kind: Kind
    text: string
    cutoff?: string
    dueAt?: string
    consequence?: string
    targetDate?: string
    nextStep?: string
  }) => void
}) {
  const [text, setText] = useState('')
  const [time, setTime] = useState(() => timeInputValue(defaultTodayCutoff(now)))
  const [fuseTime, setFuseTime] = useState('18:00')
  const [looseDate, setLooseDate] = useState(() => dateInputValue(addDays(now, 7)))
  const [looseTime, setLooseTime] = useState('18:00')
  const [target, setTarget] = useState(() => dateInputValue(addDays(now, 14)))
  const [error, setError] = useState('')

  const kindIndex = useMemo(() => OPTIONS.findIndex((item) => item.id === kind), [kind])

  function submit() {
    const line = text.trim()
    if (!line) {
      setError('Type the line first.')
      return
    }
    if (kind === 'today') {
      const cutoff = fromDateAndTime(dateInputValue(now), time)
      if (!cutoff) {
        setError('That cutoff is not a time.')
        return
      }
      onAdd({ kind, text: line, cutoff: cutoff.toISOString() })
    } else if (kind === 'short-fuse') {
      const due = fromDateAndTime(dateInputValue(nextOpenDay(now, businessDays)), fuseTime)
      if (!due) {
        setError('That time is not valid.')
        return
      }
      onAdd({ kind, text: line, dueAt: due.toISOString() })
    } else if (kind === 'objective') {
      const when = fromDateAndTime(target, '18:00')
      if (!when) {
        setError('An objective needs a target date.')
        return
      }
      onAdd({
        kind,
        text: line,
        targetDate: endOfWorkday(when).toISOString(),
      })
    } else if (kind === 'loose') {
      const when = fromDateAndTime(looseDate, looseTime)
      if (!when) {
        setError('Loose needs a deadline.')
        return
      }
      onAdd({ kind, text: line, dueAt: when.toISOString() })
    } else {
      onAdd({ kind, text: line })
    }
    setText('')
    setError('')
  }

  return (
    <form
      className="no-drag flex items-center gap-1.5 border-t-2 border-paper/20 px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <Input
            ref={inputRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Get it done."
            aria-label="New item"
            maxLength={180}
            className="h-[44px] rounded-[12px] border-2 px-4 text-[15px]"
          />
          <Button type="submit" className="h-[44px] shrink-0 px-4" title={`Add ${OPTIONS[kindIndex]?.label.toLowerCase()}`} aria-label={`Add ${OPTIONS[kindIndex]?.label.toLowerCase()}`}>
            Add
          </Button>
        </div>
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Kind">
          {OPTIONS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === kind}
              title={`${item.label} (${index + 1})`}
              className={cn(
                  'flex h-8 min-w-0 items-center justify-center gap-1 rounded-[9px] border-[1.5px] px-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.04em] transition-colors',
                  item.id === kind ? 'border-paper bg-paper text-ink' : 'border-paper/25 text-paper/55 hover:border-paper/50 hover:text-paper',
              )}
              onClick={() => onKind(item.id)}
            >
              <KindIcon kind={item.id} size={12} strokeWidth={2.25} className={item.id === kind ? 'text-ink' : undefined} />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
        {kind === 'today' && (
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[11px] text-paper/50">Cutoff</span>
            <input type="time" aria-label="Cutoff" value={time} onChange={(event) => setTime(event.target.value)} className={cn(FIELD, 'h-8 w-36 text-sm')} />
          </div>
        )}
        {kind === 'short-fuse' && (
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[11px] text-paper/50">Time</span>
            <input type="time" aria-label="Due time" value={fuseTime} onChange={(event) => setFuseTime(event.target.value)} className={cn(FIELD, 'h-8 w-36 text-sm')} />
          </div>
        )}
        {kind === 'loose' && (
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[11px] text-paper/50">Deadline</span>
            <input type="date" aria-label="Deadline" value={looseDate} onChange={(event) => setLooseDate(event.target.value)} className={cn(FIELD, 'h-8 text-sm')} />
            <input type="time" aria-label="Deadline time" value={looseTime} onChange={(event) => setLooseTime(event.target.value)} className={cn(FIELD, 'h-8 w-36 text-sm')} />
          </div>
        )}
        {kind === 'objective' && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-paper/50">Target</span>
            <input type="date" aria-label="Target" value={target} onChange={(event) => setTarget(event.target.value)} className={cn(FIELD, 'h-7')} />
          </div>
        )}
        {error && <p className="text-xs text-signal">{error}</p>}
      </div>
    </form>
  )
}
