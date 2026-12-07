// The lifecycle results: lib.sh writes them (bounded steps, masked details), results.mjs merges several machines'.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { mergeRuns, normalizeStep, readRuns, toMarkdown } from './results.mjs'

const LIB = path.join(import.meta.dirname, 'lib.sh')
const run = (data: object) => ({ platform: 'linux', arch: 'x86_64', startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T10:05:00Z', ...data })

describe('mergeRuns', () => {
  it('one entry per machine × step, totals, the widest time span', () => {
    const m = mergeRuns([
      { container: 'ubuntu', data: run({ steps: [{ id: 'line', title: 'the line', result: 'pass', seconds: 120, detail: 'ok' }] }) },
      { container: 'debian', data: run({ startedAt: '2026-01-01T09:59:00Z', endedAt: '2026-01-01T10:09:00Z', steps: [{ id: 'line', title: 'the line', result: 'fail', seconds: 3, detail: 'code 1' }, { id: 'update', title: 'u', result: 'blocked', seconds: 900, detail: '' }] }) },
    ])
    expect(m.steps.map((s) => `${s.container}/${s.id}/${s.result}`)).toEqual(['ubuntu/line/pass', 'debian/line/fail', 'debian/update/blocked'])
    expect(m.totals).toEqual({ pass: 1, fail: 1, blocked: 1 })
    expect([m.platform, m.arch, m.startedAt, m.endedAt]).toEqual(['linux', 'x86_64', '2026-01-01T09:59:00Z', '2026-01-01T10:09:00Z'])
  })

  it('a machine without results gets a blocked step that says so', () => {
    const m = mergeRuns([{ container: 'plain', missing: 'stopped at the 60 min limit' }])
    expect(m.steps).toEqual([{ container: 'plain', id: 'results', title: 'results of this machine', result: 'blocked', seconds: 0, detail: 'no results: stopped at the 60 min limit' }])
    expect(m.totals.blocked).toBe(1)
  })

  it('a malformed step is kept, as a failure that says why', () => {
    expect(normalizeStep({ id: 'x', result: 'ok', seconds: 'soon' }, 'c')).toEqual({ container: 'c', id: 'x', title: 'x', result: 'fail', seconds: 0, detail: 'malformed result "ok"' })
    expect(normalizeStep(null, 'c').id).toBe('unknown')
  })
})

describe('readRuns and toMarkdown', () => {
  it('reads <machine>=<a>+<b>, a missing file becomes a blocked step; the table escapes pipes', () => {
    const files: Record<string, string> = { 'a.json': JSON.stringify(run({ steps: [{ id: 's', title: 't', result: 'pass', seconds: 1, detail: 'a | b' }] })) }
    const read = (f: string) => {
      if (f in files) return files[f]
      throw Object.assign(new Error('nope'), { code: 'ENOENT' })
    }
    const m = mergeRuns(readRuns(['box=a.json+b.json'], read))
    expect(m.steps.map((s) => s.result)).toEqual(['pass', 'blocked'])
    expect(m.steps[1].detail).toBe('no results: b.json was never written')
    const md = toMarkdown(m, 'h')
    expect(md).toContain('| box | s · t | PASS | 1 | a \\| b |')
    expect(md).toContain('| box | results · results of this machine | **BLOCKED** | 0 |')
    expect(() => readRuns(['nofile'])).toThrow()
  })
})

describe('lib.sh', () => {
  it('records pass, fail and blocked steps as valid JSON, a step past its bound stopped whole, secrets masked', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'wvlc-'))
    const script = `
      . "${LIB}"
      LC_SECRET=s3cretcode
      lc_init "${out}" lifecycle
      ok() { echo working; lc_pass 'said "fine" \\ with a link http://x/#k=AbC_123 and s3cretcode'; }
      no() { lc_fail "it broke"; }
      silent() { true; }
      stuck() { sleep 30 & echo $! >"${out}/child"; wait; }
      lc_step ok "a fine step" 10 ok
      lc_step no "a failing step" 10 no
      lc_step silent "no verdict" 10 silent
      lc_step stuck "a stuck step" 1 stuck
      lc_finish`
    const r = spawnSync('bash', ['-c', script], { encoding: 'utf8', timeout: 30_000 })
    expect(r.status).toBe(0)
    const data = JSON.parse(fs.readFileSync(path.join(out, 'lifecycle.json'), 'utf8'))
    expect(data.steps.map((s: { id: string; result: string }) => `${s.id}:${s.result}`)).toEqual(['ok:pass', 'no:fail', 'silent:fail', 'stuck:blocked'])
    expect(data.steps[0].detail).toBe('said "fine" \\ with a link http://x/#k=*** and ***')
    expect(data.steps[3].seconds).toBeLessThan(10)
    expect(data.steps[3].detail).toMatch(/^no outcome within 1s/)
    expect(typeof data.startedAt).toBe('string')
    // The stuck step's own child went with it.
    const child = Number(fs.readFileSync(path.join(out, 'child'), 'utf8'))
    expect(() => process.kill(child, 0)).toThrow()
    expect(fs.readFileSync(path.join(out, 'logs', 'ok.log'), 'utf8')).toBe('working\n')
    const md = fs.readFileSync(path.join(out, 'lifecycle.md'), 'utf8')
    expect(md).toContain('| stuck · a stuck step | **BLOCKED** |')
    expect(md).not.toContain('s3cretcode')
    expect(fs.readdirSync(out).sort()).toEqual(['child', 'lifecycle.json', 'lifecycle.md', 'logs'])
    fs.rmSync(out, { recursive: true, force: true })
  }, 30_000)
})
