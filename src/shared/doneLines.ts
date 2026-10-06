/** Short hits shown when a task is marked done. One is picked at random. */
export const DONE_LINES = [
  'well fucking done',
  'finally, eh',
  'about time',
  'look at you',
  'we move',
  'ate that',
  "it's giving done",
  'say less',
  'no notes',
  'you cooked',
  'nasty work',
  'clocked it',
  'too easy',
  'dead. buried.',
  'respectfully, done',
  'sent it',
  'get out',
  'clean work',
  'hell yes',
  "that's the one",
] as const

export function pickDoneLine(random: () => number = Math.random): string {
  const index = Math.min(DONE_LINES.length - 1, Math.floor(random() * DONE_LINES.length))
  return DONE_LINES[index]
}
