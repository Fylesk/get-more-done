import { useMemo, useState, type RefObject } from 'react'
import type { Kind } from '@shared/types'
import { addDays, dateInputValue, defaultTodayCutoff, endOfWorkday, fromDateAndTime, timeInputValue } from '@shared/time'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KindIcon } from '@/components/KindIcon'
import { cn } from '@/lib/utils'

const FIELD = 'rounded-md border border-paper/20 bg-paper/[0.04] px-2 py-1 text-paper outline-none focus:border-signal'

const KINDS: { id: Kind; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'loose', label: 'Loose' },
  { id: 'short-fuse', label: 'Short fuse' },
  { id: 'objective', label: 'Objective' },
]

export function Composer({
  now,
  kind,
  onKind,
  inputRef,
  onAdd,
}: {
  now: Date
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
  const [dueDate, setDueDate] = useState(() => dateInputValue(addDays(now, 1)))
  const [dueTime, setDueTime] = useState('18:00')
  const [consequence, setConsequence] = useState('')
  const [target, setTarget] = useState(() => dateInputValue(addDays(now, 14)))
  const [nextStep, setNextStep] = useState('')
  const [error, setError] = useState('')

  const kindIndex = useMemo(() => KINDS.findIndex((item) => item.id === kind), [kind])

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
      const due = fromDateAndTime(dueDate, dueTime)
      if (!due) {
        setError('Short fuse needs a due date.')
        return
      }
      onAdd({ kind, text: line, dueAt: due.toISOString(), consequence: consequence.trim() || undefined })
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
        nextStep: nextStep.trim() || undefined,
      })
    } else {
      onAdd({ kind, text: line })
    }
    setText('')
    setConsequence('')
    setNextStep('')
    setError('')
  }

  return (
    <form
      className="no-drag flex flex-col gap-2 border-t border-paper/10 px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Input
        ref={inputRef}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="One line. What is it?"
        aria-label="New item"
        maxLength={180}
      />
      <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Kind">
        {KINDS.map((item, index) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={item.id === kind}
            title={`${item.label} (${index + 1})`}
            className={cn(
              'h-8 gap-1.5 px-2',
              item.id === kind ? 'border-signal bg-signal/15 text-paper hover:border-signal' : 'text-paper/65',
            )}
            onClick={() => onKind(item.id)}
          >
            <KindIcon kind={item.id} size={14} strokeWidth={2.25} className={item.id === kind ? 'text-signal' : undefined} />
            {item.label}
          </Button>
        ))}
      </div>
      {kind === 'today' && (
        <label className="flex items-center justify-between gap-3 text-sm text-paper/70">
          Cutoff
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={FIELD} />
        </label>
      )}
      {kind === 'short-fuse' && (
        <div className="flex flex-col gap-2">
          <label className="flex items-center justify-between gap-3 text-sm text-paper/70">
            Due
            <span className="flex gap-1">
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={FIELD} />
              <input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} className={FIELD} />
            </span>
          </label>
          <Input
            value={consequence}
            onChange={(event) => setConsequence(event.target.value)}
            placeholder="If this slips: (optional)"
            aria-label="If this slips"
            maxLength={180}
          />
        </div>
      )}
      {kind === 'objective' && (
        <div className="flex flex-col gap-2">
          <label className="flex items-center justify-between gap-3 text-sm text-paper/70">
            Target
            <input type="date" value={target} onChange={(event) => setTarget(event.target.value)} className={FIELD} />
          </label>
          <Input
            value={nextStep}
            onChange={(event) => setNextStep(event.target.value)}
            placeholder="Next physical step (optional)"
            aria-label="Next physical step"
            maxLength={180}
          />
        </div>
      )}
      {error && <p className="text-sm text-signal">{error}</p>}
      <Button type="submit" className="gap-1.5">
        <Plus size={16} strokeWidth={2.5} />
        Add {KINDS[kindIndex]?.label.toLowerCase()}
      </Button>
    </form>
  )
}
