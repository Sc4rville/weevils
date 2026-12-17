import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { SideTalks, forkBrief, quoteLine, type Fold, type SideTalk } from './side-talks.ts'

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'side-'))
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('side talks: weevboss again, beside its main thread', () => {
  it('a message is answered by a weevboss turn of its own; the talk keeps both, and says what it cost', async () => {
    let brief = ''
    const talks = new SideTalks(dir(), { fork: async (_t, b) => { brief = b; return { text: 'Deux décisions : la clé Spaceship et le domaine.', cost: 0.04, cached: 30000 } }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({ quote: '2 décisions t’attendent dans For you' })
    talks.say(t.id, 'c koi')
    expect(talks.view()[0]).toMatchObject({ working: true })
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

  it('its words being written reach the live stream every 150 ms; their growth alone is a draft change, their start is not', async () => {
    vi.useFakeTimers()
    try {
      let words: (t: string) => void = () => {}
      let finish: (a: { text: string }) => void = () => {}
      const changed = vi.fn()
      const drafted: [string, string | undefined][] = []
      const talks = new SideTalks(dir(), {
        fork: (_t, _b, _run, hooks) => { words = hooks!.draft; return new Promise((r) => { finish = r }) },
        fold: async () => null, record: () => {}, changed, drafted: (id, text) => drafted.push([id, text]),
      })
      const t = talks.create({})
      talks.say(t.id, 'why is it slow')
      changed.mockClear()
      words('Looking')
      words('Looking at the')
      await vi.advanceTimersByTimeAsync(150)
      expect(changed).toHaveBeenLastCalledWith() // its first words
      words('Looking at the landing')
      await vi.advanceTimersByTimeAsync(150)
      expect(changed).toHaveBeenLastCalledWith(true)
      expect(drafted).toEqual([[t.id, 'Looking at the'], [t.id, 'Looking at the landing']])
      finish({ text: 'Looking at the landing: the images are heavy.' })
      await vi.advanceTimersByTimeAsync(0)
      expect(drafted.at(-1)).toEqual([t.id, undefined])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a message for the devil model (« obliterated ») goes to it with the talk so far, never to a weevboss turn; its answer is marked', async () => {
    const fork = vi.fn(async () => ({ text: 'weevboss here' }))
    let seen: { talk: SideTalk; text: string } | null = null
    const talks = new SideTalks(dir(), {
      fork,
      devil: async (talk, text, hooks) => { seen = { talk, text }; hooks.draft('the devil wr'); return { text: 'the devil writes' } },
      fold: async () => null, record: () => {}, changed: () => {},
    })
    const t = talks.create({})
    talks.say(t.id, 'first, to weevboss')
    await tick()
    talks.say(t.id, 'now to the devil', undefined, true)
    await tick()
    expect(fork).toHaveBeenCalledOnce()
    expect(seen!.text).toBe('now to the devil')
    expect(seen!.talk.turns.map((x) => x.text)).toEqual(['first, to weevboss', 'weevboss here'])
    expect(talks.view()[0].turns.slice(2)).toEqual([
      expect.objectContaining({ who: 'you', text: 'now to the devil', devil: true }),
      expect.objectContaining({ who: 'boss', text: 'the devil writes', devil: true }),
    ])
    expect(talks.get(t.id)!.runningDevil).toBeUndefined()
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
    expect(talks.live()).toMatch(/« on prend Spaceship », closed \d\d:\d\d: Clé Spaceship choisie\./)
  })

  it('a talk nobody wrote in leaves nothing behind', async () => {
    const fold = vi.fn(async () => null)
    const a = new SideTalks(dir(), { fork: () => new Promise(() => {}), fold, record: () => {}, changed: () => {} })
    await a.close(a.create({}).id)
    expect(fold).not.toHaveBeenCalled()
  })

  it('a message is never dropped: a restart answers it again, once; a second restart says « no answer »', async () => {
    const d = dir()
    const a = new SideTalks(d, { fork: () => new Promise(() => {}), fold: async () => null, record: () => {}, changed: () => {} })
    const t = a.create({})
    a.say(t.id, 'hello')
    const briefs: string[] = []
    const b = new SideTalks(d, { fork: (_t, brief) => { briefs.push(brief); return new Promise(() => {}) }, fold: async () => null, record: () => {}, changed: () => {}, resumeAfter: 0 })
    // Still waiting on its answer, never « no answer ».
    expect(b.view()[0].turns.map((x) => x.kind ?? x.text)).toEqual(['hello'])
    expect(b.view()[0].working).toBe(true)
    await new Promise((r) => setTimeout(r, 5))
    expect(briefs).toHaveLength(1)
    expect(briefs[0]).toMatch(/The person, now: hello\n\n\(Your answer to this was cut off by a restart/)
    // Cut again: now it says so.
    const c = new SideTalks(d, { fork: async () => ({ text: 'x' }), fold: async () => null, record: () => {}, changed: () => {}, resumeAfter: 0 })
    expect(c.view()[0].turns.at(-1)).toMatchObject({ who: 'boss', kind: 'failed' })
    expect(c.view()[0].working).toBeUndefined()
  })

  it('a message said while an answer is written waits, and the next turn answers it', async () => {
    const briefs: string[] = []
    const done: ((a: { text: string }) => void)[] = []
    const talks = new SideTalks(dir(), { fork: (_t, b) => { briefs.push(b); return new Promise((r) => done.push(r)) }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'one')
    talks.say(t.id, 'two')
    talks.say(t.id, 'three')
    expect(briefs).toHaveLength(1)
    done[0]({ text: 'answer one' })
    await tick()
    expect(briefs).toHaveLength(2)
    expect(briefs[1]).toContain('the person: one\nyou: answer one')
    expect(briefs[1].endsWith('The person, now: two\n\nthree')).toBe(true)
    done[1]({ text: 'answer two and three' })
    await tick()
    expect(talks.view()[0].working).toBeUndefined()
    expect(briefs).toHaveLength(2)
  })

  it('the same message sent twice (a retry) is kept once; a stop cuts the answer under way and what waited is answered next', async () => {
    const briefs: string[] = []
    const fork = vi.fn((_t: unknown, brief: string) => { briefs.push(brief); return new Promise<{ text: string }>(() => {}) })
    const talks = new SideTalks(dir(), { fork, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'hello', 'k1')
    talks.say(t.id, 'hello', 'k1')
    expect(talks.view()[0].turns).toHaveLength(1)
    talks.say(t.id, 'and this', 'k2')
    // It waits behind the answer under way, and the app is told so (its bubble shows it).
    expect(talks.view()[0].turns.map((x) => [x.text, !!x.waiting])).toEqual([['hello', false], ['and this', true]])
    talks.stop(t.id)
    // Never lost, never answered twice: one more turn, for the message that waited, in its place after the cut answer.
    expect(fork).toHaveBeenCalledTimes(2)
    expect(briefs[1]).toContain('and this')
    expect(talks.view()[0].turns.map((x) => x.kind ?? x.text)).toEqual(['hello', 'stopped', 'and this'])
    expect(talks.view()[0].turns.some((x) => x.waiting)).toBe(false)
    expect(talks.view()[0].working).toBe(true)
    talks.stop(t.id)
    expect(fork).toHaveBeenCalledTimes(2)
    expect(talks.view()[0].working).toBeUndefined()
  })

  it('messages that wait are answered in the order sent, each once, and take their place after the answer before them', async () => {
    const done: ((a: { text: string }) => void)[] = []
    const fork = vi.fn(() => new Promise<{ text: string }>((r) => done.push(r)))
    const talks = new SideTalks(dir(), { fork, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'one', 'k1')
    talks.say(t.id, 'two', 'k2')
    talks.say(t.id, 'three', 'k3')
    expect(talks.view()[0].turns.filter((x) => x.waiting).map((x) => x.text)).toEqual(['two', 'three'])
    done[0]({ text: 'answer one' })
    await new Promise((r) => setTimeout(r, 0))
    expect(talks.view()[0].turns.map((x) => x.text)).toEqual(['one', 'answer one', 'two', 'three'])
    expect(talks.view()[0].turns.some((x) => x.waiting)).toBe(false)
    done[1]({ text: 'answer two and three' })
    await new Promise((r) => setTimeout(r, 0))
    expect(fork).toHaveBeenCalledTimes(2)
    expect(talks.view()[0].turns.map((x) => x.text)).toEqual(['one', 'answer one', 'two', 'three', 'answer two and three'])
  })

  it('opened by « explain » on a passage: the brief teaches that passage, short, in the conversation\'s language', async () => {
    const briefs: string[] = []
    const talks = new SideTalks(dir(), { fork: async (_t, b) => { briefs.push(b); return { text: 'ok' } }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({ quote: 'the  migration\n runs twice', explain: true })
    expect(talks.get(t.id)?.explain).toBe(true)
    talks.say(t.id, 'Explain this to me.')
    await tick()
    expect(briefs[0]).toContain('selected these words in your thread and tapped « explain »')
    expect(briefs[0]).toContain('« the migration runs twice »')
    expect(briefs[0]).toContain('nothing wider')
    expect(briefs[0]).toMatch(/Two to five short sentences/)
    expect(briefs[0]).toContain('whatever the language of the word they tapped')
    // A file's lines say where they are; without a quote there is nothing to explain (a plain talk).
    expect(quoteLine({ quote: 'x', where: 'web/app.ts:3-5', explain: true }, 'in your thread')).toContain('selected these words in web/app.ts:3-5')
    expect(talks.create({ explain: true }).explain).toBeUndefined()
    // « discuss » keeps its plain opening.
    expect(quoteLine({ quote: 'x' }, 'in your thread')).toBe('It started on these words: « x »')
  })

  it('its brief carries the talk so far, never the message twice', () => {
    const t: SideTalk = { id: 'x', at: 1, open: true, turns: [{ who: 'you', text: 'a', at: 1 }, { who: 'boss', text: 'b', at: 2 }, { who: 'you', text: 'c', at: 3 }] }
    const b = forkBrief(t, 'c')
    expect(b).toContain('the person: a\nyou: b')
    expect(b.match(/: c\b/g)).toHaveLength(1)
  })
})
