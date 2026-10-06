import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const token = process.env.FIGMA_ACCESS_TOKEN
const input = process.env.FIGMA_FILE_KEY
if (!token || !input) {
  console.error('Set FIGMA_ACCESS_TOKEN and FIGMA_FILE_KEY first.')
  process.exit(1)
}
const match = input.match(/(?:file|design)\/([A-Za-z0-9_-]+)/)
const key = match?.[1] ?? input.trim()
const response = await fetch(`https://api.figma.com/v1/files/${encodeURIComponent(key)}?depth=8`, {
  headers: { 'X-Figma-Token': token },
})
if (!response.ok) throw new Error(`Figma returned ${response.status}: ${await response.text()}`)
const file = await response.json()

const nodes = new Map()
const screens = []
function visit(node) {
  if (node?.name?.startsWith('token/') || node?.name?.startsWith('spec/')) nodes.set(node.name, node)
  if (/^(Strip|Panel|Task|Nudge) \//.test(node?.name ?? '')) screens.push({ id: node.id, name: node.name })
  for (const child of node?.children ?? []) visit(child)
}
visit(file.document)

function required(name) {
  const node = nodes.get(name)
  if (!node) throw new Error(`Figma is missing ${name}. Run the Work Nag Bridge plugin in that file.`)
  return node
}
function toHex(color, opacity = 1) {
  const part = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, '0')
  return `#${part(color.r)}${part(color.g)}${part(color.b)}${opacity < 1 ? part(opacity) : ''}`
}
function color(name) {
  const fill = (required(`token/color/${name}`).fills ?? []).find((entry) => entry.type === 'SOLID' && entry.visible !== false)
  if (!fill?.color) throw new Error(`token/color/${name} needs a solid fill`)
  return toHex(fill.color, fill.opacity ?? 1)
}
function radius(name) {
  const value = required(`token/radius/${name}`).cornerRadius
  if (!Number.isFinite(value) || value < 0 || value > 32) throw new Error(`token/radius/${name} must be 0–32`)
  return value
}
function text(name) {
  const value = required(name).characters?.trim()
  if (!value) throw new Error(`${name} needs text`)
  return value
}
function numberText(name, min, max) {
  const value = Number(text(name))
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be ${min}–${max}`)
  return value
}

const tokens = {
  colors: {
    ink: color('ink'),
    paper: color('paper'),
    signal: color('signal'),
    surface: color('surface'),
  },
  radii: {
    sm: radius('sm'),
    md: radius('md'),
    lg: radius('lg'),
  },
  fonts: {
    sans: text('token/font/sans'),
    mono: text('token/font/mono'),
  },
  motion: {
    shakeMs: numberText('token/motion/shakeMs', 100, 2000),
    shakeRepeats: numberText('token/motion/shakeRepeats', 1, 10),
    doneBannerMs: numberText('token/motion/doneBannerMs', 100, 2000),
    doneExitMs: numberText('token/motion/doneExitMs', 100, 3000),
  },
}
if (tokens.motion.doneExitMs < tokens.motion.doneBannerMs) throw new Error('doneExitMs must be at least doneBannerMs')

const notes = {}
for (const [name, node] of nodes) {
  if (name.startsWith('spec/') && node.characters?.trim()) notes[name.slice(5)] = node.characters.trim()
}
const snapshotsDir = path.join(root, 'design', 'figma-snapshots')
fs.rmSync(snapshotsDir, { recursive: true, force: true })
fs.mkdirSync(snapshotsDir, { recursive: true })
const snapshots = []
if (screens.length > 0) {
  const ids = screens.map((screen) => screen.id).join(',')
  const imagesResponse = await fetch(
    `https://api.figma.com/v1/images/${encodeURIComponent(key)}?ids=${encodeURIComponent(ids)}&format=png&scale=2`,
    { headers: { 'X-Figma-Token': token } },
  )
  if (!imagesResponse.ok) throw new Error(`Figma image export returned ${imagesResponse.status}`)
  const images = (await imagesResponse.json()).images ?? {}
  for (const screen of screens) {
    const url = images[screen.id]
    if (!url) continue
    const safe = screen.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const fileName = `${safe}.png`
    const image = await fetch(url)
    if (!image.ok) throw new Error(`Could not download ${screen.name}`)
    fs.writeFileSync(path.join(snapshotsDir, fileName), Buffer.from(await image.arrayBuffer()))
    snapshots.push({ name: screen.name, file: `design/figma-snapshots/${fileName}` })
  }
}

const tokensFile = path.join(root, 'design', 'tokens.json')
fs.writeFileSync(tokensFile, `${JSON.stringify(tokens, null, 2)}\n`)
fs.writeFileSync(
  path.join(root, 'design', 'figma-handoff.json'),
  `${JSON.stringify({ fileKey: key, fileName: file.name, pulledAt: new Date().toISOString(), notes, snapshots }, null, 2)}\n`,
)
execFileSync(process.execPath, [path.join(root, 'scripts', 'generate-design-tokens.mjs')], { stdio: 'inherit' })
console.log(`pulled ${file.name}: ${snapshots.length} screens, ${Object.keys(notes).length} behavior notes`)
