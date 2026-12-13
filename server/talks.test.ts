// Talks (server/talks.ts, server/talks-scout.ts, docs/talks.md): the calm rules, every generator from real facts, the
// room, the settle step grounded in the person's own words, the routes' guard and the For you feed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type http from 'node:http'
import type { Session, Snapshot } from '../shared/api.ts'
import { TALK_FADE_MS, TALK_GAP_MS } from '../shared/talks.ts'
import { ForYou, arrange } from './foryou.ts'
import { setLang } from './i18n.ts'
import { CHECK_MS, HANDLED_FADE_MS, HANDLED_SCHEMA, POSITION_SCHEMA, SETTLE_SCHEMA, Talks, parsePosition, positionOk, steady, groundedIn, parseExtract, parseReply, spokenLine, talksRoutes } from './talks.ts'
import { docsDigest, talkContext } from './talks-context.ts'
import { purposeWinning, gatherFacts, docsExcerpt } from './talks-facts.ts'
import {
  admit, agreements, allowedSetting, briefings, candidates, firstTalks, ideas, milestoneOf, milestones, nextMoves, patterns, refusal, similarGroups, worth,
  type AskFact, type CalmState, type Candidate, type Facts,
} from './talks-scout.ts'
import { outcomeWriter, type OutcomeWriter } from './talk-outcomes.ts'

const DAY = 86_400_000
const T0 = new Date('2026-12-07T10:00:00Z').getTime()

const facts = (o: Partial<Facts> = {}): Facts => ({ now: T0, projects: [], noGoals: false, asks: [], shipped: [], requestsDone: 0, autos: [], mails: [], ...o })
const project = (o: Partial<Facts['projects'][number]> = {}) => ({ id: 'shop-app', name: 'shop-app', lastActivityAt: T0 - 3600_000, ...o })
const ask = (o: Partial<AskFact> = {}): AskFact => ({ id: 'r1', text: 'Add a dark mode', quote: 'add a dark mode please', at: T0 - DAY, progressAt: T0 - DAY, from: 'user', status: 'open', ...o })
const calm = (o: Partial<CalmState> = {}): CalmState => ({ now: T0, open: [], history: [], projects: [{ id: 'shop-app', lastActivityAt: T0 - 3600_000 }], ...o })

beforeEach(() => { setLang('en', true) })

describe('calm rules', () => {
  const c = (o: Partial<Candidate> = {}): Candidate => ({ key: 'k1', kind: 'briefing', role: 'ceo', headline: 'h', opening: 'a', facts: [], projectId: 'shop-app', ...o })
  it('three open at most, one plain at a time', () => {
    expect(refusal(c(), calm({ open: [{ kind: 'next' }, { kind: 'idea' }, { kind: 'pattern' }] }))).toBe('open')
    expect(refusal(c({ kind: 'plain', projectId: undefined }), calm({ open: [{ kind: 'plain' }] }))).toBe('plain')
  })
  it('one new talk a day, but a new user’s first questions come together', () => {
    const history = [{ key: 'x', at: T0 - 3600_000, kind: 'idea' as const }]
    expect(refusal(c(), calm({ history }))).toBe('gap')
    expect(refusal(c(), calm({ history: [{ key: 'x', at: T0 - TALK_GAP_MS - 1, kind: 'idea' }] }))).toBeNull()
    const first = (k: string): Candidate => c({ key: `first:${k}`, kind: 'first', group: 'first' })
    expect(admit([first('building'), first('winning'), first('never'), c({ key: 'b' })], calm()).map((x) => x.key)).toEqual(['first:building', 'first:winning', 'first:never'])
  })
  it('never the same topic twice, only active projects, cooldown per kind and project', () => {
    expect(refusal(c(), calm({ history: [{ key: 'k1', at: T0 - 30 * DAY, kind: 'briefing' }] }))).toBe('seen')
    expect(refusal(c(), calm({ history: [{ key: 'k1', at: T0 - 61 * DAY, kind: 'briefing' }] }))).toBeNull()
    expect(refusal(c({ key: 'agree:engines', kind: 'agree', projectId: undefined }), calm({ history: [{ key: 'agree:engines', at: T0 - 200 * DAY, kind: 'agree' }] }))).toBe('seen')
    expect(refusal(c(), calm({ projects: [{ id: 'shop-app', lastActivityAt: T0 - 3 * DAY }] }))).toBe('quiet')
    expect(refusal(c({ projectId: undefined }), calm())).toBe('quiet')
    expect(refusal(c({ key: 'k2' }), calm({ history: [{ key: 'k1', at: T0 - 3 * DAY, kind: 'briefing', projectId: 'shop-app' }] }))).toBe('cooldown')
  })
  it('one admitted per round', () => {
    expect(admit([c({ key: 'a' }), c({ key: 'b', kind: 'next' })], calm()).map((x) => x.key)).toEqual(['a'])
  })
  it('the first round after a start fills up to the cap, with no gap; the cap still holds', () => {
    const history = [{ key: 'x', at: T0 - 3600_000, kind: 'idea' as const }]
    const cands = [c({ key: 'a' }), c({ key: 'b', kind: 'next' }), c({ key: 'p', kind: 'pattern', projectId: undefined }), c({ key: 'd', kind: 'milestone', projectId: undefined })]
    expect(admit(cands, calm({ history }), { fill: true }).map((x) => x.key)).toEqual(['a', 'b', 'p'])
    expect(admit(cands, calm({ history, open: [{ kind: 'idea' }, { kind: 'idea' }] }), { fill: true }).map((x) => x.key)).toEqual(['a'])
    expect(refusal(c(), calm({ history }), { gap: false })).toBeNull()
    expect(refusal(c({ kind: 'plain', projectId: undefined }), calm({ open: [{ kind: 'plain' }] }), { gap: false })).toBe('plain')
  })
})

