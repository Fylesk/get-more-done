import { cn } from '@/lib/utils'

const DOTS: [number, number, string][] = [
  [0.5, 2.5, 'rgb(var(--paper))'],
  [1.5, 3.5, 'rgb(var(--paper))'],
  [2.5, 4.5, 'rgb(var(--paper))'],
  [3.5, 3.5, 'rgb(var(--paper))'],
  [4.5, 2.5, 'rgb(var(--paper))'],
  [5.5, 1.5, 'rgb(var(--paper))'],
  [6.5, 0.5, 'rgb(var(--signal))'],
]

/** Seven-dot check. The tip is the only orange. */
export function Mark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={(size * 5) / 7} viewBox="0 0 7 5" aria-hidden className={cn('shrink-0', className)}>
      {Array.from({ length: 35 }, (_, index) => {
        const col = index % 7
        const row = Math.floor(index / 7)
        return <circle key={index} cx={col + 0.5} cy={row + 0.5} r="0.36" fill="rgb(var(--paper))" opacity="0.16" />
      })}
      {DOTS.map(([cx, cy, fill]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="0.36" fill={fill} />
      ))}
    </svg>
  )
}
