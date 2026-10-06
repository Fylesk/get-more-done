import type { Action } from '@shared/types'

export function WindowControls({
  onAct,
  canCollapse,
  expanded,
  tone = 'dark',
}: {
  onAct: (action: Action) => void
  canCollapse: boolean
  expanded: boolean
  tone?: 'dark' | 'alert'
}) {
  const base =
    tone === 'alert'
      ? 'text-ink/70 hover:bg-ink/15 hover:text-ink'
      : 'text-paper/55 hover:bg-paper/10 hover:text-paper'
  const button = `no-drag flex h-7 w-8 items-center justify-center font-mono text-[13px] leading-none ${base}`
  return (
    <div className="flex shrink-0 items-center">
      {expanded && canCollapse && (
        <button
          type="button"
          className={button}
          title="Back to the strip (Esc)"
          aria-label="Back to the strip"
          onClick={() => onAct({ type: 'set-expanded', expanded: false })}
        >
          ▴
        </button>
      )}
      <button type="button" className={button} title="Minimize" aria-label="Minimize" onClick={() => onAct({ type: 'minimize' })}>
        –
      </button>
      <button
        type="button"
        className={`${button} hover:!bg-signal hover:!text-ink`}
        title="Close to the tray. Quit is in the tray menu."
        aria-label="Close to the tray"
        onClick={() => onAct({ type: 'hide' })}
      >
        ×
      </button>
    </div>
  )
}