describe('generators', () => {
  it('first talks only for a new user, tied to the most active project', () => {
    expect(firstTalks(facts(), 'en')).toEqual([])
    const out = firstTalks(facts({ noGoals: true, projects: [project({ id: 'a', name: 'old', lastActivityAt: T0 - 5 * DAY }), project()] }), 'en')
    expect(out.map((x) => [x.key, x.role, x.projectId])).toEqual([['first:building', 'product', 'shop-app'], ['first:winning', 'ceo', 'shop-app'], ['first:never', 'critic', 'shop-app']])
    expect(out[1].headline).toBe('What does winning look like in 90 days?')
    expect(out.every((x) => x.opening.trim().endsWith('?'))).toBe(true)
  })
  it('a briefing needs an active project with a goal, and is written by the model', () => {
    expect(briefings(facts({ projects: [project()] }))).toEqual([])
    expect(briefings(facts({ projects: [project({ goal: 'x', lastActivityAt: T0 - 3 * DAY })] }))).toEqual([])
    // Only a frame for the model: no template text, no counters on the card.
    const [b] = briefings(facts({ projects: [project({ goal: '100 paying shops', commits7: 12, done7: 3 })] }))
    expect(b).toMatchObject({ write: 'briefing', opening: '' })
    expect(b.figures).toBeUndefined()
    expect(b.facts).toContain('Goal: 100 paying shops')
  })
  it('a pattern: similar open requests, repeated messages; never a failing automation (weevils retries it itself)', () => {
    const asks = [ask({ id: 'r1', text: 'Customers cannot change their shipping address' }), ask({ id: 'r2', text: 'Let customers change the shipping address' }), ask({ id: 'r3', text: 'Customers want to change shipping address after ordering' }), ask({ id: 'r4', text: 'Add a dark mode' })]
    expect(similarGroups(asks).map((g) => g.map((a) => a.id))).toEqual([['r1', 'r2', 'r3']])
    const [p] = patterns(facts({ asks }))
    expect(p.headline).toBe('3 requests say the same thing')
    expect(p.picture).toMatchObject({ type: 'pile', count: 3 })
    expect(p.options?.map((o) => o.id)).toEqual(['once', 'system'])
    expect(patterns(facts({ autos: [{ id: 'a1', title: 'Nightly report', fails7: 2 }] }))).toEqual([])
    expect(patterns(facts({ autos: [{ id: 'a1', title: 'Polish pass', fails7: 3, lastNote: 'could not start' }, { id: 'a2', title: 'Night lens', fails7: 9 }] }))).toEqual([])
    const mails = Array.from({ length: 4 }, (_, i) => ({ who: `c${i}`, subject: i ? 'Re: refund for my order' : 'Refund for my order', at: T0 - i * 3600_000 }))
    const [m] = patterns(facts({ mails }))
    expect(m.role).toBe('support')
    expect(m.headline).toBe('4 messages about “Refund for my order”')
  })
  it('the next move follows only verified shipped work on an active project', () => {
    expect(nextMoves(facts({ shipped: [{ key: 'r9', title: 'Gift cards', at: T0 - 3 * DAY }] }))).toEqual([])
    expect(nextMoves(facts({ projects: [project({ lastActivityAt: T0 - 3 * DAY })], shipped: [{ key: 'r9', title: 'Gift cards', at: T0 - DAY, projectId: 'shop-app' }] }))).toEqual([])
    const [n] = nextMoves(facts({ projects: [project()], shipped: [{ key: 'r9', title: 'Gift cards', at: T0 - DAY, projectId: 'shop-app' }] }))
    expect(n.headline).toBe('“Gift cards” is done. What\'s next?')
    expect(n.propose).toBe(true)
  })
  it('the person’s own idea comes back quoted and dated, credited to them', () => {
    expect(ideas(facts({ asks: [ask({ at: T0 - 5 * DAY, progressAt: T0 - 5 * DAY })] }), 'en')).toEqual([])
    expect(ideas(facts({ asks: [ask({ at: T0 - 20 * DAY, progressAt: T0 - 20 * DAY, from: 'weevboss' })] }), 'en')).toEqual([])
    expect(ideas(facts({ asks: [ask({ at: T0 - 20 * DAY, progressAt: T0 - 20 * DAY, status: 'dispatched' })] }), 'en')).toEqual([])
    const [i] = ideas(facts({ asks: [ask({ at: new Date('2026-11-17T10:00:00Z').getTime(), progressAt: T0 - 20 * DAY })] }), 'en')
    expect(i.role).toBe('you')
    expect(i.quote?.text).toBe('add a dark mode please')
    expect(i.headline).toBe('On Nov 17 you wanted this.')
  })
  it('milestones are round numbers of verified counters', () => {
    expect(milestoneOf(9)).toBeNull()
    expect(milestoneOf(130)).toBe(100)
    expect(milestones(facts({ requestsDone: 27 }))[0]).toMatchObject({ key: 'milestone:requests:25', figure: { value: '25', label: 'requests done' } })
    expect(milestones(facts({ projects: [project({ commitsTotal: 60 })] }))).toEqual([])
    expect(milestones(facts({ projects: [project({ commitsTotal: 512 })] }))[0].key).toBe('milestone:commits:shop-app:500')
  })
  it('is it worth it: a big share of the spend for little output', () => {
    expect(worth(facts({ projects: [project({ spendShare: 30, commits7: 1 })] }))).toEqual([])
    expect(worth(facts({ projects: [project({ spendShare: 55, commits7: 9 })] }))).toEqual([])
    expect(worth(facts({ projects: [project({ spendShare: 55 })] }))).toEqual([])
    const [w] = worth(facts({ projects: [project({ spendShare: 55.4, commits7: 2 })] }))
    expect(w.headline).toBe("shop-app took 55% of this week's spend")
    expect(w.picture).toMatchObject({ type: 'worth', spent: { value: 55 }, out: { value: 2 } })
  })
  it('let’s agree: engines that ran out, machines that share badly; settings only from the whitelist', () => {
    expect(agreements(facts({ engines: { main: 'Claude', other: 'ChatGPT', outs: [T0 - DAY] } }))).toEqual([])
    expect(agreements(facts({ engines: { main: 'Claude', outs: [T0 - DAY, T0 - 2 * DAY] } }))).toEqual([])
    const [e] = agreements(facts({ engines: { main: 'Claude', other: 'ChatGPT', outs: [T0 - DAY, T0 - 2 * DAY, T0 - 9 * DAY] } }))
    expect(e.dek).toBe('Claude ran out 2 times this week.')
    expect(e.options?.map((o) => o.setting)).toEqual([{ key: 'relay.mode', value: 'auto' }, { key: 'relay.mode', value: 'ask' }, { key: 'relay.mode', value: 'never' }])
    expect(e.options?.every((o) => allowedSetting(o.setting))).toBe(true)
    expect(allowedSetting({ key: 'relay.mode', value: 'sometimes' })).toBe(false)
    expect(allowedSetting({ key: 'WEEVILS_SECRET', value: '1' })).toBe(false)
    const sameDay = [T0 - 1000, T0 - 2000, T0 - 3000, T0 - 4000]
    expect(agreements(facts({ machines: { pc: 'laptop', server: 'box', seen: sameDay } }))).toEqual([])
    const [m] = agreements(facts({ machines: { pc: 'laptop', server: 'box', serverId: 'box-1', seen: [...sameDay.slice(0, 3), T0 - DAY - 5000] } }))
    expect(m.key).toBe('agree:machines')
    expect(m.options?.map((o) => o.setting)).toEqual([{ key: 'placement', value: 'prefer:box-1' }, { key: 'placement', value: 'balanced' }, undefined])
    expect(allowedSetting({ key: 'placement', value: 'prefer:box-1' })).toBe(true)
    expect(allowedSetting({ key: 'placement', value: 'prefer:$(rm -rf)' })).toBe(false)
  })
  it('candidates come in priority order', () => {
    const all = candidates(facts({ noGoals: true, requestsDone: 10, projects: [project({ goal: 'g' })] }), 'en')
    expect(all.map((x) => x.kind)).toEqual(['first', 'first', 'first', 'briefing', 'milestone'])
  })
})

// ---------------------------------------------------------------- the store and the room

let dir: string
let now: number
const writer = () => {
  const w = { decided: [] as unknown[], purposes: [] as unknown[], asks: [] as unknown[], rules: [] as string[], dropped: [] as string[], threads: [] as unknown[] }
  const o: OutcomeWriter = {
    decide: async (p, d) => { w.decided.push([p, d.title]); return { ref: 'D-1', to: 'docs' } },
    purpose: async (p, s, t) => { w.purposes.push([p, s, t]); return { ref: 'P', to: 'docs' } },
    ask: (t, q) => { w.asks.push([t, q]); return { ref: 'r50' } },
    thread: async (p, t) => { w.threads.push([p, t.title, t.requests]); return { ref: 'T-1' } },
    rule: (t) => { w.rules.push(t); return true },
    drop: (id) => { w.dropped.push(id); return true },
  }
  return { w, o }
}
const make = (o: Partial<ConstructorParameters<typeof Talks>[0]> = {}) => new Talks({ file: path.join(dir, 'talks.json'), now: () => now, ...o })

