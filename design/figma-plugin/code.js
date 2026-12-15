// Import this manifest as a development plugin, then run "Work Nag Bridge" in an empty Figma file.
// Named token nodes are the API contract consumed by `npm run figma:pull`.

const C = { ink: '#161411', paper: '#f3ecdf', signal: '#ff3b1f', surface: '#25221d' }
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }
}
const solid = (hex, opacity = 1) => [{ type: 'SOLID', color: rgb(hex), opacity }]

async function main() {
  await figma.loadFontAsync({ family: 'Inter', style: 'Regular' })
  await figma.loadFontAsync({ family: 'Inter', style: 'Medium' })
  await figma.loadFontAsync({ family: 'Roboto Mono', style: 'Regular' })

  let page = figma.root.children.find((node) => node.type === 'PAGE' && node.name === 'Work Nag')
  if (!page) {
    page = figma.createPage()
    page.name = 'Work Nag'
  }
  await figma.setCurrentPageAsync(page)
  for (const node of [...page.children]) node.remove()

  const tokens = frame('Work Nag Tokens', 720, 620, C.ink, 16)
  tokens.x = 0
  tokens.y = 0
  title(tokens, 'Work Nag tokens', 24)
  body(tokens, 'Edit these named nodes. Do not rename them: the pull command finds token/* and spec/*.', 13, 0.62)
  tokenColor(tokens, 'ink', C.ink)
  tokenColor(tokens, 'paper', C.paper)
  tokenColor(tokens, 'signal', C.signal)
  tokenColor(tokens, 'surface', C.surface)
  tokenRadius(tokens, 'sm', 6)
  tokenRadius(tokens, 'md', 8)
  tokenRadius(tokens, 'lg', 10)
  tokenText(tokens, 'token/font/sans', 'IBM Plex Sans')
  tokenText(tokens, 'token/font/mono', 'IBM Plex Mono')
  tokenText(tokens, 'token/motion/shakeMs', '550')
  tokenText(tokens, 'token/motion/shakeRepeats', '5')
  tokenText(tokens, 'token/motion/doneBannerMs', '460')
  tokenText(tokens, 'token/motion/doneExitMs', '820')
  tokenText(tokens, 'spec/doneBanner', 'Signal banner enters right-to-left, then the row disappears. Keep the phrase short.')
  tokenText(tokens, 'spec/strip', 'One primary line. A follow-up may add one quiet second line. Due follow-ups own the strip and get a signal frame.')
  tokenText(tokens, 'spec/nudge', 'First two deliveries are Windows notifications. Third delivery opens this panel, shakes, and only offers Done or timed snooze.')
  tokenText(tokens, 'spec/assigned', 'Assigned tasks are dormant. At 75% show a quiet strip line; at due replace the strip task. Never shake.')

  const screens = figma.createFrame()
  screens.name = 'Work Nag screens'
  screens.layoutMode = 'VERTICAL'
  screens.itemSpacing = 28
  screens.paddingTop = screens.paddingRight = screens.paddingBottom = screens.paddingLeft = 20
  screens.resize(780, 1500)
  screens.fills = solid('#ece9e4')
  screens.cornerRadius = 16
  screens.x = 760
  screens.y = 0
  title(screens, 'Editable screen kit', 24, C.ink)
  body(screens, 'Prototype animations here. Put implementation notes in spec/* on the Tokens frame so the pull command can read them.', 13, 0.72, C.ink)
  screens.appendChild(strip('Strip / default', '3 TODAY', 'Finish the budget notes', false))
  screens.appendChild(strip('Strip / follow-up soon', '3 TODAY', 'Finish the budget notes', false, 'Follow up soon: Legal approval'))
  screens.appendChild(strip('Strip / follow-up due', '3 TODAY', 'Follow up: Legal approval', true))
  screens.appendChild(panel())
  screens.appendChild(doneBanner())
  screens.appendChild(nudge())

  figma.currentPage.selection = [tokens, screens]
  figma.viewport.scrollAndZoomIntoView([tokens, screens])
  figma.notify('Work Nag kit created. Keep token/* node names unchanged.')
  figma.closePlugin()
}

