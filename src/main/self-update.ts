import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { BUILD_FILE, contiguousParts, parseBuildFile, parseLatestFile, shouldUpdate, updaterScript, type RemoteBuild } from '../shared/self-update'

export interface UpdateCheck {
  action: 'updated' | 'current' | 'waiting' | 'skipped'
  detail?: string
}

function enabled(): boolean {
  if (process.env.WORK_NAG_NO_UPDATE === '1') return false
  return process.platform === 'win32' || process.env.WORK_NAG_SELF_UPDATE === '1'
}

function updateUrl(): string | null {
  const env = process.env.WORK_NAG_UPDATE_URL?.trim()
  if (env) return env
  const candidates = [
    path.join(process.resourcesPath ?? '', 'update-url.txt'),
    path.join(process.cwd(), 'build', 'update-url.txt'),
  ]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    const url = fs.readFileSync(file, 'utf8').trim()
    if (url) return url
  }
  return null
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

function systemExe(name: string): string {
  const root = process.env.SystemRoot || 'C:\\Windows'
  return path.join(root, 'System32', name)
}

function note(line: string): void {
  const text = `${new Date().toISOString()} ${line}\n`
  console.log(line)
  try {
    fs.appendFileSync(path.join(os.tmpdir(), 'work-nag-update.log'), text)
  } catch {
    // The update can still proceed if the log cannot be written.
  }
}

function isUpdateDir(dir: string): boolean {
  try {
    return fs.readdirSync(dir).some((name) => name === BUILD_FILE || name.startsWith('WorkNag.zip.'))
  } catch {
    return false
  }
}

function walkForUpdates(root: string, depth: number, found: string[]): void {
  if (depth > 6 || found.length > 8) return
  let names: string[] = []
  try {
    names = fs.readdirSync(root)
  } catch {
    return
  }
  if (isUpdateDir(root)) {
    found.push(root)
    return
  }
  for (const name of names) {
    if (name === 'node_modules' || name === '.git') continue
    const child = path.join(root, name)
    try {
      if (fs.statSync(child).isDirectory()) walkForUpdates(child, depth + 1, found)
    } catch {
      // Skip entries that disappear while the store is syncing.
    }
  }
}

function publishedDirs(): string[] {
  const override = process.env.WORK_NAG_UPDATE_DIR
  if (override) return [override]
  const home = process.env.USERPROFILE || os.homedir()
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const roots = [
    path.join(local, 'Cursor', 'AgentStores'),
    path.join(roaming, 'Cursor', 'AgentStores'),
  ]
  const found: string[] = []
  for (const root of roots) walkForUpdates(root, 0, found)
  return found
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
  const hash = createHash('sha256')
  const read = (file: string) =>
    new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(file)
      stream.on('data', (chunk) => hash.update(chunk))
      stream.on('error', reject)
      stream.on('end', () => resolve())
    })
  return files.reduce((chain, file) => chain.then(() => read(file)), Promise.resolve()).then(() => hash.digest('hex'))
}

async function joinParts(files: string[], dest: string): Promise<void> {
  const out = fs.createWriteStream(dest)
  for (const file of files) await pipeline(fs.createReadStream(file), out, { end: false })
  await new Promise<void>((resolve, reject) => out.end((error: Error | null | undefined) => (error ? reject(error) : resolve())))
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
async function installZipFile(zip: string, id: string, quit: () => void): Promise<UpdateCheck> {
  const lock = path.join(os.tmpdir(), 'work-nag-updating')
  if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs < 3 * 60_000) {
    return { action: 'waiting', detail: 'An update is already being installed.' }
  }
  fs.writeFileSync(lock, String(Date.now()))

  const staging = path.join(os.tmpdir(), `work-nag-update-${Date.now()}`)
  try {
    fs.mkdirSync(staging, { recursive: true })
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        systemExe('WindowsPowerShell\\v1.0\\powershell.exe'),
        ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${staging.replace(/'/g, "''")}' -Force`],
        { windowsHide: true },
      )
      child.on('error', reject)
      child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Expand-Archive failed (${code})`))))
    })
    if (!fs.existsSync(path.join(staging, 'Work Nag.exe'))) throw new Error('the update zip has no Work Nag.exe')
  } catch (error) {
    fs.rmSync(lock, { force: true })
    throw error
  }

  const dest = path.dirname(process.execPath)
  const script = path.join(os.tmpdir(), 'work-nag-apply-update.ps1')
  fs.writeFileSync(script, updaterScript({ pid: process.pid, staging, dest, lock }))
  const apply = spawn(
    systemExe('WindowsPowerShell\\v1.0\\powershell.exe'),
    ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', script],
    { detached: true, stdio: 'ignore', windowsHide: true },
  )
  apply.unref()
  note(`installing ${id} over ${dest}`)
  setTimeout(quit, 400)
  return { action: 'updated', detail: id }
}

