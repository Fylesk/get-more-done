import type { Action, StripModel } from '@shared/types'
import { CountTick } from '@/components/CountTick'
import { WindowControls } from '@/components/WindowControls'

export function StripView({
  strip,
  onOpen,
  onAct,
}: {
  strip: StripModel
  onOpen: () => void
  onAct: (action: Action) => void
}) {
  return (
    <div className={`drag flex h-full items-stretch ${strip.alert ? 'bg-signal text-ink' : 'bg-ink text-paper'}`}>
      <div className="flex w-3 shrink-0 items-center justify-center text-[10px] tracking-tighter text-current/40" aria-hidden>
        ||
      </div>
      <button
        type="button"
        className={`no-drag flex min-w-0 flex-1 items-center gap-3 px-2 text-left ${
          strip.hotFuse && !strip.alert ? 'border-l-4 border-signal pl-2' : ''
        }`}
        onClick={onOpen}
      >
        <span className="shrink-0 font-mono text-[12px] tracking-[0.14em]">
          <CountTick token={strip.todayCount}>{strip.todayCount}</CountTick> TODAY
        </span>
        <span className="truncate text-[14px] leading-none">{strip.line}</span>
        {strip.meetingMute && (
          <span className={`shrink-0 font-mono text-[10px] tracking-[0.14em] ${strip.alert ? 'text-ink' : 'text-signal'}`}>
            MEETING
          </span>
        )}
      </button>
      <div className="flex items-center pr-1">
        <WindowControls onAct={onAct} canCollapse={false} expanded={false} tone={strip.alert ? 'alert' : 'dark'} />
      </div>
    </div>
  )
}
