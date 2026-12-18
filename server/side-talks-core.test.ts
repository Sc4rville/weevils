// Side talks inside weevilsd (server/side-proc.ts, core runSideTurn): the next answer started ahead while a talk is
// open, taken by the person's message (manual effort preserved for small talk), its words shown while written.
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const procs = vi.hoisted(() => ({ made: [] as any[] }))
vi.mock('./side-proc.ts', () => ({
  STREAM_FLAGS: [],
  SideProc: class {
    id: string; key: string; args: string[]; at = Date.now(); usable = true; runs: any[] = []
    release!: (a: unknown) => void
    constructor(o: { id: string; key: string; args: string[] }) { this.id = o.id; this.key = o.key; this.args = o.args; procs.made.push(this) }
    async up() { return true }
    run(text: string, o: { effort?: string; draft?: (t: string) => void }) {
      this.usable = false
      this.runs.push({ text, effort: o.effort })
      o.draft?.('Two deci')
      return new Promise((r) => { this.release = r })
    }
    kill() { this.usable = false }
  },
}))
vi.mock('./setup.ts', async (orig) => ({ ...await orig<typeof import('./setup.ts')>(), claudeLogged: () => true }))
vi.mock('./provider.ts', async (orig) => ({ ...await orig<typeof import('./provider.ts')>(), preferredTool: () => 'claude' }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_PROACTIVE = '0'
const { Weevils } = await import('./core.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')

let w: any
const effortOf = (p: { args: string[] }) => p.args[p.args.indexOf('--effort') + 1]
const settle = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 5)) }

beforeEach(() => {
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  procs.made.length = 0
  w = new Weevils()
  vi.spyOn(w, 'sessions').mockImplementation(() => [])
  vi.spyOn(w, 'bossLive').mockReturnValue('right now: Tuesday')
  w.bossTurns.choose('opus', 'high')
})
afterEach(() => vi.restoreAllMocks())

describe('side talks in weevilsd', () => {
  it('an open talk gets its next answer started ahead; « hi » keeps the manual effort and streams its words', async () => {
    const talk = w.sideTalks.create({})
    await settle()
    expect(procs.made).toHaveLength(1)
    const spare = procs.made[0]
    expect(effortOf(spare)).toBe('high')
    w.sideTalks.say(talk.id, 'hi')
    await settle()
    expect(spare.runs).toEqual([{ text: expect.stringMatching(/^This is a side talk/), effort: undefined }])
    // A greeting reads no ledger and no main thread.
    expect(spare.runs[0].text).not.toMatch(/your request ledger right now|latest exchanges of your main thread/)
    expect(w.sideTalks.get(talk.id).running).toBe(spare.id) // the turn runs under the id it was started with
    expect(w.sideTalks.view()[0]).toMatchObject({ working: true, draft: 'Two deci' })
    spare.release({ text: 'Hi! Nothing is running.', cost: 0.04 })
    await settle()
    expect(w.sideTalks.view()[0].turns.at(-1)).toMatchObject({ who: 'boss', text: 'Hi! Nothing is running.' })
    expect(w.sideTalks.view()[0].draft).toBeUndefined()
    expect(procs.made).toHaveLength(2) // the next one, started ahead again
  })

  it('a real question in a talk with no process ready starts fresh at the chosen effort, with everything', async () => {
    const talk = w.sideTalks.create({})
    await settle()
    procs.made[0].usable = false
    vi.spyOn(w, 'keepSideSpare').mockResolvedValue(undefined)
    w.sideTalks.say(talk.id, 'what did we decide about the landing page domain?')
    await settle()
    const fresh = procs.made.at(-1)
    expect(fresh).not.toBe(procs.made[0])
    expect(effortOf(fresh)).toBe('high')
    expect(fresh.runs[0].effort).toBeUndefined()
  })

  it('no talk open: nothing waits', async () => {
    await w.keepSideSpare()
    expect(procs.made).toHaveLength(0)
  })
})
