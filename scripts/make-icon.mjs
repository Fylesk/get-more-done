import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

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

const ink = [22, 20, 17, 255]
const signal = [255, 59, 31, 255]

const icon = png(256, (x, y, size) => {
  const nx = (x + 0.5) / size
  const ny = (y + 0.5) / size
  const inBox = nx > 0.08 && nx < 0.92 && ny > 0.08 && ny < 0.92
  if (!inBox) return [0, 0, 0, 0]
  const bar = nx > 0.42 && nx < 0.58 && ny > 0.22 && ny < 0.62
  const dot = Math.hypot(nx - 0.5, ny - 0.76) < 0.07
  if (bar || dot) return signal
  return ink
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
