import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { SideTalks, forkBrief, type Fold, type SideTalk } from './side-talks.ts'

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'side-'))
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('side talks: weevboss again, beside its main thread', () => {
  it('a message is answered by a weevboss turn of its own; the talk keeps both, and says what it cost', async () => {
    let brief = ''
    const talks = new SideTalks(dir(), { fork: async (_t, b) => { brief = b; return { text: 'Deux décisions : la clé Spaceship et le domaine.', cost: 0.04, cached: 30000 } }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({ quote: '2 décisions t’attendent dans For you' })
    talks.say(t.id, 'c koi')
    expect(talks.view()[0]).toMatchObject({ working: true })
    expect(() => talks.say(t.id, 'encore')).toThrow(/still answering/)
    await tick()
    expect(talks.view()[0].turns.map((x) => x.text)).toEqual(['c koi', 'Deux décisions : la clé Spaceship et le domaine.'])
    expect(talks.get(t.id)!.turns[1].cost).toBe(0.04)
    expect(brief).toContain('in the language the person writes in')
    expect(brief).toContain('« 2 décisions t’attendent dans For you »')
    expect(brief.endsWith('The person, now: c koi')).toBe(true)
  })

  it('stopped by the person: its process is killed, its words so far stay marked stopped, the talk takes a message again', async () => {
    const kill = vi.fn()
    let finish: (a: { text: string }) => void = () => {}
    const talks = new SideTalks(dir(), {
      fork: (_t, _b, _run, hooks) => {
        hooks?.stoppable?.(kill)
        hooks?.draft('Looking at the landing')
        return new Promise((r) => { finish = r })
      },
      fold: async () => null, record: () => {}, changed: () => {},
    })
    const t = talks.create({})
    talks.say(t.id, 'why is it slow')
    expect(talks.view()[0].working).toBe(true)
    talks.stop(t.id)
    expect(kill).toHaveBeenCalledOnce()
    expect(talks.view()[0].working).toBeUndefined()
    expect(talks.view()[0].turns.at(-1)).toMatchObject({ who: 'boss', text: 'Looking at the landing', kind: 'stopped' })
    // The killed process ending late changes nothing.
    finish({ text: 'the whole answer' })
    await tick()
    expect(talks.view()[0].turns).toHaveLength(2)
    expect(() => talks.say(t.id, 'and now?')).not.toThrow()
    // Nothing running: a stop does nothing.
    const idle = talks.create({})
    talks.stop(idle.id)
    expect(talks.get(idle.id)!.turns).toEqual([])
  })

  it('every instance sees the others in its « right now »: answering, and what it does', () => {
    const talks = new SideTalks(dir(), { fork: () => new Promise(() => {}), fold: async () => null, record: () => {}, doing: () => 'sending to « landing »', changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'send the fix to the landing session')
    expect(talks.live()).toMatch(/« send the fix to the… »: answering now, sending to « landing »/)
    expect(talks.isRun(talks.get(t.id)!.running)).toBe(true)
  })

  it('closed, it folds back: a summary line, its decisions and requests recorded, then it leaves the app', async () => {
    const record = vi.fn((_t: SideTalk, _f: Fold) => {})
    const talks = new SideTalks(dir(), { fork: async () => ({ text: 'ok' }), fold: async () => ({ summary: 'Clé Spaceship choisie.', decisions: ['Use Spaceship'], requests: [] }), record, changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'on prend Spaceship')
    await tick()
    await talks.close(t.id)
    expect(record).toHaveBeenCalledOnce()
    expect(talks.view()).toEqual([])
    expect(talks.live()).toMatch(/« on prend Spaceship », closed \d\d:\d\d UTC: Clé Spaceship choisie\./)
  })

  it('a talk nobody wrote in leaves nothing behind; an answer lost to a restart says so', async () => {
    const d = dir()
    const fold = vi.fn(async () => null)
    const a = new SideTalks(d, { fork: () => new Promise(() => {}), fold, record: () => {}, changed: () => {} })
    await a.close(a.create({}).id)
    expect(fold).not.toHaveBeenCalled()
    const t = a.create({})
    a.say(t.id, 'hello')
    const b = new SideTalks(d, { fork: async () => ({ text: '' }), fold, record: () => {}, changed: () => {} })
    expect(b.view()[0].turns.at(-1)).toMatchObject({ who: 'boss', kind: 'failed' })
    expect(b.view()[0].working).toBeUndefined()
  })

  it('its brief carries the talk so far, never the message twice', () => {
    const t: SideTalk = { id: 'x', at: 1, open: true, turns: [{ who: 'you', text: 'a', at: 1 }, { who: 'boss', text: 'b', at: 2 }, { who: 'you', text: 'c', at: 3 }] }
    const b = forkBrief(t, 'c')
    expect(b).toContain('the person: a\nyou: b')
    expect(b.match(/: c\b/g)).toHaveLength(1)
  })
})