describe('Talks', () => {
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-'))
    now = T0
  })

  it('the scout makes talks from facts, they lead as For you items, and they fade unopened', async () => {
    const t = make({ facts: async () => facts({ noGoals: true, projects: [project()] }), projectName: () => 'shop-app' })
    const made = await t.scout()
    expect(made.map((x) => x.kind)).toEqual(['first', 'first', 'first'])
    expect(await t.scout()).toEqual([]) // at most every 30 minutes
    const items = t.items()
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ kind: 'talk', tone: 'neutral', who: 'weevboss', live: true, projectId: 'shop-app' })
    expect(items[0].talk?.headline).toBeTruthy()
    expect((items[0].talk as unknown as Record<string, unknown>).facts).toBeUndefined()
    // Kept across a restart; first talks are never raised twice.
    now += 2 * DAY
    expect(await make({ facts: async () => facts({ noGoals: true, projects: [project({ lastActivityAt: now })] }) }).scout()).toEqual([])
    now = T0 + TALK_FADE_MS + 1
    expect(make().items()).toEqual([])
  })

  it('a failure talk raised before the rule (« Fix it / Let it rest ») leaves the stream at once', () => {
    const projects = [{ id: 'shop-app', lastActivityAt: T0 }]
    const t = make()
    const inside = t as unknown as { s: { talks: { key: string; state: string }[] } }
    const kept = t.post({ headline: 'Two ways to open the shop', kind: 'fork', facts: ['f'] }, 'weevboss', projects)
    const old = t.post({ headline: '“Polish pass” stumbled 3 times this week', kind: 'pattern', facts: ['Automation: Polish pass'] }, 'weevboss', projects)
    inside.s.talks.find((x) => x.key === old.key)!.key = 'pattern:auto:0cd4625286:2026-W50'
    expect(t.fade()).toBe(true)
    expect(t.open().map((x) => x.headline)).toEqual([kept.headline])
    // Kept across a restart.
    expect(make().open().map((x) => x.headline)).toEqual([kept.headline])
  })

  it('on a full stream, an agent’s grounded topic takes the place of the scout’s oldest unopened talk', () => {
    const projects = [{ id: 'shop-app', lastActivityAt: T0 }]
    const t = make()
    const inside = t as unknown as { s: { talks: { key: string; by: string }[]; history: { key: string }[] } }
    t.markOpen(t.post({ headline: 'Opened agent topic', kind: 'pushback', facts: ['f'] }, 'weevboss', projects).id)
    const scout = (headline: string) => {
      now += 1000
      const x = t.post({ headline, kind: 'fork', facts: ['f'] }, 'weevboss', projects)
      inside.s.talks.find((y) => y.key === x.key)!.by = 'scout'
      return x
    }
    const old = scout('Checkout errors keep coming back')
    scout('Night builds stall on Sundays')
    now += 1000
    const b = t.post({ headline: 'Untested on a real Mac', kind: 'pushback', facts: ['Mac CI frozen'] }, 'weevboss', projects)
    expect(t.open().map((x) => x.headline)).toEqual([b.headline, 'Night builds stall on Sundays', 'Opened agent topic'])
    expect(inside.s.history.some((h) => h.key === old.key)).toBe(false) // it may come back another day
    // Without facts, nothing steps aside; an opened talk or another agent's never does.
    expect(() => t.post({ headline: 'A hunch about the landing', kind: 'pushback' }, 'weevboss', projects)).toThrow(/Already 3 open/)
    now += 1000
    t.post({ headline: 'Pricing page converts badly', kind: 'pushback', facts: ['f'] }, 'weevboss', projects)
    expect(() => t.post({ headline: 'Support inbox is overflowing', kind: 'pushback', facts: ['f'] }, 'weevboss', projects)).toThrow(/Already 3 open/)
  })

  it('an agent brings a fork; the calm rules refuse politely', () => {
    const t = make()
    const projects = [{ id: 'shop-app', lastActivityAt: T0 }]
    const f = t.post({ headline: 'Two ways to open the shop', kind: 'fork', project: 'shop-app', options: ['Subscriptions', 'One-off orders'], facts: ['12 people asked for monthly boxes'] }, 'weevboss', projects)
    expect(f).toMatchObject({ kind: 'fork', role: 'product', options: [{ id: 'o1', label: 'Subscriptions' }, { id: 'o2', label: 'One-off orders' }] })
    expect(f.lines.map((l) => l.text)).toEqual(['Two ways to open the shop']) // no generic « What do you think? »
    expect(() => t.post({ headline: 'Another one', kind: 'pushback' }, 'weevboss', projects)).toThrow(/less than a day/)
    // Grounded in facts, an agent's topic comes at once; the cap of three still holds.
    t.post({ headline: 'Every fix is untested on a real Mac', kind: 'pushback', facts: ['Mac CI is frozen'] }, 'weevboss', projects)
    t.post({ headline: 'Nobody has heard from the outside installs', kind: 'pushback', facts: ['Three installs connected'] }, 'weevboss', projects)
    expect(() => t.post({ headline: 'A fourth topic about requests', kind: 'pushback', facts: ['175 open'] }, 'weevboss', projects)).toThrow(/Already 3 open/)
    now += TALK_FADE_MS + 1 // left unopened, they fade
    const p = t.post({ headline: 'The landing is the wrong fight', kind: 'plain' }, 'weevboss', projects)
    expect(p.headline).toBe('We need to talk.')
    expect(p.lines[0].text).toBe('The landing is the wrong fight')
    now += TALK_GAP_MS + 1
    expect(() => t.post({ headline: 'x', kind: 'plain' }, 'weevboss', projects)).toThrow(/one at a time/)
    expect(() => t.post({ headline: 'x', kind: 'fork', options: [{ label: 'a', setting: { key: 'WEEVILS_X', value: '1' } }] }, 'weevboss', projects)).toThrow(/Not a setting/)
    expect(() => t.post({ headline: '' }, 'weevboss', projects)).toThrow(/headline/)
  })

  it('the room: the person speaks, the team answers through the model, a failure stays calm', async () => {
    const model = vi.fn(async (_p: string) => '**Good point.** What would make it obvious?')
    const t = make({ model })
    const f = t.post({ headline: 'Two ways', kind: 'fork', options: ['A', 'B'], facts: ['fact one'] })
    const v = await t.say(f.id, { text: 'I lean towards A', via: 'voice' })
    expect(v.lines.slice(-2).map((l) => [l.who, l.text, l.via])).toEqual([['you', 'I lean towards A', 'voice'], ['team', 'Good point. What would make it obvious?', undefined]])
    expect(model.mock.calls[0][0]).toContain('fact one')
    expect(model.mock.calls[0][0]).toContain('you: I lean towards A')
    const t2 = make({ model: async () => { throw new Error('quota') } })
    const g = t2.items()[0].talk!
    expect((await t2.say(g.id, { text: 'hello' })).lines.at(-1)?.text).toMatch(/didn't catch/)
    await expect(t2.say(g.id, { text: '  ' })).rejects.toThrow(/Say something/)
  })

  it('an agreement option sets the whitelisted setting and records the decision at once', async () => {
    const applied: string[] = []
    const { w, o } = writer()
    const t = make({ writer: o, applySetting: (k, v) => (applied.push(`${k}=${v}`), true), facts: async () => facts({ engines: { main: 'Claude', other: 'ChatGPT', outs: [T0 - DAY, T0 - 2 * DAY] } }) })
    const [a] = await t.scout()
    const v = await t.say(a.id, { option: 'ask' })
    expect(applied).toEqual(['relay.mode=ask'])
    expect(v.state).toBe('settled')
    expect(v.outcome?.choice).toMatchObject({ option: 'ask', setting: { key: 'relay.mode', value: 'ask' } })
    expect(v.outcome?.written).toEqual(expect.arrayContaining(['settings', 'decision log']))
    expect(w.decided).toHaveLength(1)
    expect(t.items()).toEqual([])
    await expect(t.say(a.id, { text: 'more' })).rejects.toThrow(/already settled/)
  })

  it('machines: no product setting, the choice becomes a rule weevboss follows', async () => {
    const { w, o } = writer()
    const seen = [T0 - 1000, T0 - 2000, T0 - 3000, T0 - DAY]
    const t = make({ writer: o, facts: async () => facts({ machines: { pc: 'laptop', server: 'box', seen } }) })
    const [a] = await t.scout()
    const v = await t.say(a.id, { option: 'server' })
    expect(w.rules).toEqual(['Heavy or long jobs run on box by default; laptop stays light.'])
    expect(v.outcome?.written).toContain("weevboss's notes")
  })

  it('settle keeps only what the person said; a first talk writes their answer to its purpose section', async () => {
    const { w, o } = writer()
    const extract = JSON.stringify({ summary: 'You want shops that open in a day.', decisions: [{ text: 'Shops open in one day', why: '' }, { text: 'Hire a sales team in Berlin', why: '' }], asks: ['Write the onboarding checklist'], purpose: [{ section: 'winning', text: '100 shops open in under a day' }] })
    const t = make({ writer: o, model: async (_p, schema) => (schema === SETTLE_SCHEMA ? extract : 'Nice. What else?'), facts: async () => facts({ noGoals: true, projects: [project()] }) })
    const made = await t.scout()
    const winning = made.find((x) => x.key === 'first:winning')!
    await t.say(winning.id, { text: 'In 90 days, 100 shops open in under a day, and shops open in one day without help.' })
    await t.say(winning.id, { text: 'Also write the onboarding checklist for them.' })
    const v = await t.settle(winning.id)
    expect(v.state).toBe('settled')
    expect(w.decided.map((d) => (d as string[])[1])).toEqual(['Shops open in one day'])
    expect(w.asks).toEqual([['Write the onboarding checklist', 'Also write the onboarding checklist for them.']])
    expect(w.threads).toEqual([['shop-app', 'Write the onboarding checklist', ['r50']]])
    expect(w.purposes).toEqual([['shop-app', 'winning', '100 shops open in under a day']])
    expect(v.outcome?.summary).toBe('You want shops that open in a day.')
    // The ending is one line, what was decided: no « here is what I wrote down ».
    expect(v.lines.at(-1)?.text).toBe('You want shops that open in a day.')
    // The model gone: the person's own words still fill the section.
    const { w: w2, o: o2 } = writer()
    const t2 = make({ file: path.join(dir, 'b.json'), writer: o2, model: async () => { throw new Error('down') }, facts: async () => facts({ noGoals: true }) })
    const never = (await t2.scout()).find((x) => x.key === 'first:never')!
    await t2.say(never.id, { text: 'Never again a launch without tests.' })
    await t2.settle(never.id)
    expect(w2.purposes).toEqual([[undefined, 'never', 'Never again a launch without tests.']])
  })

  it('an idea let go is dropped from the requests; do it now hands it to weevboss', async () => {
    const { w, o } = writer()
    const doNow = vi.fn()
    const old = T0 - 20 * DAY
    const t = make({ writer: o, doNow, facts: async () => facts({ asks: [ask({ id: 'r7', at: old, progressAt: old })] }) })
    const [i] = await t.scout()
    await t.say(i.id, { option: 'drop' })
    expect(w.dropped).toEqual(['r7'])
    const t2 = make({ file: path.join(dir, 'c.json'), writer: o, doNow, facts: async () => facts({ asks: [ask({ id: 'r8', at: old, progressAt: old })] }) })
    const [j] = await t2.scout()
    await t2.say(j.id, { option: 'now' })
    expect(doNow).toHaveBeenCalledWith('r8')
  })

  it('a next move gets its proposal from the model when first opened', async () => {
    const model = vi.fn(async () => 'Since gift cards exist, the logical next step is a gift page. Shall we?')
    const t = make({ model, facts: async () => facts({ projects: [project()], shipped: [{ key: 'r9', title: 'Gift cards', at: T0 - 3600_000, projectId: 'shop-app' }] }) })
    const [n] = await t.scout()
    t.markOpen(n.id)
    await vi.waitFor(() => expect(t.view(n.id)!.lines).toHaveLength(2))
    expect(t.view(n.id)!.lines[1].text).toMatch(/logical next step/)
    expect(t.view(n.id)!.opened).toBe(true)
    t.markOpen(n.id)
    expect(model).toHaveBeenCalledTimes(1)
  })

  it('review fixes: agents never carry a setting, a reworded topic is refused, one wrap-up only, nothing after it', async () => {
    const t = make({})
    expect(() => t.post({ headline: 'Keep things as they are?', kind: 'fork', options: [{ label: 'Keep', setting: { key: 'relay.mode', value: 'auto' } }] })).toThrow(/Not a setting/)
    const { w, o } = writer()
    let release: (s: string) => void = () => undefined
    const slow = new Promise<string>((r) => { release = r })
    const extract = JSON.stringify({ summary: 'ok', decisions: [{ text: 'Ship the gift page first', why: '' }], asks: [], purpose: [] })
    const t2 = make({ file: path.join(dir, 'r.json'), writer: o, model: async (_p, schema) => (schema === SETTLE_SCHEMA ? slow.then(() => extract) : 'Fine.') })
    const f = t2.post({ headline: 'Gift page or loyalty first?', kind: 'fork' })
    await t2.say(f.id, { text: 'Ship the gift page first.' })
    const a = t2.settle(f.id)
    const b = t2.settle(f.id)
    await expect(t2.say(f.id, { text: 'one more thing' })).rejects.toThrow(/already settled/)
    release('')
    await Promise.all([a, b])
    expect(w.decided).toHaveLength(1)
    expect(t2.view(f.id)!.lines.at(-1)?.who).toBe('team')
    const t3 = make({ file: path.join(dir, 's.json') })
    t3.post({ headline: 'Is the landing page the wrong fight this week?', kind: 'pushback' })
    expect(() => t3.post({ headline: 'The landing page: the wrong fight this week?', kind: 'pushback' }, 'night-lens')).toThrow(/already raised/)
  })

  it('a first talk answered with « I don\'t know » writes nothing; a model that found no answer writes nothing', async () => {
    const { w, o } = writer()
    const t = make({ writer: o, model: async () => { throw new Error('down') }, facts: async () => facts({ noGoals: true }) })
    const never = (await t.scout()).find((x) => x.key === 'first:never')!
    await t.say(never.id, { text: "I don't know, later" })
    await t.settle(never.id)
    expect(w.purposes).toEqual([])
    const { w: w2, o: o2 } = writer()
    const t2 = make({ file: path.join(dir, 'n.json'), writer: o2, model: async (_p, schema) => (schema === SETTLE_SCHEMA ? JSON.stringify({ summary: '', decisions: [], asks: [], purpose: [] }) : 'Ok.'), facts: async () => facts({ noGoals: true }) })
    const b = (await t2.scout()).find((x) => x.key === 'first:building')!
    await t2.say(b.id, { text: 'Hmm, let me think about it for a while first' })
    await t2.settle(b.id)
    expect(w2.purposes).toEqual([])
  })

  it('a talk set aside leaves and never comes back; a voice per role', async () => {
    const t = make({ voiceOf: (r) => `voice-${r}` })
    const f = t.post({ headline: 'A fork', kind: 'fork' })
    expect(t.view(f.id)?.voices).toEqual({ product: 'voice-product' })
    expect(t.aside(f.id)).toBe(true)
    expect(t.items()).toEqual([])
    expect(t.aside(f.id)).toBe(false)
  })
})

