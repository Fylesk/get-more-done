import path from 'node:path'

/** Written beside the zip parts. Line 1 is the build id, line 2 is the sha256 of the joined parts. */
export const BUILD_FILE = 'WorkNag.build'
export const PART_PREFIX = 'WorkNag.zip.'

export interface RemoteBuild {
  id: string
  sha256: string
}

/** `WorkNag.zip.0`, `.1`, … with no gaps. A gap means the folder is mid-sync. */
export function contiguousParts(names: string[]): string[] | null {
  const indexes = names
    .map((name) => {
      if (!name.startsWith(PART_PREFIX)) return -1
      const rest = name.slice(PART_PREFIX.length)
      if (!/^\d+$/.test(rest)) return -1
      return Number(rest)
    })
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)
  if (indexes.length === 0 || indexes[0] !== 0) return null
  for (let i = 0; i < indexes.length; i++) {
    if (indexes[i] !== i) return null
  }
  return indexes.map((index) => `${PART_PREFIX}${index}`)
}

export function parseBuildFile(text: string): RemoteBuild | null {
  const [id, sha256] = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!id || !/^[0-9a-f]{64}$/i.test(sha256 ?? '')) return null
  return { id, sha256: sha256.toLowerCase() }
}

/** A different remote id is a newer build. The same id, or an unreadable remote, is not. */
export function shouldUpdate(localId: string | null, remote: RemoteBuild | null): boolean {
  if (!remote) return false
  return remote.id !== (localId ?? '').trim()
}

export function updateDirs(home: string, storeNames: string[]): string[] {
  return storeNames.map((name) =>
    path.join(home, 'AppData', 'Local', 'Cursor', 'AgentStores', 'cursor_agent_stores', name, 'files', 'media', 'work-nag-windows'),
  )
}

/**
 * Waits until this process is gone, copies the staged folder over the install, and starts the new exe.
 * Robocopy's success codes are non-zero, so the script does not check them.
 */
export function updaterScript(options: { pid: number; staging: string; dest: string }): string {
  const staging = options.staging.replace(/"/g, '')
  const dest = options.dest.replace(/"/g, '')
  const exe = path.join(dest, 'Work Nag.exe')
  return [
    '@echo off',
    'setlocal',
    'set /a n=0',
    'ping -n 2 127.0.0.1 >nul',
    'taskkill /F /IM "Work Nag.exe" >nul 2>&1',
    ':wait',
    'tasklist /FI "IMAGENAME eq Work Nag.exe" | find /I "Work Nag.exe" >nul',
    'if errorlevel 1 goto copy',
    'set /a n+=1',
    'if %n% GEQ 20 goto copy',
    'ping -n 2 127.0.0.1 >nul',
    'goto wait',
    ':copy',
    `robocopy "${staging}" "${dest}" /E /R:2 /W:1 /NFL /NDL /NJH /NJS`,
    `start "" "${exe}"`,
    `rmdir /s /q "${staging}"`,
    'del "%~f0"',
    '',
  ].join('\r\n')
}
