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

export interface LatestBuild extends RemoteBuild {
  zip: string
}

/** Line 1 is the build id, line 2 is the sha256, line 3 is the https address of the zip. */
export function parseLatestFile(text: string): LatestBuild | null {
  const [id, sha256, zip] = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const remote = parseBuildFile(`${id ?? ''}\n${sha256 ?? ''}\n`)
  if (!remote || !zip || !/^https:\/\//i.test(zip)) return null
  return { ...remote, zip }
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

/** Hidden PowerShell swap. No console window, and it removes the lock when it finishes. */
export function updaterScript(options: { pid: number; staging: string; dest: string; lock: string }): string {
  const q = (value: string) => `'${value.replace(/'/g, "''")}'`
  const exe = path.join(options.dest, 'Work Nag.exe')
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'Start-Sleep -Seconds 1',
    "Get-Process | Where-Object { $_.ProcessName -eq 'Work Nag' } | Stop-Process -Force",
    'Start-Sleep -Seconds 2',
    `robocopy ${q(options.staging)} ${q(options.dest)} /E /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null`,
    `Start-Process -FilePath ${q(exe)}`,
    `Remove-Item -LiteralPath ${q(options.staging)} -Recurse -Force`,
    `Remove-Item -LiteralPath ${q(options.lock)} -Force`,
    'Remove-Item -LiteralPath $PSCommandPath -Force',
    '',
  ].join('\r\n')
}
