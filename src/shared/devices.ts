import type { DeviceUse, PersistedState } from './types'

/** Windows' privacy store for mic and camera access. The same data drives the taskbar mic and camera indicators. */
export const CONSENT_STORE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore'

/** Quiet devices for this long before an automatic mute lifts, so a brief mic drop mid-call does not unmute. */
export const RELEASE_AFTER_MS = 20_000

/**
 * Reads `reg query <ConsentStore>\<device> /s` output. An app is using the device while its
 * LastUsedTimeStart is set and LastUsedTimeStop is still zero.
 */
export function appsUsingDevice(output: string): string[] {
  const apps: string[] = []
  let key = ''
  let start = 0n
  let stop: bigint | null = null
  const flush = () => {
    if (key && start > 0n && stop === 0n) apps.push(appName(key))
  }
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trimEnd()
    if (/^HKEY_/i.test(line)) {
      flush()
      key = line
      start = 0n
      stop = null
      continue
    }
    const match = /^\s+(LastUsedTimeStart|LastUsedTimeStop)\s+REG_QWORD\s+(0x[0-9a-f]+)/i.exec(line)
    if (!match) continue
    const value = BigInt(match[2])
    if (match[1].toLowerCase() === 'lastusedtimestart') start = value
    else stop = value
  }
  flush()
  return [...new Set(apps)]
}

function appName(key: string): string {
  const last = key.split('\\').pop() ?? key
  if (/\\NonPackaged\\/i.test(key)) {
    const file = last.split('#').pop() ?? last
    return file.replace(/\.exe$/i, '')
  }
  return last.split('_')[0].split('.').pop() ?? last
}

export function describeUse(use: DeviceUse): string {
  const what = use.mic && use.camera ? 'Mic and camera' : use.camera ? 'Camera' : 'Mic'
  return use.apps.length > 0 ? `${what} · ${use.apps.slice(0, 2).join(', ')}` : what
}

/**
 * Applies what the mic and camera are doing to meeting mute.
 * - In use: mute, unless the user already lifted this call's mute.
 * - Quiet for RELEASE_AFTER_MS: lift a mute that was automatic, and forget the hold.
 * A mute the user set by hand is never lifted here.
 */
export function applyDeviceUse(state: PersistedState, use: DeviceUse, quietForMs: number): PersistedState {
  if (!state.autoMute) return state
  const inUse = use.mic || use.camera
  if (inUse) {
    if (state.autoMuteHeld) return state
    const note = describeUse(use)
    if (!state.meetingMute) return { ...state, meetingMute: true, muteSource: 'auto', muteNote: note }
    if (state.muteSource === 'auto' && state.muteNote !== note) return { ...state, muteNote: note }
    return state
  }
  if (quietForMs < RELEASE_AFTER_MS) return state
  let next = state
  if (next.autoMuteHeld) next = { ...next, autoMuteHeld: undefined }
  if (next.meetingMute && next.muteSource === 'auto') {
    next = { ...next, meetingMute: false, muteSource: undefined, muteNote: undefined }
  }
  return next
}
