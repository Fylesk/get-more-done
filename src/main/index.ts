import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  shell,
  type NativeImage,
} from 'electron'
import { HOTKEY, IPC, type Action, type DeviceUse, type HostSnapshot, type ModalPlan } from '../shared/types'
import { applyDeviceUse, appsUsingDevice, CONSENT_STORE } from '../shared/devices'
import {
  applyAction,
  canCollapse,
  emptyState,
  evaluate,
  isMorningPending,
  nudgeMessage,
  nudgesSoFarToday,
  nudgeView,
  openFromToast,
  reconcile,
  recordNudge,
  repeatGapMs,
  ruleOptionsFromDebug,
  sampleState,
  TOASTS_BEFORE_SHAKE,
} from '../shared/urgency'
import { dayKey } from '../shared/time'
import { materializeRecurring } from '../shared/recurring'
import { readState, writeState } from './store'
import { installUpdateIfReady } from './self-update'
import designTokens from '../../design/tokens.json'

const WIDTH = 520
const STRIP_H = 68
const PANEL_H = 780

const debug = process.argv.includes('--debug') || process.env.WORK_NAG_DEBUG === '1'
const shotDir = process.env.WORK_NAG_SHOT_DIR

if (shotDir || process.env.WORK_NAG_NO_SANDBOX === '1') {
  app.commandLine.appendSwitch('no-sandbox')
  app.commandLine.appendSwitch('disable-dev-shm-usage')
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu')
}

if (process.platform === 'win32') app.setAppUserModelId('app.worknag.desktop')

function resourceFile(name: string): string | undefined {
  const candidates = [
    path.join(process.resourcesPath ?? '', name),
    path.join(process.cwd(), 'build', name),
    path.join(__dirname, '../../build', name),
  ]
  return candidates.find((candidate) => fs.existsSync(candidate))
}

let win: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let expanded = false
let programmatic = false
let trayOk = false
let loadError: string | undefined
let shakeNonce = 0
let shakeToken = 0
let lastShake = 0
let morningFor = ''
let dataFile = ''
let state = emptyState()
let saveTimer: ReturnType<typeof setTimeout> | null = null
let shakeLock = false
const liveToasts = new Set<Notification>()
let devicesQuietSince = Date.now()
let devicePolling = false
const APP_ID = 'app.worknag.desktop'

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function iconImage(): NativeImage {
  const candidates = [
    path.join(process.cwd(), 'build/icon.png'),
    path.join(app.getAppPath(), 'build/icon.png'),
    path.join(__dirname, '../../build/icon.png'),
  ]
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue
    const image = nativeImage.createFromPath(candidate)
    if (!image.isEmpty()) return image
  }
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  )
}

function snapshot(): HostSnapshot {
  return { state, expanded, debug, loadError, trayOk, shakeNonce }
}

function broadcast(): void {
  const snap = snapshot()
  if (win && !win.isDestroyed()) win.webContents.send(IPC.state, snap)
  rebuildTray()
}

function persist(): void {
  if (!dataFile) return
  writeState(dataFile, state)
}

function yank(): void {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  try {
    win.setAlwaysOnTop(true, 'screen-saver')
  } catch {
    win.setAlwaysOnTop(true)
  }
  win.moveTop()
  win.focus()
}

function layout(): void {
  if (!win || win.isDestroyed()) return
  const height = expanded ? PANEL_H : STRIP_H
  const current = win.getBounds()
  const display = screen.getDisplayMatching(current)
  const area = display.workArea
  let x = current.x
  let y = current.y
  if (x < area.x) x = area.x
  if (y < area.y) y = area.y
  if (x + WIDTH > area.x + area.width) x = area.x + area.width - WIDTH
  if (y + height > area.y + area.height) y = area.y + area.height - height
  programmatic = true
  win.setBounds({ x, y, width: WIDTH, height })
  programmatic = false
}

function setExpanded(next: boolean): void {
  if (!next && !canCollapse(state, new Date())) {
    yank()
    return
  }
  expanded = next
  layout()
  if (expanded) yank()
  broadcast()
}

