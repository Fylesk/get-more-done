import { useState } from 'react'
import { CalendarClock, Pause, Play, Plus, Repeat2, Trash2 } from 'lucide-react'
import type { RecurrencePattern, RecurringDraft, RecurringTemplate } from '@shared/types'
import { describeRecurrence, validateRecurringDraft, WEEKDAY_LABELS } from '@shared/recurring'
import { dateInputValue } from '@shared/time'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Frequency = RecurrencePattern['type']
const FIELD = 'h-8 rounded-md border border-paper/20 bg-paper/[0.04] px-2 text-xs text-paper outline-none focus:border-signal'

export function RecurringView({
  now,
  templates,
  onAdd,
  onToggle,
  onDelete,
}: {
  now: Date
  templates: RecurringTemplate[]
  onAdd: (template: RecurringDraft) => void
  onToggle: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [text, setText] = useState('')
  const [frequency, setFrequency] = useState<Frequency>('daily')
  const [weekdaysOnly, setWeekdaysOnly] = useState(false)
  const [weekdays, setWeekdays] = useState<number[]>([1])
  const [monthDay, setMonthDay] = useState(1)
  const [useLastDay, setUseLastDay] = useState(true)
  const [everyDays, setEveryDays] = useState(2)
  const [startDate, setStartDate] = useState(() => dateInputValue(now))
  const [endDate, setEndDate] = useState('')
  const [createMode, setCreateMode] = useState<'start-of-day' | 'time'>('start-of-day')
  const [createTime, setCreateTime] = useState('09:00')
  const [deadlineTime, setDeadlineTime] = useState('18:00')
  const [skipIfOpen, setSkipIfOpen] = useState(false)
  const [error, setError] = useState('')

  function pattern(): RecurrencePattern {
    if (frequency === 'daily') return { type: 'daily', weekdaysOnly }
    if (frequency === 'weekly') return { type: 'weekly', weekdays }
    if (frequency === 'monthly') return { type: 'monthly', day: monthDay, useLastDay }
    return { type: 'interval', everyDays }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const draft: RecurringDraft = {
      text,
      pattern: pattern(),
      startDate,
      endDate: endDate || undefined,
      createMode,
      createTime,
      deadlineTime,
      skipIfOpen,
    }
    const problem = validateRecurringDraft(draft)
    if (problem) {
      setError(problem)
      return
    }
    onAdd(draft)
    setText('')
    setError('')
  }

  function toggleDay(day: number) {
    setWeekdays((current) => (current.includes(day) ? current.filter((entry) => entry !== day) : [...current, day].sort()))
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {templates.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-paper/[0.04] px-3 py-3 text-sm text-paper/55">
            <Repeat2 size={16} strokeWidth={2.25} />
            No recurring templates yet.
          </div>
        ) : (
          <ul className="mb-3 flex flex-col gap-1">
            {templates.map((template) => (
              <li
                key={template.id}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-2 py-2',
                  template.paused ? 'border-paper/10 opacity-55' : 'border-paper/15 bg-paper/[0.035]',
                )}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-paper/[0.07] text-signal">
                  <Repeat2 size={15} strokeWidth={2.25} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{template.text}</p>
                  <p className="truncate font-mono text-[10px] text-paper/45">{describeRecurrence(template)}</p>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title={template.paused ? 'Resume' : 'Pause'}
                  aria-label={template.paused ? 'Resume' : 'Pause'}
                  onClick={() => onToggle(template.id)}
                >
                  {template.paused ? <Play size={14} /> : <Pause size={14} />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-paper/45 hover:text-signal"
                  title="Delete template"
                  aria-label="Delete template"
                  onClick={() => onDelete(template.id)}
                >
                  <Trash2 size={14} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="border-t border-paper/10 pt-2" onSubmit={submit}>
        <div className="mb-2 flex items-center gap-2">
          <CalendarClock size={15} strokeWidth={2.25} className="text-signal" />
          <p className="text-[13px] font-medium">New recurring Today task</p>
        </div>
        <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Task name" maxLength={180} />

        <div className="mt-2 grid grid-cols-4 gap-1">
          {(['daily', 'weekly', 'monthly', 'interval'] as Frequency[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant="outline"
              className={cn('h-7 capitalize', frequency === option && 'border-signal bg-signal/10')}
              onClick={() => setFrequency(option)}
            >
              {option === 'interval' ? 'Every N days' : option}
            </Button>
          ))}
        </div>

        <div className="mt-2 rounded-lg bg-paper/[0.04] p-2">
          {frequency === 'daily' && (
            <label className="flex items-center gap-2 text-xs text-paper/65">
              <input type="checkbox" checked={weekdaysOnly} onChange={(event) => setWeekdaysOnly(event.target.checked)} />
              Weekdays only
            </label>
          )}
          {frequency === 'weekly' && (
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAY_LABELS.map((label, day) => (
                <button
                  key={label}
                  type="button"
                  className={cn(
                    'h-7 rounded-md border text-[10px]',
                    weekdays.includes(day) ? 'border-signal bg-signal/15 text-paper' : 'border-paper/15 text-paper/45',
                  )}
                  onClick={() => toggleDay(day)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {frequency === 'monthly' && (
            <div className="flex items-center gap-3 text-xs text-paper/65">
              <label className="flex items-center gap-2">
                Day
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={monthDay}
                  onChange={(event) => setMonthDay(Number(event.target.value))}
                  className={cn(FIELD, 'w-16')}
                />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={useLastDay} onChange={(event) => setUseLastDay(event.target.checked)} />
                Use last day in shorter months
              </label>
            </div>
          )}
          {frequency === 'interval' && (
            <label className="flex items-center gap-2 text-xs text-paper/65">
              Every
              <input
                type="number"
                min={2}
                max={365}
                value={everyDays}
                onChange={(event) => setEveryDays(Number(event.target.value))}
                className={cn(FIELD, 'w-16')}
              />
              days from the start date
            </label>
          )}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-paper/60">
          <label className="flex items-center justify-between gap-2">
            Start
            <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={FIELD} />
          </label>
          <label className="flex items-center justify-between gap-2">
            End
            <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className={FIELD} />
          </label>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-paper/60">
          <label className="flex items-center gap-2">
            Create
            <select
              value={createMode}
              onChange={(event) => setCreateMode(event.target.value as 'start-of-day' | 'time')}
              className={cn(FIELD, 'min-w-0 flex-1')}
            >
              <option value="start-of-day">Start of day</option>
              <option value="time">At a time</option>
            </select>
            {createMode === 'time' && (
              <input type="time" value={createTime} onChange={(event) => setCreateTime(event.target.value)} className={cn(FIELD, 'w-24')} />
            )}
          </label>
          <label className="flex items-center justify-end gap-2">
            Due
            <input type="time" value={deadlineTime} onChange={(event) => setDeadlineTime(event.target.value)} className={cn(FIELD, 'w-24')} />
          </label>
        </div>

        <label className="mt-2 flex items-center gap-2 text-xs text-paper/60">
          <input type="checkbox" checked={skipIfOpen} onChange={(event) => setSkipIfOpen(event.target.checked)} />
          Don't create another while the previous occurrence is open
        </label>
        {error && <p className="mt-1 text-xs text-signal">{error}</p>}
        <Button type="submit" className="mt-2 w-full gap-1.5">
          <Plus size={15} strokeWidth={2.5} />
          Add recurring task
        </Button>
      </form>
    </div>
  )
}