async function download(url: string): Promise<Response> {
  // Chromium's network stack follows the Windows proxy and certificate store. Node's fetch does not.
  if (process.versions.electron) {
    const { net } = await import('electron')
    return net.fetch(url)
  }
  return fetch(url)
}

function errorDetail(error: unknown): string {
  if (!(error instanceof Error)) return 'Update failed.'
  const cause = error.cause
  if (cause instanceof Error && cause.message) {
    const code = 'code' in cause && typeof cause.code === 'string' ? ` (${cause.code})` : ''
    return `${error.message}: ${cause.message}${code}`
  }
  return error.message
}

async function installFromUrl(url: string, quit: () => void): Promise<UpdateCheck> {
  if (!/^https:\/\//i.test(url)) return { action: 'waiting', detail: 'The update address must be https.' }
  const response = await download(url)
  if (!response.ok) return { action: 'waiting', detail: `The update address returned ${response.status}.` }
  const latest = parseLatestFile(await response.text())
  if (!latest) return { action: 'waiting', detail: 'The update file is not ready.' }
  const local = localBuildId()
  if (!shouldUpdate(local, latest)) {
    note(`already running ${local}`)
    return { action: 'current', detail: local ?? latest.id }
  }
  if (process.env.WORK_NAG_UPDATE_DRY === '1') return { action: 'current', detail: `dry run, would install ${latest.id}` }

  const zipResponse = await download(latest.zip)
  if (!zipResponse.ok) return { action: 'waiting', detail: `The zip returned ${zipResponse.status}.` }
  const bytes = Buffer.from(await zipResponse.arrayBuffer())
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== latest.sha256) {
    note(`hash not ready, have ${actual.slice(0, 12)} want ${latest.sha256.slice(0, 12)}`)
    return { action: 'waiting', detail: 'The downloaded zip does not match.' }
  }
  const zip = path.join(os.tmpdir(), 'WorkNag-update.zip')
  fs.writeFileSync(zip, bytes)
  return installZipFile(zip, latest.id, quit)
}

export async function installUpdateIfReady(quit: () => void): Promise<UpdateCheck> {
  try {
    if (!enabled()) return { action: 'skipped', detail: 'updates run in the Windows app' }
    const url = updateUrl()
    if (url && !process.env.WORK_NAG_UPDATE_DIR) return await installFromUrl(url, quit)
    const dirs = publishedDirs()
    const dir = newest(dirs)
    if (!dir) {
      note('no Work Nag update folder under Cursor AgentStores')
      return { action: 'skipped', detail: 'No update folder in Cursor AgentStores yet.' }
    }
    const found = readRemote(dir)
    if (!found) {
      note(`update folder incomplete: ${dir}`)
      return { action: 'waiting', detail: 'The update is still syncing.' }
    }
    const local = localBuildId()
    if (!shouldUpdate(local, found.remote)) {
      note(`already running ${local}`)
      return { action: 'current', detail: local ?? found.remote.id }
    }

    const actual = await hashParts(found.parts)
    if (actual !== found.remote.sha256) {
      note(`hash not ready, have ${actual.slice(0, 12)} want ${found.remote.sha256.slice(0, 12)}`)
      return { action: 'waiting', detail: 'The update is still syncing.' }
    }
    if (process.env.WORK_NAG_UPDATE_DRY === '1') return { action: 'current', detail: `dry run, would install ${found.remote.id}` }

    const zip = path.join(os.tmpdir(), 'WorkNag-update.zip')
    await joinParts(found.parts, zip)
    return installZipFile(zip, found.remote.id, quit)
  } catch (error) {
    const message = errorDetail(error)
    note(`update failed: ${message}`)
    return { action: 'waiting', detail: message }
  }
}