function saveSpot(): void {
  if (!win || win.isDestroyed() || programmatic || shakeLock) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed() || programmatic || shakeLock) return
    const bounds = win.getBounds()
    const display = screen.getDisplayMatching(bounds)
    state = { ...state, window: { x: bounds.x, y: bounds.y, displayId: display.id } }
    persist()
  }, 200)
}

async function shake(): Promise<void> {
  if (!win || win.isDestroyed()) return
  const token = ++shakeToken
  const base = win.getBounds()
  shakeLock = true
  const offsets = [0, -18, 16, -14, 14, -9, 9, -5, 4, 0, -12, 10, 0]
  try {
    for (const dx of offsets) {
      if (token !== shakeToken || !win || win.isDestroyed()) return
      programmatic = true
      win.setPosition(base.x + dx, base.y)
      programmatic = false
      await sleep(42)
    }
    if (win && !win.isDestroyed()) {
      programmatic = true
      win.setPosition(base.x, base.y)
      programmatic = false
    }
  } finally {
    if (token === shakeToken) shakeLock = false
  }
}

function showNudge(reason: string, intensity: 'shake' | 'quiet'): void {
  expanded = true
  layout()
  yank()
  if (intensity === 'shake') {
    lastShake = Date.now()
    shakeNonce += 1
    void shake()
  }
  console.log(`nudge:fire ${reason} ${intensity}`)
  broadcast()
}

function showToast(plan: ModalPlan, now: Date): void {
  const item = state.items.find((entry) => entry.id === plan.itemId)
  if (!item) return
  const message = nudgeMessage(item, plan.reason, item.snoozeDay === dayKey(now) ? item.snoozesToday : 0, now)
  const warning =
    plan.intensity === 'shake' && nudgesSoFarToday(item, now) >= TOASTS_BEFORE_SHAKE ? ' Next time it shakes.' : ''
  const toast = new Notification({
    title: item.text,
    body: [message.headline, message.detail].filter(Boolean).join(' ') + warning,
    icon: resourceFile('icon.png'),
    silent: false,
  })
  liveToasts.add(toast)
  const release = () => liveToasts.delete(toast)
  toast.on('click', () => {
    release()
    state = openFromToast(state, plan.reason, item.id, new Date())
    persist()
    showNudge(plan.reason, 'quiet')
  })
  toast.on('close', release)
  toast.on('failed', (_event, error) => {
    release()
    console.error('toast failed', error)
    if (state.pendingNudge) return
    state = openFromToast(state, plan.reason, item.id, new Date())
    persist()
    showNudge(plan.reason, 'quiet')
  })
  toast.show()
  console.log(`nudge:toast ${plan.reason} ${nudgesSoFarToday(item, now)}`)
}

function tick(): void {
  const now = new Date()
  const opts = ruleOptionsFromDebug(debug)
  const recurring = materializeRecurring(state, now)
  const next = reconcile(recurring)
  if (next !== state) {
    state = next
    persist()
  }
  const evaluation = evaluate(state, now, opts)
  if (evaluation.modal) {
    let plan = evaluation.modal
    if (plan.delivery === 'toast' && !Notification.isSupported()) plan = { ...plan, delivery: 'modal', intensity: 'quiet' }
    state = recordNudge(state, plan, now)
    persist()
    if (plan.delivery === 'toast') {
      showToast(plan, now)
      broadcast()
      return
    }
    const view = nudgeView(state, now)
    if (view) showNudge(plan.reason, view.intensity)
    else broadcast()
    return
  }

  const view = nudgeView(state, now)
  if (view?.intensity === 'shake' && now.getTime() - lastShake >= repeatGapMs(view.reason, view.snoozesToday, opts)) {
    showNudge(view.reason, 'shake')
    return
  }

  if (isMorningPending(state, now) && morningFor !== dayKey(now) && !view) {
    morningFor = dayKey(now)
    expanded = true
    layout()
    yank()
    console.log('morning:open')
    broadcast()
  }
}

