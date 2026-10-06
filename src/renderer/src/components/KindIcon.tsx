import { Flame, Inbox, Sun, Target, type LucideProps } from 'lucide-react'
import type { Kind } from '@shared/types'

const ICONS = {
  today: Sun,
  'short-fuse': Flame,
  loose: Inbox,
  objective: Target,
} satisfies Record<Kind, unknown>

export function KindIcon({ kind, ...props }: { kind: Kind } & LucideProps) {
  const Icon = ICONS[kind]
  return <Icon aria-hidden {...props} />
}
