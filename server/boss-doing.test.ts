import { describe, expect, it } from 'vitest'
import { currentDoing, doingOfEvent } from './boss-doing.ts'
import type { Message } from '../shared/api.ts'

describe('what weevboss is doing, beside its weevil', () => {
  it('says each recorded action in a few words, never the command line itself', () => {
    expect(doingOfEvent('WebSearch · OpenClaw stack', 1)).toEqual({ kind: 'search', detail: 'OpenClaw stack', at: 1 })
    expect(doingOfEvent('Read · /home/u/projects/weevils/server/boss-warm.ts', 1)).toEqual({ kind: 'read', detail: 'boss-warm.ts', at: 1 })
    expect(doingOfEvent('WebFetch · https://www.github.com/acme/x/releases', 1)).toEqual({ kind: 'web', detail: 'github.com', at: 1 })
    expect(doingOfEvent('Bash · Check the GitHub releases', 1)).toEqual({ kind: 'say', detail: 'Check the GitHub releases', at: 1 })
    expect(doingOfEvent('Bash · weevils send 1a2b "go" --say "x"', 1)).toEqual({ kind: 'run', detail: 'weevils send', at: 1 })
    expect(doingOfEvent('Bash · git -C /x log --oneline -5', 1)).toEqual({ kind: 'run', detail: 'git', at: 1 })
    expect(doingOfEvent('TodoWrite · plan', 1)).toBeUndefined()
  })
  it('only the turn under way: nothing once the person wrote after it, nothing at rest', () => {
    const m = (id: string, role: Message['role'], text: string, at: number) => ({ id, role, text, at }) as Message
    const t = { phase: 'working', messages: [m('u', 'user', 'go', 1), m('e1', 'event', 'Read · a.ts', 2), m('e2', 'event', 'WebSearch · weevils', 3), m('a', 'assistant', 'looking', 4)] }
    expect(currentDoing(t, true)).toEqual({ kind: 'search', detail: 'weevils', at: 3 })
    expect(currentDoing({ ...t, messages: [...t.messages, m('u2', 'user', 'and?', 5)] }, true)).toBeUndefined()
    expect(currentDoing(t, false)).toBeUndefined()
    expect(currentDoing({ ...t, phase: 'idle' }, true)).toBeUndefined()
  })
})