function ensureShortcuts(): void {
  if (process.platform !== 'win32' || !app.isPackaged || state.shortcutsCreated) return
  const icon = resourceFile('icon.ico')
  const options = {
    target: process.execPath,
    description: 'Work Nag',
    appUserModelId: APP_ID,
    ...(icon ? { icon, iconIndex: 0 } : {}),
  }
  const places = [
    path.join(app.getPath('desktop'), 'Work Nag.lnk'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Work Nag.lnk'),
  ]
  for (const place of places) {
    try {
      if (!fs.existsSync(place)) shell.writeShortcutLink(place, 'create', options)
    } catch (error) {
      console.error('shortcut failed', place, error)
    }
  }
  state = { ...state, shortcutsCreated: true }
  persist()
}

function addDesktopIcon(): void {
  if (process.platform !== 'win32') return
  const icon = resourceFile('icon.ico')
  try {
    shell.writeShortcutLink(path.join(app.getPath('desktop'), 'Work Nag.lnk'), 'replace', {
      target: process.execPath,
      description: 'Work Nag',
      appUserModelId: APP_ID,
      ...(icon ? { icon, iconIndex: 0 } : {}),
    })
  } catch (error) {
    console.error('desktop icon failed', error)
  }
}

/** A lifted mute lets a held shake through right away. */
function afterMuteChange(): void {
  if (!state.meetingMute) {
    const view = nudgeView(state, new Date())
    if (view?.intensity === 'shake') {
      showNudge(view.reason, 'shake')
      return
    }
  }
  broadcast()
}

function queryDevice(device: 'microphone' | 'webcam'): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      'reg',
      ['query', `${CONSENT_STORE}\\${device}`, '/s'],
      { windowsHide: true, timeout: 4_000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => resolve(error ? [] : appsUsingDevice(stdout)),
    )
  })
}

/** `WORK_NAG_FAKE_DEVICES` points at a file like "mic Teams" so the rule can be tried off Windows. */
async function readDevices(): Promise<DeviceUse | null> {
  const fake = process.env.WORK_NAG_FAKE_DEVICES
  if (fake) {
    const words = (fs.existsSync(fake) ? fs.readFileSync(fake, 'utf8') : '').split(/\s+/).filter(Boolean)
    return {
      mic: words.includes('mic'),
      camera: words.includes('camera'),
      apps: words.filter((word) => word !== 'mic' && word !== 'camera'),
    }
  }
  if (process.platform !== 'win32') return null
  const [mic, camera] = await Promise.all([queryDevice('microphone'), queryDevice('webcam')])
  return { mic: mic.length > 0, camera: camera.length > 0, apps: [...new Set([...mic, ...camera])] }
}

async function pollDevices(): Promise<void> {
  if (devicePolling || !state.autoMute) return
  devicePolling = true
  try {
    const use = await readDevices()
    if (!use) return
    const now = Date.now()
    if (use.mic || use.camera) devicesQuietSince = now
    const before = state
    state = applyDeviceUse(state, use, now - devicesQuietSince)
    if (state === before) return
    persist()
    console.log(`auto-mute ${state.meetingMute ? 'on' : 'off'}${state.muteNote ? ` (${state.muteNote})` : ''}`)
    afterMuteChange()
  } catch (error) {
    console.error('device check failed', error)
  } finally {
    devicePolling = false
  }
}

function hideToTray(): void {
  if (!win || win.isDestroyed()) return
  if (trayOk) win.hide()
  else win.minimize()
}

function applyAutostart(on: boolean): void {
  if (!app.isPackaged && process.env.WORK_NAG_AUTOSTART !== '1') return
  try {
    app.setLoginItemSettings({ openAtLogin: on })
  } catch (error) {
    console.error('autostart failed', error)
  }
}

