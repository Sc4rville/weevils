import { describe, expect, it } from 'vitest'
import { firstMention, originCandidates, pickOrigin } from './auto-origin.ts'

const T = 1_796_621_566_194
describe('where an automation was made', () => {
  it('keeps the sessions open around its creation, never its own runs, the closest first', () => {
    const o = { id: 'a1b2c3d4e5', createdAt: T, sessionId: 'run1', runs: [{ sessionId: 'run2' }] }
    const s = (id: string, openedAt: number, lastActivityAt: number) => ({ id, openedAt, lastActivityAt })
    expect(originCandidates(o, [s('far', T - 9e6, T + 1e5), s('maker', T - 4e5, T + 3e5), s('run1', T - 1e3, T + 1e5), s('before', T - 9e6, T - 9e5), s('after', T + 9e5, T + 9e6)])).toEqual(['maker', 'far'])
  })
  it('finds the first mention in a message, a command or its output, and picks the earliest', () => {
    const at = firstMention([
      { at: T + 50, text: 'Bash · Create the draft', toolDetails: { commands: ['curl -X POST …/api/optimizers'], output: 'a1b2c3d4e5 0 proposed' } },
      { at: T + 10_000, text: 'Set a1b2c3d4e5 to every day' },
    ], 'a1b2c3d4e5')
    expect(at).toBe(T + 50)
    expect(firstMention([{ at: T, text: 'nothing' }], 'a1b2c3d4e5')).toBeUndefined()
    expect(pickOrigin([{ id: 'reader', at: T + 4e5 }, { id: 'maker', at: T + 50 }, { id: 'none', at: undefined }])).toBe('maker')
    expect(pickOrigin([{ id: 'none', at: undefined }])).toBeUndefined()
  })
})
