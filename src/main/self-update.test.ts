import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BUILD_FILE } from '../shared/self-update'
import { installUpdateIfReady } from './self-update'

const saved = {
  self: process.env.WORK_NAG_SELF_UPDATE,
  dir: process.env.WORK_NAG_UPDATE_DIR,
  dry: process.env.WORK_NAG_UPDATE_DRY,
  no: process.env.WORK_NAG_NO_UPDATE,
}

afterEach(() => {
  process.env.WORK_NAG_SELF_UPDATE = saved.self
  process.env.WORK_NAG_UPDATE_DIR = saved.dir
  process.env.WORK_NAG_UPDATE_DRY = saved.dry
  process.env.WORK_NAG_NO_UPDATE = saved.no
})

describe('installing a published build', () => {
  it('waits while the parts do not match the published hash', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nag-update-'))
    fs.writeFileSync(path.join(dir, 'WorkNag.zip.0'), 'partial')
    fs.writeFileSync(path.join(dir, BUILD_FILE), `newer\n${'ab'.repeat(32)}\n`)
    process.env.WORK_NAG_SELF_UPDATE = '1'
    process.env.WORK_NAG_UPDATE_DIR = dir
    process.env.WORK_NAG_UPDATE_DRY = '1'
    const result = await installUpdateIfReady(() => {
      throw new Error('should not quit')
    })
    expect(result.action).toBe('waiting')
  })

  it('recognizes a finished build without restarting in a dry run', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nag-update-'))
    const body = Buffer.from('work-nag-bytes')
    const sha = createHash('sha256').update(body).digest('hex')
    fs.writeFileSync(path.join(dir, 'WorkNag.zip.0'), body)
    fs.writeFileSync(path.join(dir, BUILD_FILE), `brand-new\n${sha}\n`)
    process.env.WORK_NAG_SELF_UPDATE = '1'
    process.env.WORK_NAG_UPDATE_DIR = dir
    process.env.WORK_NAG_UPDATE_DRY = '1'
    const result = await installUpdateIfReady(() => {
      throw new Error('should not quit')
    })
    expect(result).toEqual({ action: 'current', detail: 'dry run, would install brand-new' })
  })

  it('treats split parts as one zip', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nag-update-'))
    const pieces = [Buffer.from('one'), Buffer.from('two'), Buffer.from('three')]
    const sha = createHash('sha256')
    pieces.forEach((piece, index) => {
      sha.update(piece)
      fs.writeFileSync(path.join(dir, `WorkNag.zip.${index}`), piece)
    })
    fs.writeFileSync(path.join(dir, BUILD_FILE), `split-build\n${sha.digest('hex')}\n`)
    process.env.WORK_NAG_SELF_UPDATE = '1'
    process.env.WORK_NAG_UPDATE_DIR = dir
    process.env.WORK_NAG_UPDATE_DRY = '1'
    const result = await installUpdateIfReady(() => {
      throw new Error('should not quit')
    })
    expect(result.detail).toBe('dry run, would install split-build')
  })
})
