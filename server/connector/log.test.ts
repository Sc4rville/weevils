import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fileLog, shapeOf } from './log.ts'

let dir = ''
afterEach(() => dir && fs.rmSync(dir, { recursive: true, force: true }))

describe('the connector\'s log file', () => {
  it('keeps every line with its time, private, in two files at most', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'connector-log-'))
    const file = path.join(dir, 'connector.log')
    const echoed: string[] = []
    const log = fileLog(file, { max: 200, echo: (l) => echoed.push(l), now: () => Date.parse('2026-12-15T22:20:56Z') })
    log('[connector] one')
    expect(fs.readFileSync(file, 'utf8')).toBe('2026-12-15T22:20:56.000Z [connector] one\n')
    expect(fs.statSync(file).mode & 0o777).toBe(0o600)
    for (let i = 0; i < 20; i++) log(`[connector] line ${i}`)
    expect(fs.existsSync(`${file}.1`)).toBe(true)
    expect(fs.readdirSync(dir).sort()).toEqual(['connector.log', 'connector.log.1'])
    expect(echoed).toHaveLength(21)
  })

  it('describes arguments by their shape, never their words', () => {
    expect(shapeOf({ conversation: 'my-chat-about-x', app: 'chatgpt', offset: 0, messages: [{ role: 'user', text: 'secret' }], final: true, note: null }))
      .toBe('conversation(15c) app=chatgpt offset=0 messages[1]{role,text} final=true note=null')
    expect(shapeOf(undefined)).toBe('(undefined)')
    expect(shapeOf({})).toBe('(none)')
  })
})
