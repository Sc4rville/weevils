// What the person really looks at in For you (server/foryou-looks.ts): only their own signed-in browser leaves a
// trace, the file is private and bounded, and `weevils looks` counts what it says.
import fs from 'node:fs'
import type http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bossDoor } from './boss-door.ts'
import { foryouRoutes } from './foryou.ts'
import { DAY_LINES, KEEP_BYTES, KEEP_MS, Looks, MAX_BYTES, MAX_CARDS, MAX_TAPS, cleanBatch, looksRoute, readLooks, renderLooks, summarize, type LookLine } from './foryou-looks.ts'
import W from './i18n/foryou-looks.ts'
import { talksRoutes } from './talks.ts'
import { LOCAL } from '../test/local-token.ts'

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const HEADLESS = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36'
const T0 = Date.UTC(2026, 11, 1, 9)
const DAY = 86_400_000

/** The callers: the person's phone through the proxy, a capture's short sign-in, an automated browser with the
 *  person's own cookie, an agent or a script on this machine (the local token, no cookie). */
const req = (headers: Record<string, string>, remoteAddress = '127.0.0.1') =>
  ({ socket: { remoteAddress }, url: '/api/foryou/looks', method: 'POST', headers: { host: '127.0.0.1:4179', ...headers } }) as unknown as http.IncomingMessage
