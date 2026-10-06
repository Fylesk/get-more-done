import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BUILD_FILE, contiguousParts, parseBuildFile, shouldUpdate, updaterScript, updateDirs, type RemoteBuild } from '../shared/self-update'

export interface UpdateCheck {
  action: 'updated' | 'current' | 'waiting' | 'skipped'
  detail?: string
}

function enabled(): boolean {
  if (process.env.WORK_NAG_NO_UPDATE === '1') return false
  return process.platform === 'win32' || process.env.WORK_NAG_SELF_UPDATE === '1'
}

function localBuildId(): string | null {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'build-id.txt'),
    path.join(process.cwd(), 'build', 'build-id.txt'),
  ]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    const id = fs.readFileSync(file, 'utf8').trim()
    if (id) return id
  }
  return null
}

function publishedDirs(): string[] {
  const override = process.env.WORK_NAG_UPDATE_DIR
  if (override) return [override]
  const home = process.env.USERPROFILE || os.homedir()
  const root = path.join(home, 'AppData', 'Local', 'Cursor', 'AgentStores', 'cursor_agent_stores')
  let names: string[] = []
  try {
    names = fs.readdirSync(root)
  } catch {
    return []
  }
  return updateDirs(home, names).filter((dir) => fs.existsSync(path.join(dir, BUILD_FILE)))
}

function newest(dirs: string[]): string | null {
  let best: string | null = null
  let bestTime = -1
  for (const dir of dirs) {
    const file = path.join(dir, BUILD_FILE)
    let mtime = 0
    try {
      mtime = fs.statSync(file).mtimeMs
    } catch {
      continue
    }
    if (mtime >= bestTime) {
      best = dir
      bestTime = mtime
    }
  }
  return best
}

function hashParts(files: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    let index = 0
    const next = () => {
      if (index >= files.length) {
        resolve(hash.digest('hex'))
        return
      }
      const stream = fs.createReadStream(files[index])
      index += 1
      stream.on('data', (chunk) => hash.update(chunk))
      stream.on('error', reject)
      stream.on('end', next)
    }
    next()
  })
}

function joinParts(files: string[], dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest)
    let index = 0
    const next = () => {
      if (index >= files.length) {
        out.end()
        return
      }
      const stream = fs.createReadStream(files[index])
      index += 1
      stream.on('error', reject)
      stream.on('end', next)
      stream.pipe(out, { end: false })
    }
    out.on('finish', () => resolve())
    out.on('error', reject)
    next()
  })
}

function readRemote(dir: string): { remote: RemoteBuild; parts: string[] } | null {
  let text = ''
  try {
    text = fs.readFileSync(path.join(dir, BUILD_FILE), 'utf8')
  } catch {
    return null
  }
  const remote = parseBuildFile(text)
  if (!remote) return null
  let names: string[] = []
  try {
    names = fs.readdirSync(dir)
  } catch {
    return null
  }
  const parts = contiguousParts(names)
  if (!parts) return null
  return { remote, parts: parts.map((name) => path.join(dir, name)) }
}

/**
 * If the synced folder has a finished build with a different id, stage it, hand the swap to a
 * script that runs after this process exits, and quit. A hash that does not match yet means the
 * folder is still syncing, so this waits for the next check.
 */
export async function installUpdateIfReady(quit: () => void): Promise<UpdateCheck> {
  if (!enabled()) return { action: 'skipped' }
  const dir = newest(publishedDirs())
  if (!dir) return { action: 'skipped', detail: 'no published build' }
  const found = readRemote(dir)
  if (!found) return { action: 'waiting', detail: 'build file or parts are incomplete' }
  if (!shouldUpdate(localBuildId(), found.remote)) return { action: 'current', detail: found.remote.id }

  const actual = await hashParts(found.parts)
  if (actual !== found.remote.sha256) return { action: 'waiting', detail: 'parts do not match the published hash yet' }
  if (process.env.WORK_NAG_UPDATE_DRY === '1') return { action: 'current', detail: `dry run, would install ${found.remote.id}` }

  const staging = path.join(os.tmpdir(), 'work-nag-update')
  const zip = path.join(os.tmpdir(), 'WorkNag-update.zip')
  fs.rmSync(staging, { recursive: true, force: true })
  fs.mkdirSync(staging, { recursive: true })
  await joinParts(found.parts, zip)
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${staging.replace(/'/g, "''")}' -Force`],
      { windowsHide: true },
    )
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`expand failed (${code})`))))
  })
  if (!fs.existsSync(path.join(staging, 'Work Nag.exe'))) throw new Error('the update zip has no Work Nag.exe')

  const dest = path.dirname(process.execPath)
  const script = path.join(os.tmpdir(), 'work-nag-apply-update.cmd')
  fs.writeFileSync(script, updaterScript({ pid: process.pid, staging, dest }))
  const apply = spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true })
  apply.unref()
  console.log(`update ${found.remote.id} staged, restarting`)
  quit()
  return { action: 'updated', detail: found.remote.id }
}
