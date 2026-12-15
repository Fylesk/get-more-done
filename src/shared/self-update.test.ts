import { describe, expect, it } from 'vitest'
import { contiguousParts, parseBuildFile, parseLatestFile, shouldUpdate, updaterScript, updateDirs } from './self-update'

const sha = 'ab'.repeat(32)

describe('finding a published build', () => {
  it('reads the id and the hash', () => {
    expect(parseBuildFile(`534d426\n${sha}\n`)).toEqual({ id: '534d426', sha256: sha })
  })

  it('rejects a file that is still being written', () => {
    expect(parseBuildFile('534d426\n')).toBeNull()
    expect(parseBuildFile('')).toBeNull()
    expect(parseBuildFile(`534d426\nnot-a-hash`)).toBeNull()
  })

  it('reads a hosted zip address', () => {
    expect(parseLatestFile(`534d426\n${sha}\nhttps://example.com/WorkNag.zip\n`)).toEqual({
      id: '534d426',
      sha256: sha,
      zip: 'https://example.com/WorkNag.zip',
    })
    expect(parseLatestFile(`534d426\n${sha}\n`)).toBeNull()
    expect(parseLatestFile(`534d426\n${sha}\nhttp://example.com/WorkNag.zip`)).toBeNull()
  })

  it('wants the parts in order, and waits if one is missing', () => {
    expect(contiguousParts(['WorkNag.zip.1', 'WorkNag.zip.0', 'notes.txt'])).toEqual(['WorkNag.zip.0', 'WorkNag.zip.1'])
    expect(contiguousParts(['WorkNag.zip.0', 'WorkNag.zip.2'])).toBeNull()
    expect(contiguousParts(['WorkNag.zip.1'])).toBeNull()
    expect(contiguousParts([])).toBeNull()
  })

  it('updates only when the published id is different', () => {
    const remote = { id: 'new', sha256: sha }
    expect(shouldUpdate('old', remote)).toBe(true)
    expect(shouldUpdate(null, remote)).toBe(true)
    expect(shouldUpdate('new', remote)).toBe(false)
    expect(shouldUpdate('old', null)).toBe(false)
  })

  it('looks in each synced agent store', () => {
    const dirs = updateDirs('C:\\Users\\me', ['bc-1', 'bc-2'])
    expect(dirs[0].replace(/\\/g, '/')).toBe(
      'C:/Users/me/AppData/Local/Cursor/AgentStores/cursor_agent_stores/bc-1/files/media/work-nag-windows',
    )
    expect(dirs).toHaveLength(2)
  })
})

describe('the swap script', () => {
  it('copies and restarts without opening a command window', () => {
    const script = updaterScript({
      pid: 4242,
      staging: 'C:\\Temp\\stage',
      dest: 'C:\\Users\\me\\AppData\\Local\\WorkNag',
      lock: 'C:\\Temp\\work-nag-updating',
    })
    expect(script).toContain("ProcessName -eq 'Work Nag'")
    expect(script).toContain("robocopy 'C:\\Temp\\stage' 'C:\\Users\\me\\AppData\\Local\\WorkNag'")
    expect(script).toContain('Work Nag.exe')
    expect(script).toContain('work-nag-updating')
    expect(script).not.toContain('cmd')
  })
})
