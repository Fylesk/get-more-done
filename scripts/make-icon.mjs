import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const tokens = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'design', 'tokens.json'), 'utf8'))

function crc32(buf) {
  return zlib.crc32(buf) >>> 0
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type)
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size)
      const i = row + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const rgb = (value) => {
  const n = Number.parseInt(value.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const paper = rgb(tokens.colors.paper)
const ink = rgb(tokens.colors.ink)
const orange = rgb(tokens.colors.signal)

function roundRect(px, py, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(px, x0 + r), x1 - r)
  const cy = Math.min(Math.max(py, y0 + r), y1 - r)
  return Math.hypot(px - cx, py - cy) - r
}

function coverage(distance, pixel) {
  return Math.min(1, Math.max(0, 0.5 - distance / pixel))
}

const solid = [
  [136, 256, paper],
  [176, 296, paper],
  [216, 336, paper],
  [256, 296, paper],
  [296, 256, paper],
  [336, 216, paper],
  [376, 176, orange],
]

const icon = png(256, (x, y, size) => {
  const scale = 512 / size
  const px = (x + 0.5) * scale
  const py = (y + 0.5) * scale
  const tile = coverage(roundRect(px, py, 0, 0, 512, 512, 115), scale)
  if (tile <= 0) return [0, 0, 0, 0]
  let glyph = 0
  let color = paper
  for (let col = 0; col < 7; col += 1) {
    for (let row = 0; row < 5; row += 1) {
      const cover = coverage(Math.hypot(px - (116 + col * 40 + 20), py - (156 + row * 40 + 20)) - 14.4, scale) * 0.16
      if (cover > glyph) {
        glyph = cover
        color = paper
      }
    }
  }
  for (const [cx, cy, dot] of solid) {
    const cover = coverage(Math.hypot(px - cx, py - cy) - 14.4, scale)
    if (cover > glyph) {
      glyph = cover
      color = dot
    }
  }
  const mix = (channel) => Math.round(ink[channel] * (1 - glyph) + color[channel] * glyph)
  return [mix(0), mix(1), mix(2), Math.round(tile * 255)]
})

const out = path.join(process.cwd(), 'build', 'icon.png')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, icon)
console.log('wrote', out, icon.length)

// Windows shortcuts want an .ico; a single 256px PNG entry is valid on Vista and later.
const header = Buffer.alloc(22)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header[6] = 0
header[7] = 0
header[8] = 0
header[9] = 0
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(icon.length, 14)
header.writeUInt32LE(22, 18)
const ico = path.join(process.cwd(), 'build', 'icon.ico')
fs.writeFileSync(ico, Buffer.concat([header, icon]))
console.log('wrote', ico)
