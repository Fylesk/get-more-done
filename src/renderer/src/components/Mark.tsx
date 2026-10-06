import { cn } from '@/lib/utils'

const INK = 'var(--color-ink)'
const SIGNAL = 'var(--color-signal)'

/** The Work Nag mark: a rounded tile with a blunt exclamation. Same shape as the app icon. */
export function Mark({
  size = 22,
  tone = 'signal',
  className,
}: {
  size?: number
  tone?: 'signal' | 'ink'
  className?: string
}) {
  const tile = tone === 'signal' ? SIGNAL : INK
  const glyph = tone === 'signal' ? INK : SIGNAL
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={cn('shrink-0', className)}>
      <rect x="1" y="1" width="22" height="22" rx="6" fill={tile} />
      <rect x="10.25" y="5" width="3.5" height="9.5" rx="1.75" fill={glyph} />
      <circle cx="12" cy="18.25" r="2" fill={glyph} />
    </svg>
  )
}
