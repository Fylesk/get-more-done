import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { NudgePresentation, SnoozeChoice } from '@shared/types'
import { snoozeOptions } from '@shared/urgency'
import type { RuleOptions } from '@shared/types'
import { ArrowUpToLine, BellRing, CalendarClock, Check, Clock, Pin, Save, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KindIcon } from '@/components/KindIcon'

function Key({ children, tone = 'paper' }: { children: string; tone?: 'paper' | 'ink' }) {
  return (
    <span
      className={cn(
        'flex h-5 min-w-5 items-center justify-center rounded px-1 font-mono text-[10px]',
        tone === 'ink' ? 'bg-ink/15 text-ink/80' : 'bg-paper/10 text-paper/60',
      )}
    >
      {children}
    </span>
  )
}

const KEYS: Record<SnoozeChoice, string> = {
  '10m': '1',
  '1h': '2',
  'after-lunch': '3',
  'tomorrow-morning': '4',
}

export function NudgeView({
  nudge,
  now,
  rules,
  debug,
  slamming,
  onDone,
  onRoll,
  onSnooze,
  onSnoozePrune,
  onSpawn,
  onCheckIn,
  onMakeToday,
  onDelete,
  onKeep,
}: {
  nudge: NudgePresentation
  now: Date
  rules: RuleOptions
  debug: boolean
  slamming: boolean
  onDone: (id: string) => void
  onRoll: (id: string) => void
  onSnooze: (id: string, choice: SnoozeChoice) => void
  onSnoozePrune: (choice: SnoozeChoice) => void
  onSpawn: (id: string, text: string) => void
  onCheckIn: (id: string, text: string) => void
  onMakeToday: (id: string) => void
  onDelete: (id: string) => void
  onKeep: (id: string) => void
}) {
  const [step, setStep] = useState(nudge.item?.nextStep ?? '')
  const [rowExit, setRowExit] = useState<Record<string, 'cut' | 'keep'>>({})
  const already = nudge.reason === 'loose-prune' ? 0 : nudge.snoozesToday
  const options = snoozeOptions(already, now, rules)
  const shaking = nudge.intensity === 'shake' && !slamming

  function rowAct(id: string, kind: 'cut' | 'keep', run: () => void) {
    if (rowExit[id]) return
    setRowExit((current) => ({ ...current, [id]: kind }))
    window.setTimeout(run, kind === 'cut' ? 240 : 180)
  }

  return (
    <div className={`no-drag flex h-full flex-col px-4 py-3 ${shaking ? 'shake' : ''}`}>
      <p
        className={cn(
          'flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tracking-[0.14em]',
          shaking ? 'bg-signal text-ink' : 'bg-paper/10 text-paper/70',
        )}
      >
        {shaking ? <BellRing size={13} strokeWidth={2.5} aria-hidden /> : <Clock size={13} strokeWidth={2.5} aria-hidden />}
        {shaking ? 'NUDGE' : 'TAP'}
      </p>
      {nudge.item && (
        <h2 className="mt-3 flex items-start gap-2 text-[22px] font-semibold leading-tight">
          <KindIcon kind={nudge.item.kind} size={20} strokeWidth={2.25} className="mt-1 text-signal" />
          {nudge.item.text}
        </h2>
      )}
      {nudge.item && nudge.item.rolledDays > 0 && (
        <p className="mt-1 font-mono text-[12px] text-signal">
          Rolled {nudge.item.rolledDays} {nudge.item.rolledDays === 1 ? 'day' : 'days'}.
        </p>
      )}
      <p className="mt-3 text-[16px] leading-snug">{nudge.message.headline}</p>
      {nudge.message.detail && (
        <p className="mt-3 rounded-lg border-l-4 border-signal bg-signal/10 py-2 pl-3 pr-2 text-[16px] leading-snug">{nudge.message.detail}</p>
      )}
      {nudge.message.snoozeLine && <p className="mt-3 font-mono text-[12px] text-signal">{nudge.message.snoozeLine}</p>}
      {nudge.ignoresMute && <p className="mt-2 text-sm text-signal">Meeting mute is on. This one does not care.</p>}

      {nudge.askNextStep && nudge.item && (
        <form
          className="mt-4 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            onSpawn(nudge.item!.id, step)
          }}
        >
          <Input
            value={step}
            onChange={(event) => setStep(event.target.value)}
            placeholder="The next physical piece"
            aria-label="Next physical piece"
            autoFocus
          />
          <Button type="submit" className="gap-1.5">
            <ArrowUpToLine size={16} strokeWidth={2.25} />
            Put it on Today
          </Button>
          <Button type="button" variant="outline" className="gap-1.5" onClick={() => onCheckIn(nudge.item!.id, step)}>
            <Save size={16} strokeWidth={2.25} />
            Save the step
          </Button>
        </form>
      )}

      {nudge.reason === 'loose-prune' && (
        <ul className="mt-3 flex max-h-64 flex-col gap-2 overflow-y-auto">
          {nudge.pruneItems.map((item) => (
            <li
              key={item.id}
              className={cn(
                'rounded-lg border border-paper/15 p-2',
                rowExit[item.id] === 'cut' && 'nag-row-collapse',
                rowExit[item.id] === 'keep' && 'nag-keep-exit',
              )}
            >
              <p className="text-sm">{item.text}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" className="gap-1.5" onClick={() => rowAct(item.id, 'cut', () => onMakeToday(item.id))}>
                  <KindIcon kind="today" size={14} strokeWidth={2.25} />
                  Today
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => rowAct(item.id, 'cut', () => onDelete(item.id))}>
                  <Trash2 size={14} strokeWidth={2.25} />
                  Delete
                </Button>
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => rowAct(item.id, 'keep', () => onKeep(item.id))}>
                  <Pin size={14} strokeWidth={2.25} />
                  Keep
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {nudge.item && nudge.reason !== 'loose-prune' && (
          <Button
            className={cn('h-11 w-full justify-between text-[15px]', slamming && 'bg-paper text-ink hover:bg-paper')}
            onClick={() => onDone(nudge.item!.id)}
          >
            <span className="flex items-center gap-2">
              <Check size={18} strokeWidth={3} />
              {slamming ? 'DONE' : nudge.askNextStep ? 'Objective done' : 'Done'}
            </span>
            <Key tone="ink">d</Key>
          </Button>
        )}
        {nudge.allowRoll && nudge.item && (
          <Button variant="outline" className="w-full justify-between" onClick={() => onRoll(nudge.item!.id)}>
            <span className="flex items-center gap-2">
              <CalendarClock size={16} strokeWidth={2.25} />
              Roll to tomorrow
            </span>
            <Key>r</Key>
          </Button>
        )}
        {options.map((option) => (
          <Button
            key={option.choice}
            variant="outline"
            className="w-full justify-between"
            onClick={() =>
              nudge.reason === 'loose-prune' || !nudge.item
                ? onSnoozePrune(option.choice)
                : onSnooze(nudge.item.id, option.choice)
            }
          >
            <span className="flex items-center gap-2">
              <Clock size={15} strokeWidth={2.25} className="text-paper/50" />
              {option.label}
              {!debug && option.hint ? <span className="font-mono text-[11px] text-paper/45">{option.hint}</span> : null}
            </span>
            <Key>{KEYS[option.choice]}</Key>
          </Button>
        ))}
      </div>
    </div>
  )
}