const phone = req({ host: 'weevils.example.com', 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https', cookie: 'wv=good', 'user-agent': SAFARI })
const capture = req({ cookie: 'wv=capture', 'user-agent': HEADLESS })
const automatedPhone = req({ host: 'weevils.example.com', 'x-forwarded-for': '203.0.113.7', cookie: 'wv=good', 'user-agent': SAFARI, 'x-weevils-automated': '1' })
const agent = req({ ...LOCAL, 'user-agent': 'curl/8.5.0' })
/** The door weevilsd builds (index.ts): only a cookie from the access code counts, never a capture's (hasRealDevice). */
const door = bossDoor({ hasDevice: (r) => /(?:^|;\s*)wv=good/.test(String(r.headers.cookie ?? '')), isBossTarget: () => false, sourceAuthor: () => undefined, refusal: () => 'no', allowLocal: () => false })

const batch = (over: Record<string, unknown> = {}) => ({
  s: 'sit1', at: T0, dev: 'phone', n: 3,
  cards: [{ id: 'post-a', kind: 'session', tone: 'result', format: 'note', rank: 0, ms: 4200 }],
  taps: [{ id: 'post-a', on: 'open', at: T0 + 1000 }],
  ...over,
})

let dir = ''
beforeEach(() => { dir = fs.mkdtempSync(path.join(process.env.HOME ?? os.tmpdir(), 'looks-')) })
afterEach(() => {
  delete process.env.WEEVILS_LOOKS
  fs.rmSync(dir, { recursive: true, force: true })
})

/** One POST through the route. */
const post = (route: ReturnType<typeof looksRoute>, r: http.IncomingMessage) => route(r, {} as http.ServerResponse, new URL('http://x/api/foryou/looks'), [])

describe('who leaves a trace', () => {
  it('only the person\'s own signed-in browser writes; a capture, an automated browser, an agent get the same answer and nothing is written', async () => {
    const looks = new Looks(dir, () => T0)
    const answers: unknown[] = []
    const route = looksRoute((_res, _s, b) => void answers.push(b), async () => batch(), (r) => door.speaksForUser(r), () => looks)
    for (const r of [capture, automatedPhone, agent]) await post(route, r)
    expect(fs.existsSync(looks.file)).toBe(false)
    await post(route, phone)
    expect(answers).toEqual([{ ok: true }, { ok: true }, { ok: true }, { ok: true }])
    expect(readLooks(looks.file, 0)).toHaveLength(1)
  })

  it('WEEVILS_LOOKS=0: everyone is told it is off, nothing is written', async () => {
    process.env.WEEVILS_LOOKS = '0'
    const looks = new Looks(dir, () => T0)
    const answers: unknown[] = []
    const route = looksRoute((_res, _s, b) => void answers.push(b), async () => batch(), () => true, () => looks)
    await post(route, phone)
    expect(answers).toEqual([{ ok: true, off: true }])
    expect(fs.existsSync(looks.file)).toBe(false)
  })

  it('For you\'s routes carry it, with the same person test as « seen »', async () => {
    const person = vi.fn(() => false)
    const routes = foryouRoutes({} as never, () => undefined, async () => batch(), { person })
    const [, , h] = routes.find(([m, re]) => m === 'POST' && re.test('/api/foryou/looks'))!
    await h(capture, {} as never, new URL('http://x/api/foryou/looks'), [])
    expect(person).toHaveBeenCalledWith(capture)
  })

  it('a capture, an automated browser or an agent never marks a post seen, nor a talk seen', async () => {
    const seen = vi.fn()
    const fy = { seen } as never
    const routes = foryouRoutes(fy, () => undefined, async () => ({ ids: ['post-a'] }), { person: (r) => door.speaksForUser(r) })
    const [, , mark] = routes.find(([m, re]) => m === 'POST' && re.test('/api/foryou/seen'))!
    for (const r of [capture, automatedPhone, agent]) await mark(r, {} as never, new URL('http://x/api/foryou/seen'), [])
    expect(seen).not.toHaveBeenCalled()
    await mark(phone, {} as never, new URL('http://x/api/foryou/seen'), [])
    expect(seen).toHaveBeenCalledTimes(1)

    const opened: unknown[] = []
    const talks = { has: () => true, seen: (_id: string, o: unknown) => { opened.push(o); return null } } as never
    const tr = talksRoutes(talks, () => undefined, async () => ({}), { speaksForUser: (r) => door.speaksForUser(r), projects: () => [], from: () => undefined })
    const [, , open] = tr.find(([m, re]) => m === 'POST' && re.test('/api/talks/t1/open'))!
    for (const r of [capture, automatedPhone, agent, phone]) await open(r, {} as never, new URL('http://x/api/talks/t1/open'), ['t1'])
    expect(opened).toEqual([{ person: false }, { person: false }, { person: false }, { person: true }])
  })
})

describe('what is kept', () => {
  it('ids and kinds only: words, unknown fields and bad values are dropped; capped per request', () => {
    const line = cleanBatch({
      ...batch(),
      text: 'the post said this',
      cards: [
        { id: 'post-a', kind: 'session', tone: 'result', title: 'Shop app is live', text: 'words', rank: 2, ms: 1500, pic: true },
        { id: 'has space', kind: 'session', tone: 'result', rank: 0, ms: 1 },
        { id: 'post-b', kind: 'Not A Word!', tone: 7, rank: -4, ms: 1e12 },
        ...Array.from({ length: MAX_CARDS + 10 }, (_, i) => ({ id: `c${i}`, kind: 'boss', tone: 'neutral', rank: i, ms: 0 })),
      ],
      taps: [{ id: 'post-a', on: 'nowhere', at: T0 }, ...Array.from({ length: MAX_TAPS + 10 }, () => ({ id: 'post-a', on: 'link', at: 1 }))],
    }, T0)!
    expect(JSON.stringify(line)).not.toMatch(/said this|live|words/)
    expect(line.cards[0]).toEqual({ id: 'post-a', kind: 'session', tone: 'result', pic: true, rank: 2, ms: 1500 })
    expect(line.cards[1]).toEqual({ id: 'post-b', kind: 'unknown', tone: 'neutral', rank: 0, ms: 3600_000 })
    expect(line.cards.length).toBeLessThanOrEqual(MAX_CARDS)
    expect(line.taps).toHaveLength(MAX_TAPS - 1)
    // A device clock days away: the tap is dated when it arrived.
    expect(line.taps[0].at).toBe(T0)
    expect(cleanBatch({ s: 'sit1', cards: [], taps: [] }, T0)).toBeNull()
    expect(cleanBatch({ s: 'a'.repeat(41), cards: batch().cards, taps: [] }, T0)).toBeNull()
  })

  it('one private file (0600), lines of JSON, a day\'s share at most', () => {
    let now = T0
    const looks = new Looks(dir, () => now)
    for (let i = 0; i < DAY_LINES + 5; i++) looks.add(batch({ s: `s${i}` }))
    expect(fs.statSync(looks.file).mode & 0o777).toBe(0o600)
    expect(readLooks(looks.file, 0)).toHaveLength(DAY_LINES)
    now += DAY
    expect(looks.add(batch())).toBe(true)
  })

  it('lines older than 60 days leave on a new day, and past a few megabytes the oldest go', () => {
    let now = T0
    const looks = new Looks(dir, () => now)
    looks.add(batch({ s: 'old' }))
    now += KEEP_MS + DAY
    looks.add(batch({ s: 'new' }))
    expect(readLooks(looks.file, 0).map((l) => l.s)).toEqual(['new'])

    const big = (i: number) => batch({ s: `b${i}`, cards: Array.from({ length: MAX_CARDS }, (_, k) => ({ id: `card-${k}-${'x'.repeat(60)}`, kind: 'session', tone: 'result', rank: k, ms: 1000 })) })
    let i = 0
    while (fs.statSync(looks.file).size < MAX_BYTES - 50_000) {
      if (!looks.add(big(i++))) now += DAY
    }
    for (let k = 0; k < 20; k++) if (!looks.add(big(i++))) { now += DAY; looks.add(big(i++)) }
    const size = fs.statSync(looks.file).size
    expect(size).toBeLessThanOrEqual(MAX_BYTES)
    const kept = readLooks(looks.file, 0)
    expect(kept.at(-1)!.s).toBe(`b${i - 1}`)
    expect(kept[0].s).not.toBe('new')
    expect(size).toBeLessThan(KEEP_BYTES + 400_000)
    expect(fs.statSync(looks.file).mode & 0o777).toBe(0o600)
  })
})

describe('weevils looks', () => {
  const line = (s: string, over: Partial<LookLine>): LookLine => ({ t: T0, s, at: T0, dev: 'phone', n: 10, cards: [], taps: [], ...over })
  const lines: LookLine[] = [
    // A morning sitting on the phone: a result read for 3 s then 2 s more in the next batch, a talk glanced at, a tap.
    line('m', { at: T0, cards: [{ id: 'r1', kind: 'session', tone: 'result', rank: 0, ms: 3000 }, { id: 't1', kind: 'talk-news', tone: 'neutral', rank: 1, ms: 400 }] }),
    line('m', { at: T0, end: true, cards: [{ id: 'r1', kind: 'session', tone: 'result', rank: 0, ms: 2000 }], taps: [{ id: 'r1', on: 'open', at: T0 + 5000 }] }),
    // An evening sitting on a computer: a picture post looked at and its picture tapped, the same talk never looked at.
    line('e', { at: T0 + 10 * 3600_000, dev: 'desk', cards: [{ id: 'p1', kind: 'media', tone: 'result', pic: true, rank: 0, ms: 8000 }, { id: 't1', kind: 'talk-news', tone: 'neutral', rank: 1, ms: 0 }, { id: 'r1', kind: 'session', tone: 'result', rank: 2, ms: 1000 }], taps: [{ id: 'p1', on: 'picture', at: T0 }, { id: 'p1', on: 'picture', at: T0 }] }),
  ]
  const s = summarize(lines, { days: 14, hourOf: (at) => new Date(at).getUTCHours() })

  it('counts sittings, their hours and devices, cards once per sitting with their time summed', () => {
    expect(s).toMatchObject({ sittings: 2, phone: 1, desk: 1, ends: 1 })
    expect(s.hours[9]).toBe(1)
    expect(s.hours[19]).toBe(1)
    const session = s.kinds.find((k) => k.kind === 'session')!
    expect(session).toMatchObject({ shown: 2, looked: 2, midMs: 3000, taps: { open: 1 } })
    expect(s.kinds.find((k) => k.kind === 'media')).toMatchObject({ pic: true, shown: 1, looked: 1, midMs: 8000, taps: { picture: 2 } })
    expect(s.kinds.find((k) => k.kind === 'talk-news')).toMatchObject({ shown: 2, looked: 0, midMs: 200, taps: {} })
    expect(s.longest.map((c) => [c.id, c.ms, c.sittings])).toEqual([['p1', 8000, 1], ['r1', 6000, 2]])
    expect(s.never.map((k) => k.kind)).toEqual(['talk-news'])
    expect(s.untapped).toEqual([])
  })

  it('says it in plain words, in English and in French', () => {
    const en = renderLooks(s, W.en)
    expect(en).toContain('2 sittings: 1 on the phone, 1 on a computer; the end of the list reached 1 time')
    expect(en).toContain('09h ×1 · 19h ×1')
    expect(en).toContain('  session · result · no picture: 2 · 2 · 3.0 s · open 1')
    expect(en).toContain('  media · result · with a picture: 1 · 1 · 8.0 s · picture 2')
    expect(en).toMatch(/Never looked at for a second, never tapped:\n {2}talk-news · neutral · no picture/)
    const fr = renderLooks(s, W.fr)
    expect(fr).toContain('2 visites : 1 sur le téléphone, 1 sur un ordinateur')
    expect(fr).toContain('3,0 s')
    expect(renderLooks(summarize([], { days: 14, hourOf: () => 0 }), W.en, true)).toBe('For you, the last 14 days (this machine only)\nTurned off (WEEVILS_LOOKS=0): nothing is recorded.\nNothing recorded over these days.')
  })
})