describe('grounding and parsing', () => {
  it('a claim the person said no to is never theirs', () => {
    expect(groundedIn('Ship the Android app', 'We should not ship the Android app. Let us focus on the web.')).toBe(0)
    expect(groundedIn('Focus on the web', 'We should not ship the Android app. Let us focus on the web.')).toBeGreaterThanOrEqual(0.5)
    expect(groundedIn('Never ship on Fridays', 'Never ship on Fridays again')).toBeGreaterThanOrEqual(0.5)
  })
  it('a claim counts only when the person said its words', () => {
    expect(groundedIn('Shops open in one day', 'I want shops to open in one day')).toBeGreaterThanOrEqual(0.5)
    expect(groundedIn('Hire a sales team in Berlin', 'I want shops to open in one day')).toBeLessThan(0.5)
  })
  it('reads a model answer wrapped in prose, drops bad sections', () => {
    expect(parseExtract('Here: {"summary":"s","decisions":[{"text":"d"}],"asks":["a",""],"purpose":[{"section":"bogus","text":"x"},{"section":"never","text":"y"}]}')).toEqual({ summary: 's', decisions: [{ text: 'd', why: '' }], asks: ['a'], purpose: [{ section: 'never', text: 'y' }] })
    expect(parseExtract('nope').decisions).toEqual([])
  })
})

