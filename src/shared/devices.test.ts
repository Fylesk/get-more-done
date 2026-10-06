import { describe, expect, it } from 'vitest'
import { applyDeviceUse, appsUsingDevice, RELEASE_AFTER_MS } from './devices'
import { applyAction, emptyState } from './urgency'

const REG = `
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone
    Value    REG_SZ    Allow

HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\MSTeams_8wekyb3d8bbwe
    Value    REG_SZ    Allow
    LastUsedTimeStart    REG_QWORD    0x1db17a0c2e4f1a0
    LastUsedTimeStop    REG_QWORD    0x0

HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\NonPackaged
    Value    REG_SZ    Allow

HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\NonPackaged\\C:#Users#me#AppData#Roaming#Zoom#bin#Zoom.exe
    LastUsedTimeStart    REG_QWORD    0x1db17a0c2e4f1a0
    LastUsedTimeStop    REG_QWORD    0x0

HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\NonPackaged\\C:#Program Files#Google#Chrome#Application#chrome.exe
    LastUsedTimeStart    REG_QWORD    0x1db17a0c2e4f1a0
    LastUsedTimeStop    REG_QWORD    0x1db17a0d0000000
`

const quiet = { mic: false, camera: false, apps: [] }
const onCall = { mic: true, camera: false, apps: ['Teams'] }

describe('reading the Windows privacy store', () => {
  it('lists apps that started the device and have not stopped', () => {
    expect(appsUsingDevice(REG)).toEqual(['MSTeams', 'Zoom'])
  })

  it('treats a store with every app stopped as quiet', () => {
    const stopped = REG.replace(/LastUsedTimeStop {4}REG_QWORD {4}0x0\b/g, 'LastUsedTimeStop    REG_QWORD    0x1')
    expect(appsUsingDevice(stopped)).toEqual([])
  })

  it('handles Windows line endings and an empty answer', () => {
    expect(appsUsingDevice(REG.replace(/\n/g, '\r\n'))).toEqual(['MSTeams', 'Zoom'])
    expect(appsUsingDevice('')).toEqual([])
  })
})

describe('automatic meeting mute', () => {
  it('mutes when the mic comes on, and says why', () => {
    const next = applyDeviceUse(emptyState(), onCall, 0)
    expect(next.meetingMute).toBe(true)
    expect(next.muteSource).toBe('auto')
    expect(next.muteNote).toBe('Mic · Teams')
  })

  it('waits for the devices to stay quiet before lifting', () => {
    const muted = applyDeviceUse(emptyState(), onCall, 0)
    expect(applyDeviceUse(muted, quiet, RELEASE_AFTER_MS - 1).meetingMute).toBe(true)
    const lifted = applyDeviceUse(muted, quiet, RELEASE_AFTER_MS)
    expect(lifted.meetingMute).toBe(false)
    expect(lifted.muteSource).toBeUndefined()
  })

  it('never lifts a mute you set by hand', () => {
    const manual = applyAction(emptyState(), { type: 'toggle-mute' }, new Date())
    expect(manual.muteSource).toBe('manual')
    expect(applyDeviceUse(manual, quiet, RELEASE_AFTER_MS * 10).meetingMute).toBe(true)
  })

  it('respects an unmute during the call until the call ends', () => {
    const muted = applyDeviceUse(emptyState(), onCall, 0)
    const unmuted = applyAction(muted, { type: 'toggle-mute' }, new Date())
    expect(unmuted.meetingMute).toBe(false)
    expect(unmuted.autoMuteHeld).toBe(true)
    expect(applyDeviceUse(unmuted, onCall, 0).meetingMute).toBe(false)
    const ended = applyDeviceUse(unmuted, quiet, RELEASE_AFTER_MS)
    expect(ended.autoMuteHeld).toBeUndefined()
    expect(applyDeviceUse(ended, onCall, 0).meetingMute).toBe(true)
  })

  it('does nothing when auto mute is off, and turning it off lifts an automatic mute', () => {
    const off = applyAction(emptyState(), { type: 'set-auto-mute', on: false }, new Date())
    expect(applyDeviceUse(off, onCall, 0).meetingMute).toBe(false)
    const muted = applyDeviceUse(emptyState(), onCall, 0)
    const switchedOff = applyAction(muted, { type: 'set-auto-mute', on: false }, new Date())
    expect(switchedOff.meetingMute).toBe(false)
  })

  it('names the camera too', () => {
    const next = applyDeviceUse(emptyState(), { mic: true, camera: true, apps: ['Zoom'] }, 0)
    expect(next.muteNote).toBe('Mic and camera · Zoom')
  })
})