function frame(name, width, height, color, radius = 10) {
  const node = figma.createFrame()
  node.name = name
  node.layoutMode = 'VERTICAL'
  node.primaryAxisSizingMode = 'AUTO'
  node.counterAxisSizingMode = 'FIXED'
  node.itemSpacing = 10
  node.paddingTop = node.paddingRight = node.paddingBottom = node.paddingLeft = 18
  node.resize(width, height)
  node.fills = solid(color)
  node.cornerRadius = radius
  return node
}
function text(value, size = 14, color = C.paper, font = 'Inter', style = 'Regular') {
  const node = figma.createText()
  node.fontName = { family: font, style }
  node.characters = value
  node.fontSize = size
  node.fills = solid(color)
  return node
}
function title(parent, value, size = 18, color = C.paper) {
  const node = text(value, size, color, 'Inter', 'Medium')
  parent.appendChild(node)
  return node
}
function body(parent, value, size = 13, opacity = 0.65, color = C.paper) {
  const node = text(value, size, color)
  node.opacity = opacity
  parent.appendChild(node)
  return node
}
function row(parent, gap = 10) {
  const node = figma.createFrame()
  node.name = 'row'
  node.layoutMode = 'HORIZONTAL'
  node.primaryAxisSizingMode = 'AUTO'
  node.counterAxisSizingMode = 'AUTO'
  node.itemSpacing = gap
  node.fills = []
  parent.appendChild(node)
  return node
}
function tokenColor(parent, name, value) {
  const holder = row(parent)
  const swatch = figma.createRectangle()
  swatch.name = `token/color/${name}`
  swatch.resize(42, 42)
  swatch.cornerRadius = 8
  swatch.fills = solid(value)
  holder.appendChild(swatch)
  holder.appendChild(text(`color/${name}  ${value}`, 13))
}
function tokenRadius(parent, name, value) {
  const holder = row(parent)
  const shape = figma.createRectangle()
  shape.name = `token/radius/${name}`
  shape.resize(42, 42)
  shape.cornerRadius = value
  shape.fills = solid(C.paper, 0.12)
  shape.strokes = solid(C.paper, 0.35)
  holder.appendChild(shape)
  holder.appendChild(text(`radius/${name}  ${value}`, 13))
}
function tokenText(parent, name, value) {
  const node = text(value, 13, C.paper, name.includes('/mono') || name.includes('/motion/') ? 'Roboto Mono' : 'Inter')
  node.name = name
  parent.appendChild(node)
}
function mark(parent) {
  const tile = figma.createFrame()
  tile.name = 'Mark'
  tile.resize(24, 24)
  tile.cornerRadius = 6
  tile.fills = solid(C.signal)
  tile.layoutMode = 'HORIZONTAL'
  tile.primaryAxisAlignItems = 'CENTER'
  tile.counterAxisAlignItems = 'CENTER'
  tile.appendChild(text('!', 16, C.ink, 'Inter', 'Medium'))
  parent.appendChild(tile)
}
function pill(parent, value, signal = false) {
  const node = figma.createFrame()
  node.layoutMode = 'HORIZONTAL'
  node.primaryAxisSizingMode = 'AUTO'
  node.counterAxisSizingMode = 'AUTO'
  node.paddingLeft = node.paddingRight = 10
  node.paddingTop = node.paddingBottom = 6
  node.cornerRadius = 999
  node.fills = solid(signal ? C.signal : C.paper, signal ? 1 : 0.1)
  node.appendChild(text(value, 12, signal ? C.ink : C.paper, 'Roboto Mono'))
  parent.appendChild(node)
}
function strip(name, count, line, due, second) {
  const root = figma.createFrame()
  root.name = name
  root.resize(520, 68)
  root.layoutMode = 'HORIZONTAL'
  root.counterAxisAlignItems = 'CENTER'
  root.itemSpacing = 10
  root.paddingLeft = root.paddingRight = 12
  root.cornerRadius = 10
  root.fills = solid(C.ink)
  if (due) {
    root.strokes = solid(C.signal)
    root.strokeWeight = 2
  }
  mark(root)
  pill(root, count)
  const lines = figma.createFrame()
  lines.layoutMode = 'VERTICAL'
  lines.itemSpacing = 3
  lines.fills = []
  lines.primaryAxisSizingMode = 'AUTO'
  lines.counterAxisSizingMode = 'AUTO'
  lines.appendChild(text(line, 14))
  if (second) lines.appendChild(text(second, 10, C.signal, 'Roboto Mono'))
  root.appendChild(lines)
  pill(root, due ? 'Follow up' : '✓ Done', due)
  return root
}
function panel() {
  const root = frame('Panel / All', 520, 520, C.ink, 10)
  const header = row(root)
  mark(header)
  header.appendChild(text('Work Nag', 13, C.paper, 'Inter', 'Medium'))
  const tabs = row(root, 5)
  ;['All', 'Today', 'Short fuse', 'Loose', 'Objective', 'Assigned', 'Done'].forEach((label, i) => pill(tabs, `${i === 0 ? 4 : i === 5 ? 1 : 0} ${label}`, i === 0))
  ;['Finish the budget notes', 'File payroll correction', 'Reply to landlord', 'Close Q3 write-up'].forEach((label, i) => {
    const task = frame(`Task row / ${i === 0 ? 'on strip' : 'default'}`, 480, 54, i === 0 ? C.surface : C.ink, 10)
    task.layoutMode = 'HORIZONTAL'
    task.counterAxisAlignItems = 'CENTER'
    task.itemSpacing = 10
    task.appendChild(text('⋮⋮', 14, C.paper))
    task.appendChild(text('○', 22, C.paper))
    task.appendChild(text(label, 14))
    root.appendChild(task)
  })
  return root
}
function doneBanner() {
  const root = frame('Task / done banner', 520, 84, C.ink, 10)
  body(root, 'Prototype: Smart Animate from the default row to this state. 460ms ease out; remove the row at 820ms.', 12)
  const banner = frame('Done banner', 480, 48, C.signal, 10)
  banner.layoutMode = 'HORIZONTAL'
  banner.primaryAxisAlignItems = 'MAX'
  banner.counterAxisAlignItems = 'CENTER'
  banner.appendChild(text('well fucking done', 15, C.ink, 'Inter', 'Medium'))
  root.appendChild(banner)
  return root
}
function nudge() {
  const root = frame('Nudge / shake', 520, 300, C.ink, 10)
  pill(root, '🔔 NUDGE', true)
  title(root, 'Send the revised estimate', 22)
  body(root, 'Still on today.', 16, 1)
  pill(root, '✓ Done', true)
  ;['10 minutes', '1 hour', 'After lunch', 'Tomorrow morning'].forEach((value) => pill(root, `◷ ${value}`))
  return root
}

main().catch((error) => {
  figma.notify(`Work Nag Bridge failed: ${error.message}`, { error: true })
  figma.closePlugin()
})