describe('routes', () => {
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-r-'))
    now = T0
  })
  const call = async (routes: ReturnType<typeof talksRoutes>, method: string, url: string) => {
    const u = new URL(url, 'http://x')
    const r = routes.find(([m, re]) => m === method && re.test(u.pathname))!
    const params = r[1].exec(u.pathname)!.slice(1)
    await r[2]({ headers: {}, socket: {} } as unknown as http.IncomingMessage, {} as http.ServerResponse, u, params)
  }
  it('a word or a wrap-up speaks for the person: refused to a script, open to the app', async () => {
    const t = make({ model: async () => 'ok?' })
    const f = t.post({ headline: 'A fork', kind: 'fork' })
    let speaks = false
    const got: { status?: number; body?: any } = {}
    const routes = talksRoutes(t, (_res, status, b) => void ((got.status = status), (got.body = b)), async () => ({ text: 'hi' }), { speaksForUser: () => speaks, projects: () => [], from: () => 'weevboss' })
    await call(routes, 'POST', `/api/talks/${f.id}/say`)
    expect(got.status).toBe(403)
    await call(routes, 'POST', `/api/talks/${f.id}/settle`)
    expect(got.status).toBe(403)
    await call(routes, 'POST', `/api/talks/${f.id}/act`)
    expect(got.status).toBe(403)
    await call(routes, 'POST', `/api/talks/${f.id}/open`)
    expect(got.status).toBe(200)
    speaks = true
    await call(routes, 'POST', `/api/talks/${f.id}/say`)
    expect(got.status).toBe(200)
    expect(got.body.lines.at(-1).text).toBe('Ok?')
    await call(routes, 'GET', '/api/talks/nope')
    expect(got.status).toBe(404)
    // The command's door: this machine only (a request without the local token is refused).
    await call(routes, 'POST', '/api/talks/post')
    expect(got.status).toBe(403)
  })
})

describe('For you', () => {
  it('a talk not opened yet leads the stream (after alerts), and a dismissed card sets the talk aside', () => {
    const items = arrange([
      { id: 'a', kind: 'session', tone: 'result', at: T0, who: 'session', text: 'x' },
      { id: 'talk:t1', kind: 'talk', tone: 'neutral', at: T0 - 3 * 3600_000, who: 'weevboss', text: 'y', live: true },
      { id: 'alert:x', kind: 'alert', tone: 'alert', at: T0 - 5, who: 'weevils', text: 'z', live: true },
    ], T0)
    expect(items.map((i) => i.id)).toEqual(['alert:x', 'talk:t1', 'a'])
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-fy-'))
    now = T0
    const talks = make()
    const f = talks.post({ headline: 'A fork', kind: 'fork' })
    const snap = { sessions: [], projects: [], machines: [], optimizers: [] } as unknown as Snapshot
    const host = { snapshot: () => snap, bump: vi.fn(), detailAny: async () => undefined, send: vi.fn(), sendMain: vi.fn(), resume: vi.fn(), close: vi.fn(), question: vi.fn(), orchestratorId: null }
    const fy = new ForYou(host as never, { file: path.join(dir, 'foryou.json'), now: () => now, machineId: 'test', later: () => undefined, talks: () => talks.items(), talkAside: (id) => void talks.aside(id) })
    const feed = fy.feed(now, 'en')
    expect(feed.items[0]).toMatchObject({ id: `talk:${f.id}`, kind: 'talk', talk: { headline: 'A fork' } })
    // Opened, it waits on nobody: a newer post comes first, the talk keeps its place in time.
    talks.markOpen(f.id)
    now += 60_000
    fy.post('A newer result', undefined, 'agent', undefined, 'Newer')
    expect(fy.feed(now, 'en').items.map((i) => i.kind)).toEqual(['boss', 'talk'])
    expect(fy.dismiss(`talk:${f.id}`)).toBe(true)
    expect(talks.items()).toEqual([])
    expect(fy.feed(now, 'en').items.some((i) => i.kind === 'talk')).toBe(false)
  })
})

