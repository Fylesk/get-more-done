import fs from 'node:fs'
import path from 'node:path'
import type { PersistedState } from '../shared/types'
import { emptyState, normalizeState } from '../shared/urgency'

export function readState(file: string): { state: PersistedState; error?: string } {
  try {
    if (!fs.existsSync(file)) return { state: emptyState() }
    const raw = fs.readFileSync(file, 'utf8')
    return { state: normalizeState(JSON.parse(raw)) }
  } catch (error) {
    console.error('list file unreadable', error)
    const backup = `${file}.bak`
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, backup)
    } catch (copyError) {
      console.error('backup failed', copyError)
    }
    return {
      state: emptyState(),
      error: 'The list file was unreadable, so this is a new list. The old file is beside it as a .bak.',
    }
  }
}

export function writeState(file: string, state: PersistedState): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
  fs.renameSync(tmp, file)
}
