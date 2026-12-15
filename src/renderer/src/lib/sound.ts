let cached: string | null = null

function wavDataUri(samples: Int16Array, sampleRate: number): string {
  const header = 44
  const buffer = new ArrayBuffer(header + samples.length * 2)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(offset, samples[i], true)
    offset += 2
  }
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return `data:audio/wav;base64,${btoa(binary)}`
}

/** Two short tones. Close to the old nudge: recognizable, over in under half a second. */
export function nudgeWavDataUri(): string {
  if (cached) return cached
  const sampleRate = 22050
  const count = Math.floor(sampleRate * 0.42)
  const samples = new Int16Array(count)
  const blip = (time: number, start: number, length: number, freq: number) => {
    if (time < start || time > start + length) return 0
    const u = (time - start) / length
    const env = Math.sin(Math.PI * u)
    return Math.sin(2 * Math.PI * freq * time) * env
  }
  for (let i = 0; i < count; i++) {
    const time = i / sampleRate
    const value = blip(time, 0.02, 0.12, 740) + blip(time, 0.18, 0.16, 494)
    samples[i] = Math.max(-1, Math.min(1, value * 0.55)) * 32767
  }
  cached = wavDataUri(samples, sampleRate)
  return cached
}

export function playNudge(): void {
  const audio = new Audio(nudgeWavDataUri())
  audio.volume = 0.5
  void audio.play().catch(() => {
    /* A missing audio device should not block the nudge. */
  })
}
