import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

let id = process.env.WORK_NAG_BUILD_ID?.trim()
if (!id) {
  try {
    id = execSync('git rev-parse --short=12 HEAD', { encoding: 'utf8' }).trim()
  } catch {
    id = String(Date.now())
  }
}
const file = path.join(process.cwd(), 'build', 'build-id.txt')
fs.mkdirSync(path.dirname(file), { recursive: true })
fs.writeFileSync(file, `${id}\n`)
console.log('build id', id)
