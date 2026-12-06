// Sessions on someone's own computer yield to its desktop (2026-12-07): low priority by default there, a core cap on
// request, nothing on a server unless asked, never a machine preference.
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import { describe, expect, it } from 'vitest'
import { gentleEnv, gentleOf, gentlePrefix } from './gentle.ts'

const all = () => true

describe('WEEVILS_GENTLE', () => {
  it('auto (the default): low priority on a personal computer, normal on a server or while unknown', () => {
    expect(gentleOf(undefined, true, 18)).toEqual({ low: true })
    expect(gentleOf('', false, 4)).toEqual({ low: false })
    expect(gentleOf('auto', undefined, 4)).toEqual({ low: false })
    expect(gentleOf('nonsense', true, 4)).toEqual({ low: true })
  })

  it('on, off, and a core cap', () => {
    expect(gentleOf('on', false, 4)).toEqual({ low: true })
    expect(gentleOf('off', true, 18)).toEqual({ low: false })
    expect(gentleOf('cores:8', true, 18)).toEqual({ low: true, cores: 8 })
    expect(gentleOf('cores:half', false, 18)).toEqual({ low: true, cores: 9 })
    expect(gentleOf('cores:64', true, 18)).toEqual({ low: true, cores: 18 })
    expect(gentleOf('cores:0', true, 18)).toEqual({ low: true, cores: 1 })
  })

  it('the prefix: nice and ionice, taskset on the last cores (Linux), background QoS on a Mac', () => {
    expect(gentlePrefix({ low: false }, all, 'linux', 18)).toEqual([])
    expect(gentlePrefix({ low: true }, all, 'linux', 18)).toEqual(['nice', '-n', '10', 'ionice', '-c', '3'])
    expect(gentlePrefix({ low: true, cores: 8 }, all, 'linux', 18)).toEqual(['nice', '-n', '10', 'ionice', '-c', '3', 'taskset', '-c', '10-17'])
    expect(gentlePrefix({ low: true, cores: 18 }, all, 'linux', 18)).toEqual(['nice', '-n', '10', 'ionice', '-c', '3'])
    expect(gentlePrefix({ low: true, cores: 4 }, all, 'darwin', 10)).toEqual(['nice', '-n', '10', 'taskpolicy', '-b'])
    // A tool this machine lacks is left out, never a command that fails to start.
    expect(gentlePrefix({ low: true, cores: 2 }, (b) => b === 'nice', 'linux', 8)).toEqual(['nice', '-n', '10'])
    expect(gentleEnv({ low: true, cores: 8 })).toEqual({ MAKEFLAGS: '-j8', CARGO_BUILD_JOBS: '8' })
    expect(gentleEnv({ low: true })).toEqual({})
  })

  it.runIf(process.platform === 'linux')('for real: a process under the prefix runs at niceness 10, idle I/O, on the capped cores, and Node sees fewer cores', () => {
    const cores = Number(execFileSync('nproc', ['--all']).toString().trim())
    const cap = Math.max(1, Math.floor(cores / 2))
    const prefix = gentlePrefix({ low: true, cores: cap }, all, 'linux', cores)
    const out = execFileSync(prefix[0], [...prefix.slice(1), 'node', '-e', 'const os=require("os");console.log(JSON.stringify({nice:os.getPriority(),par:os.availableParallelism()}))']).toString()
    const got = JSON.parse(out)
    expect(got.nice).toBe(Math.min(19, 10 + os.getPriority()))
    if (cap < cores) expect(got.par).toBe(cap)
    const io = execFileSync(prefix[0], [...prefix.slice(1), 'ionice']).toString().trim()
    expect(io).toBe('idle')
  })
})