function rebuildTray(): void {
  if (!tray) return
  const menu = Menu.buildFromTemplate([
    {
      label: 'Show list',
      click: () => setExpanded(true),
    },
    {
      label: 'Show strip',
      click: () => {
        if (canCollapse(state, new Date())) expanded = false
        layout()
        yank()
        broadcast()
      },
    },
    {
      label: 'Meeting mute',
      type: 'checkbox',
      checked: state.meetingMute,
      click: () => {
        state = applyAction(state, { type: 'toggle-mute' }, new Date(), ruleOptionsFromDebug(debug))
        persist()
        afterMuteChange()
      },
    },
    {
      label: 'Check for an update',
      click: () => {
        void installUpdateIfReady(quitForUpdate).then((result) => reportUpdate(result, true))
      },
    },
    {
      label: 'Mute when the mic or camera is on',
      type: 'checkbox',
      checked: state.autoMute,
      click: () => {
        state = applyAction(state, { type: 'set-auto-mute', on: !state.autoMute }, new Date(), ruleOptionsFromDebug(debug))
        persist()
        afterMuteChange()
        void pollDevices()
      },
    },
    ...(process.platform === 'win32'
      ? [{ label: 'Put an icon on the desktop', click: () => addDesktopIcon() }]
      : []),
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        quitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
  tray.setToolTip('Work Nag')
}

function createTray(): void {
  try {
    const image = iconImage().resize({ width: 16, height: 16 })
    tray = new Tray(image.isEmpty() ? iconImage() : image)
    tray.on('click', () => setExpanded(true))
    trayOk = true
    rebuildTray()
  } catch (error) {
    trayOk = false
    console.error('tray unavailable', error)
  }
}

function placeWindow(): void {
  if (!win) return
  const displays = screen.getAllDisplays()
  const saved = state.window
  let display = saved ? displays.find((item) => item.id === saved.displayId) : undefined
  if (!display && saved) display = screen.getDisplayNearestPoint({ x: saved.x, y: saved.y })
  if (!display) display = screen.getPrimaryDisplay()
  const area = display.workArea
  let x = saved && display.id === (saved.displayId || display.id) ? saved.x : Math.round(area.x + (area.width - WIDTH) / 2)
  let y = saved && display.id === (saved.displayId || display.id) ? saved.y : area.y + 16
  if (!saved) {
    x = Math.round(area.x + (area.width - WIDTH) / 2)
    y = area.y + 16
  }
  x = Math.min(Math.max(x, area.x), area.x + area.width - WIDTH)
  y = Math.min(Math.max(y, area.y), area.y + area.height - STRIP_H)
  programmatic = true
  win.setBounds({ x, y, width: WIDTH, height: expanded ? PANEL_H : STRIP_H })
  programmatic = false
}

function createWindow(): void {
  const icon = iconImage()
  win = new BrowserWindow({
    width: WIDTH,
    height: STRIP_H,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: false,
    maximizable: false,
    minimizable: true,
    title: 'Work Nag',
    fullscreenable: false,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: designTokens.colors.ink,
    hasShadow: true,
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  try {
    win.setAlwaysOnTop(true, 'screen-saver')
  } catch {
    win.setAlwaysOnTop(true)
  }
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    hideToTray()
  })
  win.on('move', () => {
    if (programmatic) return
    saveSpot()
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function isAction(value: unknown): value is Action {
  return !!value && typeof value === 'object' && 'type' in value && typeof (value as { type: unknown }).type === 'string'
}

function handleAction(action: Action): HostSnapshot {
  if (action.type === 'quit') {
    quitting = true
    app.quit()
    return snapshot()
  }
  if (action.type === 'set-expanded') {
    setExpanded(action.expanded)
    return snapshot()
  }
  if (action.type === 'minimize') {
    win?.minimize()
    return snapshot()
  }
  if (action.type === 'hide') {
    hideToTray()
    return snapshot()
  }
  const opts = ruleOptionsFromDebug(debug)
  state = applyAction(state, action, new Date(), opts)
  state = reconcile(state)
  persist()
  if (action.type === 'ack-morning') {
    expanded = false
    layout()
  }
  if (action.type === 'set-autostart') applyAutostart(action.on)
  if (action.type === 'toggle-mute' || action.type === 'set-auto-mute') {
    afterMuteChange()
    if (action.type === 'set-auto-mute') void pollDevices()
    return snapshot()
  }
  broadcast()
  return snapshot()
}

async function waitMode(mode: string): Promise<void> {
  if (!win) throw new Error('no window')
  for (let attempt = 0; attempt < 60; attempt++) {
    const value = await win.webContents.executeJavaScript('document.body && document.body.dataset.mode || ""')
    if (value === mode) return
    await sleep(100)
  }
  const text = await win.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 500) : ""')
  throw new Error(`timed out waiting for ${mode}: ${text}`)
}

async function capture(file: string): Promise<void> {
  if (!win) throw new Error('no window')
  const image = await win.webContents.capturePage()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, image.toPNG())
  const size = image.getSize()
  console.log('WROTE', file, size.width, size.height)
}

async function runShots(dir: string): Promise<void> {
  state = { ...state, pendingNudge: undefined }
  persist()
  expanded = false
  layout()
  broadcast()
  await waitMode('strip')
  await sleep(400)
  await capture(path.join(dir, 'strip.png'))

  expanded = true
  layout()
  broadcast()
  await waitMode('panel')
  await sleep(400)
  await capture(path.join(dir, 'panel.png'))

  const found = evaluate(state, new Date(), ruleOptionsFromDebug(true)).modal
  if (!found) throw new Error('debug rules did not produce a nudge')
  const plan: ModalPlan = { ...found, delivery: 'modal' }
  state = recordNudge(state, plan, new Date())
  persist()
  showNudge(plan.reason, plan.intensity === 'shake' ? 'shake' : 'quiet')
  await waitMode('nudge')
  await sleep(280)
  await capture(path.join(dir, 'nudge.png'))
  console.log('SHOTS_DONE', plan.reason)
}

app.on('second-instance', () => setExpanded(true))
app.on('before-quit', () => {
  quitting = true
})
app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})
app.on('window-all-closed', () => {
  if (quitting) app.quit()
})

function quitForUpdate(): void {
  quitting = true
  app.releaseSingleInstanceLock?.()
  app.quit()
}

function reportUpdate(result: { action: string; detail?: string }, manual: boolean): void {
  const body =
    result.action === 'updated'
      ? `Installing ${result.detail}. Work Nag will reopen.`
      : result.action === 'current'
        ? `Already running ${result.detail}.`
        : result.action === 'waiting'
          ? (result.detail ?? 'The update is still syncing.')
          : (result.detail ?? 'No update folder found.')
  if (!manual && result.action !== 'updated') return
  if (Notification.isSupported()) new Notification({ title: 'Work Nag', body }).show()
}

if (gotLock) app.whenReady().then(async () => {
  const first = await installUpdateIfReady(quitForUpdate)
  if (first.action === 'updated') return
  Menu.setApplicationMenu(null)
  dataFile = process.env.WORK_NAG_DATA || path.join(app.getPath('userData'), 'work-nag.json')
  const existed = fs.existsSync(dataFile)
  const loaded = readState(dataFile)
  state = loaded.state
  loadError = loaded.error
  if (debug && !existed) {
    state = sampleState(new Date())
    loadError = undefined
    persist()
  }
  state = materializeRecurring(state, new Date())
  persist()
  console.log('data', dataFile)
  applyAutostart(state.autostart)
  ensureShortcuts()
  createWindow()
  createTray()
  const registered = globalShortcut.register(HOTKEY, () => {
    if (expanded) setExpanded(false)
    else setExpanded(true)
  })
  if (!registered) console.error('hotkey unavailable', HOTKEY)

  ipcMain.handle(IPC.get, () => snapshot())
  ipcMain.handle(IPC.act, (_event, action: unknown) => {
    if (!isAction(action)) return snapshot()
    return handleAction(action)
  })

  win?.once('ready-to-show', () => {
    placeWindow()
    win?.show()
    void (async () => {
      if (shotDir) {
        try {
          await runShots(shotDir)
        } catch (error) {
          console.error('SHOTS_FAILED', error)
        }
      }
      morningFor = isMorningPending(state, new Date()) ? '' : dayKey(new Date())
      if (state.pendingNudge) lastShake = new Date(state.pendingNudge.firedAt).getTime()
      tick()
      setInterval(tick, debug ? 3_000 : 20_000)
      void pollDevices()
      setInterval(() => void pollDevices(), 4_000)
      const later = () => void installUpdateIfReady(quitForUpdate).then((result) => reportUpdate(result, false))
      setTimeout(later, 20_000)
      setInterval(later, 10 * 60_000)
    })()
  })
})