describe('facts', () => {
  it('reads “Winning looks like” from PURPOSE.md, and a short excerpt for the room', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-repo-'))
    fs.mkdirSync(path.join(repo, 'docs', 'project'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'docs', 'project', 'PURPOSE.md'), '# Purpose\n\nA shop builder.\n\n## Winning looks like (by 2027-03-01)\n\n- 100 paying shops\n<!-- note -->\n\n## Never\n\n- ads\n')
    expect(purposeWinning(repo)).toBe('100 paying shops')
    expect(purposeWinning(path.join(repo, 'nope'))).toBeUndefined()
    expect(docsExcerpt(repo)).toContain('A shop builder.')
  })
  it('gathers projects, goals, spend shares and shipped work from the live state, nothing guessed', async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-git-'))
    fs.mkdirSync(path.join(repo, '.git'))
    const s = (id: string, projectId: string, at: number, extra: Partial<Session> = {}) => ({ id, projectId, lastActivityAt: at, status: 'idle', machineId: 'm1', ...extra }) as unknown as Session
    const snap = {
      projects: [{ id: 'shop-app', name: 'shop-app', repos: ['shop-app'], kind: 'repo', where: {}, lastActivityAt: T0 }, { id: 'old', name: 'old', repos: ['old'], kind: 'repo', where: {}, lastActivityAt: T0 }],
      sessions: [s('s1', 'shop-app', T0 - 3600_000), s('probe', 'old', T0)],
      machines: [{ id: 'm1', name: 'm1', online: true }], connectedEngines: ['claude', 'codex'], relay: { mode: 'auto', limit: { kind: 'limit', since: T0, until: null } },
    } as unknown as Snapshot
    const observed: unknown[] = []
    const asks = [
      { id: 'r1', text: 'Gift cards', title: 'Gift cards', quote: 'q', src: '', from: 'user', at: T0 - DAY, kind: 'task', status: 'done', closedAt: T0 - 3600_000, progressAt: T0, goal: 'grow', dispatches: [{ session: 's1', at: T0, evidence: 'abc1234' }] },
      { id: 'r2', text: 'Logo', quote: 'q', src: '', from: 'user', at: T0 - DAY, kind: 'task', status: 'done', closedAt: T0 - 3600_000, progressAt: T0, dispatches: [{ session: 's1', at: T0 }] },
    ]
    const f = await gatherFacts({
      now: () => T0, snapshot: () => snap, eligible: (x) => x.id !== 'probe',
      ledger: () => ({ asks: () => asks as never, goals: () => [{ id: 'grow', title: '100 paying shops', status: 'active', at: 0 }] }),
      repoDir: (r) => (r === 'shop-app' ? repo : '/nowhere'), autos: () => [{ id: 'a', title: 'Night', runs: [{ at: T0 - DAY, ok: false }, { at: T0 - 9 * DAY, ok: false }] }],
      mails: () => [], landed: () => [], spend: () => [{ at: T0 - DAY, sid: 's1', cost: 3 }, { at: T0 - DAY, sid: 'other', cost: 1 }],
      machines: async () => [], talks: { observe: (o) => void observed.push(o), observed: () => ({ outs: [T0], machines: [] }) },
      git: async (_dir, args) => (args.includes('--since=7.days') ? '7\n' : '120\n'),
    })
    expect(f.projects).toEqual([{ id: 'shop-app', name: 'shop-app', lastActivityAt: T0 - 3600_000, commits7: 7, commitsTotal: 120, goal: '100 paying shops', done7: 2, spendShare: 75 }])
    expect(f.noGoals).toBe(false)
    expect(f.shipped).toEqual([{ key: 'r1', title: 'Gift cards', at: T0 - 3600_000, projectId: 'shop-app' }])
    expect(f.autos).toEqual([{ id: 'a', title: 'Night', fails7: 1 }])
    expect(f.engines).toMatchObject({ main: 'Claude', other: 'ChatGPT', outs: [T0], mode: 'auto' })
    expect(observed).toContainEqual({ engineOut: true })
  })
})

describe('outcomes through the documentation protocol', () => {
  it('decisions and purpose go to the docs; a refusal there falls back to the ledger', async () => {
    const calls: unknown[] = []
    const docs = {
      decide: async (p: string, d: { title: string }) => (calls.push(['decide', p, d.title]), { id: 'D-3', file: 'docs/project/DECISIONS.md', committed: true }),
      purpose: async (p: string, s: string) => { if (p === 'bare') throw new Error('no protocol in that repo'); calls.push(['purpose', p, s]); return { file: 'docs/project/PURPOSE.md', committed: true } },
      thread: async (p: string, t: { title: string }) => (calls.push(['thread', p, t.title]), { id: 'T-2', file: 'docs/project/THREADS.md', committed: false }),
    }
    const remembered: string[] = []
    const ledger = { remember: (_k: string, text: string) => (remembered.push(text), { id: 'k1' }), decide: () => undefined } as never
    const o = outcomeWriter({ ledger: () => ledger, docs: async () => docs })
    expect(await o.decide('shop-app', { title: 'Gift page first', why: 'w', from: 'talk t1' })).toEqual({ ref: 'D-3', to: 'docs' })
    expect(await o.purpose('shop-app', 'winning', '100 shops', 'talk t1')).toEqual({ to: 'docs' })
    expect(await o.purpose('bare', 'never', 'no launch without tests', 'talk t1')).toEqual({ ref: 'k1', to: 'ledger' })
    expect(remembered).toEqual(['bare · never: no launch without tests'])
    expect(await o.thread('shop-app', { title: 'Checklist', next: 'n', requests: ['r50'] })).toEqual({ ref: 'T-2' })
    expect(await o.thread(undefined, { title: 'Checklist', next: 'n' })).toBeNull()
    expect(calls).toEqual([['decide', 'shop-app', 'Gift page first'], ['purpose', 'shop-app', 'winning'], ['thread', 'shop-app', 'Checklist']])
  })
})

