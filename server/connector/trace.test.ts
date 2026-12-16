import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { connectorTrace } from './trace.ts'

it('keeps bounded, private diagnostics without persisting unexpected fields', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'connector-trace-'))
  try {
    const file = path.join(dir, 'trace.jsonl')
    const trace = connectorTrace(file, 512)
    const event = { method: 'server/discover', era: 'modern', status: 400, code: -32020, bytes: 42, elapsedMs: 1, prompt: 'private message', token: 'secret token' }
    for (let i = 0; i < 12; i++) trace(event)
    const current = fs.readFileSync(file, 'utf8')
    const previous = fs.readFileSync(file + '.previous', 'utf8')
    expect(current + previous).not.toContain('private message')
    expect(current + previous).not.toContain('secret token')
    expect(JSON.parse(current.trim().split('\n')[0])).toMatchObject({ method: 'server/discover', status: 400, code: -32020 })
    expect(fs.statSync(file).size).toBeLessThanOrEqual(512)
    expect(fs.statSync(file + '.previous').size).toBeLessThanOrEqual(512)
    expect(fs.statSync(file).mode & 0o777).toBe(0o600)
    trace({ ...event, status: 429 })
    expect(fs.readFileSync(file, 'utf8')).toBe(current)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
