import { ChevronUp, Minus, Settings, X } from 'lucide-react'
import type { Action } from '@shared/types'
import { cn } from '@/lib/utils'

export function WindowControls({
  onAct,
  canCollapse,
  expanded,
  tone = 'dark',
  settingsOpen = false,
  onSettings,
}: {
  onAct: (action: Action) => void
  canCollapse: boolean
  expanded: boolean
  tone?: 'dark' | 'alert'
  settingsOpen?: boolean
  onSettings?: () => void
}) {
  const base =
    tone === 'alert'
      ? 'text-ink/70 hover:bg-ink/15 hover:text-ink'
      : 'text-paper/50 hover:bg-paper/10 hover:text-paper'
  const button = cn('no-drag flex h-7 w-7 items-center justify-center rounded-md transition-colors', base)
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {expanded && canCollapse && (
        <button
          type="button"
          className={button}
          title="Back to the strip (Esc)"
          aria-label="Back to the strip"
          onClick={() => onAct({ type: 'set-expanded', expanded: false })}
        >
          <ChevronUp size={16} strokeWidth={2.25} />
        </button>
      )}
      {onSettings && (
        <button
          type="button"
          className={cn(button, settingsOpen && (tone === 'alert' ? 'bg-ink/15 text-ink' : 'bg-paper/10 text-paper'))}
          title="Settings"
          aria-label="Settings"
          aria-pressed={settingsOpen}
          onClick={onSettings}
        >
          <Settings size={16} strokeWidth={2.25} />
        </button>
      )}
      <button type="button" className={button} title="Minimize" aria-label="Minimize" onClick={() => onAct({ type: 'minimize' })}>
        <Minus size={16} strokeWidth={2.25} />
      </button>
      <button
        type="button"
        className={cn(button, tone === 'alert' ? 'hover:!bg-ink hover:!text-signal' : 'hover:!bg-signal hover:!text-ink')}
        title="Close to the tray. Quit is in the tray menu."
        aria-label="Close to the tray"
        onClick={() => onAct({ type: 'hide' })}
      >
        <X size={16} strokeWidth={2.25} />
      </button>
    </div>
  )
}