describe('the room behaves like a partner, not an interviewer', () => {
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-'))
    now = T0
  })

  it('a line is said without a greeting or a name, in three sentences at most, with one question at most', () => {
    expect(spokenLine('Hey Sam, the bench is frozen. Want me to check?')).toBe('The bench is frozen. Want me to check?')
    expect(spokenLine('Hi! Salut Sam — on y va.')).toBe('On y va.')
    expect(spokenLine('One. Two? Three? Four. Five.')).toBe('One. Two? Four.')
    expect(spokenLine('**Fine**, "done".')).toBe('Fine, "done".')
  })

  it('reads a structured answer, or plain words as the line', () => {
    expect(parseReply('{"line":"Run it.","action":"Run the Mac CI on main now","go":false,"exit":"none","session":""}')).toMatchObject({ line: 'Run it.', action: 'Run the Mac CI on main now', go: false, exit: 'none' })
    expect(parseReply('Just words?')).toEqual({ line: 'Just words?', action: '', go: false, exit: 'none', session: '' })
    expect(parseReply('{"line":"x","action":"","go":"yes","exit":"weird","session":""}')).toMatchObject({ go: false, exit: 'none' })
  })

  it('proposes an action, and a yes sends it to weevboss: a request, the talk settled, the room filled', async () => {
    const sent: { said: string; brief: string }[] = []
    const prompts: string[] = []
    let answer = { line: 'Hey Sam, billing is fixed, so the bench can run again. Shall I start it?', action: 'Run the Mac CI on main now', go: false, exit: 'none', session: '' }
    const t = make({
      model: async (p) => (prompts.push(p), JSON.stringify(answer)),
      context: () => ({ text: '## What weevboss knows on this\n- (fact) The GitHub billing was fixed on 6 December', sessions: [], live: false }),
      act: async (said, brief) => void sent.push({ said, brief }),
    })
    const f = t.post({ headline: 'Every Mac fix is untested on a real Mac', kind: 'pushback', facts: ['Mac CI is frozen by billing'] })
    const v1 = await t.say(f.id, { text: 'no we fixed the billing with gh' })
    expect(v1.lines.at(-1)!.text).toBe('Billing is fixed, so the bench can run again. Shall I start it?')
    expect(v1.exits).toEqual({ action: 'Run the Mac CI on main now' })
    expect(prompts[0]).toContain('The GitHub billing was fixed on 6 December')
    expect(prompts[0]).not.toMatch(/end with one question/i)
    answer = { line: 'On it.', action: 'Run the Mac CI on main now', go: true, exit: 'none', session: '' }
    const v2 = await t.say(f.id, { text: 'yup lets work' })
    expect(sent).toHaveLength(1)
    expect(sent[0].said).toBe('Run the Mac CI on main now')
    expect(sent[0].brief).toContain('yup lets work')
    expect(v2.state).toBe('settled')
    expect(v2.outcome).toMatchObject({ sent: 'Run the Mac CI on main now', asks: [{ text: 'Run the Mac CI on main now' }] })
    expect(v2.exits).toBeUndefined()
    await expect(t.say(f.id, { text: 'more' })).rejects.toThrow(/already settled/)
  })

  it('an agent’s option is an action; the talk can go to a session or to weevboss', async () => {
    const sent: string[] = []
    const t = make({
      act: async (said) => void sent.push(said),
      model: async () => JSON.stringify({ line: 'The session on the Mac work is already on it.', action: '', go: false, exit: 'session', session: 'abc123' }),
      context: () => ({ text: '- abc123def: Mac install — working', sessions: [{ id: 'abc123def', name: 'Mac install' }], live: true }),
    })
    const p = t.post({ headline: '175 open requests', kind: 'pushback', options: ['Review the stale ones together', 'Archive everything old'], facts: ['175 open'] })
    const v = await t.say(p.id, { text: '', option: 'o2' })
    expect(sent).toEqual(['Archive everything old'])
    expect(v.outcome?.sent).toBe('Archive everything old')
    now += TALK_FADE_MS + 1
    const q = t.post({ headline: 'Mac install keeps failing', kind: 'plain', facts: ['f'] })
    const w = await t.say(q.id, { text: 'where are we on this' })
    expect(w.exits).toEqual({ session: { id: 'abc123def', name: 'Mac install' } })
    const b = await t.act(q.id, { to: 'boss' })
    expect(sent.at(-1)).toMatch(/continue the talk/i)
    expect(b.outcome).toMatchObject({ boss: true, written: ['weevboss'] })
  })

  it('never invents a session, and offers weevboss when the talk goes round without an action', async () => {
    const t = make({ model: async () => JSON.stringify({ line: 'Hmm.', action: '', go: false, exit: 'session', session: 'zzz999' }), context: () => ({ text: '', sessions: [], live: false }) })
    const f = t.post({ headline: 'Something vague', kind: 'fork' })
    await t.say(f.id, { text: 'one' })
    await t.say(f.id, { text: 'two' })
    expect((await t.say(f.id, { text: 'three' })).exits).toEqual({ boss: true })
  })

  it('the context is short, from live state, cached a few minutes', async () => {
    const topics: string[] = []
    const t = make({ model: async () => '{"line":"Ok.","action":"","go":false,"exit":"none","session":""}', context: ({ topic, heard }) => (topics.push(`${heard ?? ''}|${topic}`), { text: 'ctx', sessions: [], live: false }) })
    const f = t.post({ headline: 'A fork', kind: 'fork' })
    // Each answer searches what the person just said (« what are the onboarding requests? » brings those requests).
    await t.say(f.id, { text: 'what are the onboarding requests' })
    expect(topics.some((x) => x.startsWith('what are the onboarding requests|A fork'))).toBe(true)
    // The ways out and the fresh check read the talk's own context, kept a few minutes.
    const n = topics.length
    await t.recheck()
    expect(topics.length).toBe(n)
    now += 6 * 60_000
    await t.recheck()
    expect(topics.length).toBe(n + 1)
    const c = talkContext({
      topic: 'mac ci billing', now: T0, docs: '### Status\nMac CI back on',
      search: () => ({ knowledge: [{ kind: 'fact', text: 'Billing fixed' }], asks: [{ id: 'r1', status: 'open', text: 'Test on a real Mac', progressAt: T0 - 3_600_000 }], log: [{ role: 'user', text: 'we fixed billing', at: T0 - 60_000 }] }),
      recent: [{ role: 'weevboss', text: 'x'.repeat(900), at: T0 }],
      sessions: [{ id: 's1', name: 'Mac install', state: 'working', lastAt: T0 - 120_000 }],
    })
    expect(c.text).toContain('Billing fixed')
    expect(c.text).toContain('r1 [open, moved 1 h ago] Test on a real Mac')
    expect(c.text).toContain('s1: Mac install — working')
    expect(c.live).toBe(true)
    expect(talkContext({ topic: 'x', now: T0, docs: 'd', sessions: [{ id: 's2', name: 'Old', state: 'idle', lastAt: T0 - 86_400_000 }] }).live).toBe(false)
    expect(talkContext({ topic: 'x', now: T0, docs: '', sessions: [{ id: 's3', name: 'Mac CI', state: 'working', lastAt: T0, since: T0 - 27 * 60_000 }] }).text).toContain('s3: Mac CI — working for 27 min')
    // A busy project: the session already on the topic is in the digest, even behind a dozen more recent ones.
    const busy = Array.from({ length: 12 }, (_, k) => ({ id: `b${k}`, name: `Other work ${k}`, state: 'working', lastAt: T0 - k * 1000 }))
    const onIt = talkContext({ topic: 'Every Mac fix we shipped is still untested on a real Mac', now: T0, docs: '', sessions: [...busy, { id: 'mac1', name: 'Mac install testing on CI', state: 'working', lastAt: T0 - 600_000, last: 'fixes Intel startup' }] })
    expect(onIt.sessions[0]).toEqual({ id: 'mac1', name: 'Mac install testing on CI' })
    expect(onIt.text).toContain('mac1: Mac install testing on CI — working, 10 min ago · fixes Intel startup')
    expect(c.text.length).toBeLessThan(5300)
    expect(c.sessions).toEqual([{ id: 's1', name: 'Mac install' }])
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-'))
    fs.mkdirSync(path.join(repo, 'docs', 'project'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'docs', 'project', 'STATUS.md'), '# Status\nShipping.')
    fs.writeFileSync(path.join(repo, 'docs', 'project', 'DECISIONS.md'), 'old '.repeat(400) + 'D-9 newest')
    const d = docsDigest(repo)
    expect(d).toContain('Shipping.')
    expect(d).toContain('D-9 newest')
    expect(d.length).toBeLessThan(1900)
  })

  it('a pushback names what it pushes back on, or states no stance', () => {
    const t = make({})
    const a = t.post({ headline: 'Not proven yet', kind: 'pushback', against: '  You said the Mac install is **ready**.  ', facts: ['f'] })
    expect(t.card(a).against).toBe('You said the Mac install is ready.')
    now += 1
    const b = t.post({ headline: 'Something else entirely', kind: 'fork', against: 'Ignored on a fork', facts: ['f'] })
    expect(t.card(b).against).toBeUndefined()
  })
})

