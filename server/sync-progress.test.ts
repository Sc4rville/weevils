import { describe, expect, it } from 'vitest'
import { syncState } from './sync-progress.ts'

describe('the onboarding’s sync line', () => {
  it('counts what is on GitHub against what this machine has, and is done only once the import and the push are', () => {
    expect(syncState({ importing: null, imported: false, vault: null })).toEqual({ state: 'off', synced: 0, total: 0, kept: false })
    // Kept (the person said yes) and no vault yet: GitHub still to connect.
    expect(syncState({ importing: null, imported: false, vault: null, kept: true })).toEqual({ state: 'off', synced: 0, total: 0, kept: true })
    // The import still reads: the machine's count is the total, the vault's count what is there.
    expect(syncState({ importing: { done: 40, total: 340 }, imported: false, vault: { threads: 40, unsent: 40 } })).toEqual({ state: 'running', synced: 0, total: 340, kept: true })
    expect(syncState({ importing: { done: 340, total: 340 }, imported: false, vault: { threads: 320, unsent: 200 } })).toEqual({ state: 'running', synced: 120, total: 340, kept: true })
    // Imported: the weevbook's threads are the total (empty sessions never became one).
    expect(syncState({ importing: { done: 340, total: 340 }, imported: true, vault: { threads: 330, unsent: 10 } })).toEqual({ state: 'running', synced: 320, total: 330, kept: true })
    expect(syncState({ importing: null, imported: true, vault: { threads: 330, unsent: 0 } })).toEqual({ state: 'done', synced: 330, total: 330, kept: true })
  })

  it('never chases the conversations being written: done, and the same two numbers, while sessions work', () => {
    // 2026-12-07, « syncing 1683 of 1684 » for good: two live conversations always had a turn waiting for the next push.
    // Those are in the vault already (unsent counts only what it never got): done.
    expect(syncState({ importing: null, imported: true, vault: { threads: 1684, unsent: 0, writing: 0 } })).toEqual({ state: 'done', synced: 1684, total: 1684, kept: true })
    // A conversation started a minute ago and not pushed yet is in neither number, and keeps nothing from being done.
    expect(syncState({ importing: null, imported: true, vault: { threads: 1685, unsent: 0, writing: 1 } })).toEqual({ state: 'done', synced: 1684, total: 1684, kept: true })
    // During the first import, the same: it never shows as one more to wait for.
    expect(syncState({ importing: { done: 340, total: 340 }, imported: false, vault: { threads: 341, unsent: 200, writing: 1 } })).toEqual({ state: 'running', synced: 140, total: 340, kept: true })
  })
})
