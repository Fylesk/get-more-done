import { useMemo, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

function localInputValue(day: Date): string {
  const offset = day.getTimezoneOffset() * 60_000
  return new Date(day.getTime() - offset).toISOString().slice(0, 16)
}

export function FollowUpPicker({
  now,
  rescheduling = false,
  onPick,
  onCancel,
}: {
  now: Date
  rescheduling?: boolean
  onPick: (followUpAt: string) => void
  onCancel: () => void
}) {
  const initial = useMemo(() => new Date(now.getTime() + 24 * 60 * 60_000), [now])
  const [custom, setCustom] = useState(() => localInputValue(initial))
  const presets = [
    { label: '1 hour', ms: 60 * 60_000 },
    { label: 'Tomorrow', ms: 24 * 60 * 60_000 },
    { label: '3 days', ms: 3 * 24 * 60 * 60_000 },
    { label: '1 week', ms: 7 * 24 * 60 * 60_000 },
  ]

  function submitCustom() {
    const value = new Date(custom)
    if (Number.isFinite(value.getTime()) && value.getTime() > now.getTime()) onPick(value.toISOString())
  }

  return (
    <div className="mx-2 mb-2 rounded-lg border border-signal/35 bg-signal/[0.07] p-2.5" onClick={(event) => event.stopPropagation()}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-medium">
          <CalendarClock size={14} strokeWidth={2.25} className="text-signal" />
          {rescheduling ? 'When should I ask again?' : 'When should you follow up?'}
        </p>
        <Button type="button" size="icon-sm" variant="ghost" aria-label="Cancel" title="Cancel" onClick={onCancel}>
          <X size={14} strokeWidth={2.25} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {presets.map((preset) => (
          <Button
            key={preset.label}
            type="button"
            size="sm"
            variant="outline"
            className="h-7"
            onClick={() => onPick(new Date(now.getTime() + preset.ms).toISOString())}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <div className="mt-2 flex gap-1">
        <input
          type="datetime-local"
          value={custom}
          min={localInputValue(new Date(now.getTime() + 60_000))}
          onChange={(event) => setCustom(event.target.value)}
          className="h-8 min-w-0 flex-1 rounded-md border border-paper/20 bg-ink px-2 text-xs text-paper outline-none focus:border-signal"
          aria-label="Custom follow-up time"
        />
        <Button type="button" size="sm" className="h-8" onClick={submitCustom}>
          Set
        </Button>
      </div>
    </div>
  )
}
