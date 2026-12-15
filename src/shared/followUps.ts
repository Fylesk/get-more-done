import type { Item } from './types'
import { formatDue } from './time'

export type FollowUpStage = 'hidden' | 'soon' | 'due'

export function isAssigned(item: Item): boolean {
  return !item.doneAt && !!item.assignedAt && !!item.followUpAt
}

export function assignedItems(items: Item[]): Item[] {
  return items
    .filter(isAssigned)
    .sort((a, b) => (a.followUpAt ?? '').localeCompare(b.followUpAt ?? ''))
}

/** The quiet strip line starts once 75% of the user's chosen wait has elapsed. */
export function followUpStage(item: Item, now: Date): FollowUpStage {
  if (!isAssigned(item)) return 'hidden'
  const start = new Date(item.assignedAt!).getTime()
  const due = new Date(item.followUpAt!).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(due) || due <= start) return 'due'
  if (now.getTime() >= due) return 'due'
  const threshold = start + (due - start) * 0.75
  return now.getTime() >= threshold ? 'soon' : 'hidden'
}

export function followUpStatus(item: Item, now: Date): string {
  if (!item.followUpAt) return 'delegated'
  const due = new Date(item.followUpAt)
  return followUpStage(item, now) === 'due' ? 'follow up now' : `follow up ${formatDue(due, now)}`
}

export function nextFollowUps(items: Item[], now: Date): { due?: Item; soon?: Item } {
  let due: Item | undefined
  let soon: Item | undefined
  for (const item of assignedItems(items)) {
    const stage = followUpStage(item, now)
    if (stage === 'due' && !due) due = item
    if (stage === 'soon' && !soon) soon = item
  }
  return { due, soon }
}