describe('fresh: a talk is re-read against live state before it shows', () => {
  let now = T0
  let dir = ''
  beforeEach(() => { now = T0; dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-fresh-')); setLang('en') })
  const make = (d: Partial<ConstructorParameters<typeof Talks>[0]>) => new Talks({ file: path.join(dir, 'talks.json'), now: () => now, ...d })
  const mac = { text: '## Sessions on this project\n- 491d95aa: Mac install testing on CI — working for 27 min, 1 min ago', sessions: [{ id: '491d95aa-39e4', name: 'Mac install testing on CI' }], live: true }

  it('a subject someone is already on is not raised: the answer says who has it', async () => {
    const schemas: unknown[] = []
    const t = make({ context: () => mac, model: async (_p, schema) => (schemas.push(schema), JSON.stringify({ handled: true, line: 'A session has been running the full Mac install on cloud Macs for 27 min.', session: '491d95aa' })) })
    await expect(t.bring({ headline: 'Every Mac fix is untested on a real Mac', kind: 'pushback', facts: ['Mac CI frozen'] })).rejects.toThrow(/Already in hand.*cloud Macs.*Mac install testing on CI/)
    expect(schemas).toEqual([HANDLED_SCHEMA])
    expect(t.open()).toHaveLength(0)
  })

  it('nothing moving on the project: no model read, the talk comes', async () => {
    let asked = 0
    const t = make({ context: () => ({ ...mac, live: false }), model: async () => (asked++, '{}') })
    const made = await t.bring({ headline: 'Every Mac fix is untested on a real Mac', kind: 'pushback', facts: ['Mac CI frozen'] })
    expect(made.state).toBe('open')
    expect(asked).toBe(0)
  })

  it('an open card whose subject got taken says so, offers the session, and leaves soon when never opened', async () => {
    let handled = false
    let reads = 0
    let ctx = { ...mac, live: false }
    const t = make({ context: () => ctx, model: async () => (reads++, JSON.stringify(handled ? { handled: true, line: 'Hey, a session is running the full Mac install for 27 min.', session: '491d95aa' } : { handled: false, line: '', session: '' })) })
    const f = await t.bring({ headline: 'Every Mac fix is untested on a real Mac', kind: 'pushback', facts: ['Mac CI frozen'] })
    expect(reads).toBe(0)
    // The Mac session starts: the next read (a few minutes on) sees it.
    ctx = mac
    handled = true
    now += CHECK_MS
    t.items()
    await t.recheck()
    const card = t.card(t.open()[0])
    expect(card.handled).toMatchObject({ line: 'A session is running the full Mac install for 27 min.', session: { id: '491d95aa-39e4', name: 'Mac install testing on CI' } })
    expect(card.fadesAt).toBe(now + HANDLED_FADE_MS)
    expect(t.view(f.id)!.exits).toEqual({ session: { id: '491d95aa-39e4', name: 'Mac install testing on CI' } })
    // Same live state: no new read, however often the stream is built.
    now += CHECK_MS
    await t.recheck()
    expect(reads).toBe(1)
    // Its subject done and gone from the state: the note goes too.
    ctx = { ...mac, live: false, text: 'nothing moves' }
    now += CHECK_MS
    await t.recheck()
    expect(t.card(t.open()[0]).handled).toBeUndefined()
    // Gone from the stream once the note had its hours.
    ctx = mac
    now += CHECK_MS
    await t.recheck()
    now += HANDLED_FADE_MS + 1
    expect(t.items()).toHaveLength(0)
  })

  it('the clock alone never triggers a new read', () => {
    expect(steady('- s1: Mac CI — working for 27 min, 1 min ago · runs tests\n- r1 [open, moved 2 h ago] Test it'))
      .toBe(steady('- s1: Mac CI — working for 41 min, 3 min ago · fixes Intel\n- r1 [open, moved 3 h ago] Test it'))
    expect(steady('- s1: Mac CI — working, 1 min ago')).not.toBe(steady('- s1: Mac CI — idle, 1 min ago'))
  })

  it('requests in the context say whose words and when; a proposed action a session already covers is not offered', async () => {
    const c = talkContext({ topic: 'onboarding', now: T0, docs: '', search: () => ({ knowledge: [], asks: [{ id: 'r994', status: 'open', text: 'Onboarding is choppy on a Mac', from: 'user', at: new Date('2026-12-05T18:00:00Z').getTime() }], log: [] }) })
    expect(c.text).toContain('r994 [open] the person’s own request, 5 Dec: Onboarding is choppy on a Mac')
    const prompts: string[] = []
    const t = make({
      context: () => mac,
      model: async (p, schema) => {
        prompts.push(p)
        if (schema === HANDLED_SCHEMA) return JSON.stringify({ handled: true, line: 'The Mac install session already tests fresh installs, for 40 min now.', session: '491d95aa' })
        return JSON.stringify({ line: 'Your 5 requests from 5 Dec could be closed after a fresh install test.', action: 'Test the onboarding requests on a fresh install', go: false, exit: 'none', session: '' })
      },
    })
    const f = t.post({ headline: 'Clear stale backlog is done', kind: 'fork', facts: ['f'] })
    const v = await t.say(f.id, { text: 'what does it mean' })
    expect(prompts[0]).toMatch(/never "our list"/)
    expect(v.lines.slice(-2).map((l) => l.text)).toEqual(['Your 5 requests from 5 Dec could be closed after a fresh install test.', 'The Mac install session already tests fresh installs, for 40 min now.'])
    expect(v.exits).toEqual({ session: { id: '491d95aa-39e4', name: 'Mac install testing on CI' } })
  })

  it('a model that does not answer never blocks a talk', async () => {
    const t = make({ context: () => mac, model: async () => { throw new Error('quota') } })
    expect((await t.bring({ headline: 'Every Mac fix is untested on a real Mac', kind: 'pushback', facts: ['f'] })).state).toBe('open')
  })
})

describe('a CEO who did the homework', () => {
  let now = T0
  let dir = ''
  beforeEach(() => { now = T0; dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-ceo-')); setLang('en') })
  const good = { position: true, headline: 'The Mac install is the one thing between us and new users', facts: ['3 of your 5 onboarding requests from 5 Dec are still open.', 'The Mac CI run fails 2 of 20 install checks on cloud Macs.'], recommendation: "I'd put the next 48 hours on Mac and pause new UI work.", question: 'Agree?', action: 'Put the next 48 hours on the Mac install', options: [] }
  const run = async (answer: object) => {
    const prompts: string[] = []
    const t = new Talks({ file: path.join(dir, `t${Math.random()}.json`), now: () => now, model: async (p, schema) => (prompts.push(p), schema === POSITION_SCHEMA ? JSON.stringify(answer) : '{}'),
      context: () => ({ text: '## Goals and their open requests\n- public-onboarding: one public link to a working weevboss — 11 open of 139', sessions: [], live: false }),
      facts: async () => facts({ projects: [project({ goal: 'No date set by the owner yet. The goals they gave weevboss: open source', lastActivityAt: now, commits7: 162, done7: 49 })] }) })
    return { made: await t.scout(true), prompts, t }
  }

  it('a position, its facts, a recommendation and one closed question, from live state', async () => {
    const { made, prompts, t } = await run(good)
    const b = made.find((x) => x.kind === 'briefing')!
    expect(b.headline).toBe('The Mac install is the one thing between us and new users')
    expect(b.dek).toBe("I'd put the next 48 hours on Mac and pause new UI work.")
    expect(b.lines.map((l) => l.text)).toEqual([...good.facts, good.recommendation, 'Agree?'])
    expect(b.figures).toBeUndefined()
    expect(prompts[0]).toContain('11 open of 139')
    expect(t.view(b.id)!.exits).toEqual({ action: 'Put the next 48 hours on the Mac install' })
  })

  it('no real position, a placeholder, a cut sentence or the person in the third person: no card at all', async () => {
    for (const bad of [
      { ...good, position: false },
      { ...good, facts: ['The goal you set: No date set by the owner yet.', 'x is 3.'] },
      { ...good, headline: 'Anyone goes from one public li…' },
      { ...good, facts: ['The goals they gave weevboss are open.', 'Two of them moved.'] },
      { ...good, question: 'What do you think decides the next stretch' },
      { ...good, facts: ['Only one fact.'] },
      { ...good, facts: ['About thirty onboarding requests wait.', '11 are open.'] },
    ]) {
      const { made } = await run(bad)
      expect(made.some((x) => x.kind === 'briefing')).toBe(false)
    }
  })

  it('reads an answer strictly', () => {
    expect(parsePosition('nope').position).toBe(false)
    expect(positionOk(parsePosition(JSON.stringify(good)))).toBe(true)
  })
})
