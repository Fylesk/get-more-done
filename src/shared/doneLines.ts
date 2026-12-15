import type { Kind } from './types'

/** Finish lines. Bigger work gets a bigger line. */
export const DONE_LINES: Record<Kind, readonly string[]> = {
  today: ['pop. gone.', 'cleared.', 'nice hit.', 'sent.', 'clean.', 'well fucking done', 'finally, eh', 'dead.'],
  'short-fuse': ['early. good.', 'before it burned.', 'fuse out.', 'ahead. rude.', 'tomorrow lost.'],
  loose: ['small. still done.', 'picked it up.', 'loose end. tied.', 'it counted.'],
  objective: ['the long one fell.', 'objective. down.', 'that was the mountain.', 'grand. actually.', 'you ended it.'],
}

export function pickDoneLine(kindOrRandom: Kind | (() => number) = 'today', random: () => number = Math.random): string {
  const kind = typeof kindOrRandom === 'function' ? 'today' : kindOrRandom
  const roll = typeof kindOrRandom === 'function' ? kindOrRandom : random
  const lines = DONE_LINES[kind]
  const index = Math.min(lines.length - 1, Math.floor(roll() * lines.length))
  return lines[index]
}
