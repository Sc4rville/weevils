import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { sweepLeftovers } from './global-setup.ts'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('the suite cleans its own leftovers', () => {
  it('runs inside a root of its own, so a forgotten temp folder goes with the run', () => {
    expect(process.env.WEEVILS_TEST_ROOT).toBeTruthy()
    expect(path.resolve(os.tmpdir())).toBe(path.resolve(process.env.WEEVILS_TEST_ROOT!))
  })

  it('removes only the suite’s names older than an hour', () => {
    const old = (Date.now() - 2 * 3_600_000) / 1000
    const make = (name: string, aged: boolean) => {
      const p = path.join(dir, name)
      fs.mkdirSync(p)
      fs.writeFileSync(path.join(p, 'f'), 'x')
      if (aged) fs.utimesSync(p, old, old)
      return p
    }
    const gone = [make('foryou-a1B2c3', true), make('wv-test-Zz9Yy8', true), make('boss-ledger-000aaa', true)]
    const kept = [
      make('foryou-q1w2e3', false), // a run in progress
      make('claude-1000', true), // Claude Code's own
      make('wv-compare-a1B2c3', true), // the server's runtime
      make('weevils-guest-a1B2c3', true),
      make('foryou-toolongname', true), // not mkdtemp's shape
      make('org.chromium.Chromium.a1B2c3', true),
    ]
    expect(sweepLeftovers(dir)).toBe(3)
    for (const p of gone) expect(fs.existsSync(p)).toBe(false)
    for (const p of kept) expect(fs.existsSync(p)).toBe(true)
  })
})
