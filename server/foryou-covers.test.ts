// « No For you post without a picture » (server/foryou-covers.ts): which posts get one, the instant cover then the
// better picture (a page, a diagram, a scene), a new picture when the content changes, the hourly ceiling on model
// calls, a restart that draws nothing again, a machine with no renderer, a draw that fails, pruning. The renderer and
// the model are doubles: no browser, no model call.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ForYouItem } from '../shared/foryou.ts'
import { MediaShelf, MAX_ENTRIES } from './foryou-media.ts'
import {
  COVER_SCHEMA, Covers, HOLD_MS, KEEP_GONE_MS, addressesOf, captureTarget, contentKey, coverPrompt, headlineOf, lookOf, needsPicture, readAnswer,
  type CoverJob, type CoversDeps, type DrawResult,
} from './foryou-covers.ts'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const T0 = new Date('2026-12-14T09:00:00Z').getTime()
const MIN = 60_000

let dir: string
let now: number
let shelf: MediaShelf
let jobs: CoverJob[]
let batches: number
let calls: string[]
let changed: number
let logs: string[]
let holds: (() => void)[]
/** What the fake renderer refuses to draw. */
let fails: (job: CoverJob) => boolean
let answer: (prompt: string) => string
let wanted: boolean

const item = (over: Partial<ForYouItem> = {}): ForYouItem => ({ id: 's:one', kind: 'session', tone: 'result', at: T0 - 10 * MIN, who: 'session', projectId: 'shop-app', title: 'Checkout fixes', text: 'I fixed the checkout button so it lines up with the others.', ...over })
const scene = (o: Record<string, unknown> = {}) => JSON.stringify({ scene: 'screen-detail', params: { device: 'phone', part: 'button' }, alt: 'A phone, its button in place', ...o })

function make(over: Partial<CoversDeps> = {}): Covers {
  return new Covers({
    dir, shelf,
    draw: async (list): Promise<DrawResult[]> => {
      batches++
      return list.map((job) => {
        jobs.push(job)
        if (fails(job)) return { ok: false, ms: 1, why: 'refused by the test' }
        fs.mkdirSync(path.dirname(job.out), { recursive: true })
        fs.writeFileSync(job.out, PNG)
        if (job.kind === 'cover') fs.writeFileSync(job.dark, PNG)
        return { ok: true, ms: 1 }
      })
    },
    able: async () => ({ ok: true }),
    model: async (prompt) => { calls.push(prompt); return answer(prompt) },
    hourly: 40,
    wanted: () => wanted,
    changed: () => { changed++ },
    slots: () => ({ 'shop-app': 'p2' }),
    projectName: (id) => id,
    lookup: async () => ['93.184.216.34'],
    now: () => now,
    // The work's own short waits run at once; a hold's end is kept for the test to let it pass.
    later: (fn, ms) => { if (ms > 100) holds.push(fn); else setTimeout(fn, 0) },
    log: (l) => logs.push(l),
    ...over,
  })
}
const settle = async (c: Covers, items: ForYouItem[]) => { c.see(items); await c.idle() }
const made = (c: Covers, i: ForYouItem) => c.dress(i)?.media?.[0]

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-covers-'))
  now = T0
  shelf = new MediaShelf({ file: path.join(dir, 'shelf.json'), roots: [dir] })
  jobs = []
  batches = 0
  calls = []
  changed = 0
  logs = []
  holds = []
  fails = () => false
  answer = () => scene()
  wanted = false
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('which posts get a picture', () => {
  it('every post with words and nothing of its own to look at; never a talk, never one with media', () => {
    expect(needsPicture(item())).toBe(true)
    expect(needsPicture(item({ kind: 'mail', tone: 'neutral' }))).toBe(true)
    expect(needsPicture(item({ kind: 'boss', tone: 'question', decisions: [{ id: 'd', question: 'Ship?', choices: [] }] }))).toBe(true)
    expect(needsPicture(item({ kind: 'talk' }))).toBe(false)
    expect(needsPicture(item({ talk: {} as never }))).toBe(false)
    expect(needsPicture(item({ media: [{ id: 'm', type: 'image', url: '/x', name: 'x.png', bytes: 1 }] }))).toBe(false)
    expect(needsPicture(item({ composition: { layout: 'rail', panels: [] } }))).toBe(false)
    expect(needsPicture(item({ resultGroup: { key: 'k', finalAt: 1, history: [], otherMedia: [], newerUpdate: false } }))).toBe(false)
    expect(needsPicture(item({ title: '', text: '  ' }))).toBe(false)
  })

  it('draws nothing for a talk or a post that came with media, and leaves them untouched', async () => {
    const c = make()
    const talk = item({ id: 'talk:1', kind: 'talk' })
    const shown = item({ id: 'v:1', kind: 'media', media: [{ id: 'm', type: 'image', url: '/x', name: 'x.png', bytes: 1 }] })
    await settle(c, [talk, shown])
    expect(jobs).toEqual([])
    expect(c.dress(talk)).toBe(talk)
    expect(c.dress(shown)).toBe(shown)
  })
})

describe('the instant cover, then the better picture', () => {
  it('draws at once a cover from the post alone, with no model: a real media entry with its night twin', async () => {
    const c = make()
    const i = item()
    await settle(c, [i])
    expect(calls).toEqual([])
    expect(jobs.map((j) => j.kind)).toEqual(['cover'])
    const m = made(c, i)!
    expect(m).toMatchObject({ made: 'cover', mockup: 'cover', type: 'image', alt: 'I fixed the checkout button so it lines up with the others.' })
    expect(m.url).toMatch(/^\/api\/foryou\/media\/[0-9a-f]{16}$/)
    expect(m.dark).toMatch(/^\/api\/foryou\/media\/[0-9a-f]{16}$/)
    expect(m.dark).not.toBe(m.url)
    // The shelf serves both: both apps show it, it opens like any picture.
    expect(shelf.get(m.id)?.path).toContain('.i.cover.png')
    expect(shelf.get(m.dark!.split('/').pop()!)?.path).toContain('.i.cover.dark.png')
    // In the project's hue (its slot p2 is hue 50), subject only.
    const job = jobs[0] as CoverJob & { kind: 'cover' }
    expect(job.spec).toMatchObject({ scene: 'screen-detail', hue: 50, print: 'paper', params: { plain: true } })
    expect(changed).toBeGreaterThan(0)
  })

  it('draws the instant covers of many posts in one batch (one browser)', async () => {
    const c = make()
    await settle(c, [1, 2, 3, 4, 5].map((n) => item({ id: `s:${n}`, at: T0 - n * MIN })))
    expect(batches).toBe(1)
    expect(jobs).toHaveLength(5)
  })

  it('makes the better picture only while someone looks at For you, newest first, one model call each', async () => {
    const c = make()
    const older = item({ id: 's:older', at: T0 - 50 * MIN }), newer = item({ id: 's:newer', at: T0 - 5 * MIN })
    await settle(c, [older, newer])
    expect(calls).toEqual([])
    wanted = true
    await settle(c, [older, newer])
    expect(calls).toHaveLength(2)
    expect(jobs.slice(2).map((j) => path.basename(j.out).split('.')[0])).toEqual(['s-newer', 's-older'])
    const m = made(c, newer)!
    expect(m).toMatchObject({ made: 'cover', alt: 'A phone, its button in place' })
    expect(shelf.get(m.id)?.path).toMatch(/s-newer\.[0-9a-f]{16}\.cover\.png$/)
    expect(c.status('s:newer')).toMatchObject({ better: 'cover', tried: true, instant: false })
    // The instant cover gave its place: its files are gone.
    expect(fs.readdirSync(dir).filter((f) => f.includes('.i.cover'))).toEqual([])
    // Nothing is asked twice for the same content.
    await settle(c, [older, newer])
    expect(calls).toHaveLength(2)
  })

  it('asks the model only for posts the app\'s stream really shows', async () => {
    const hidden = item({ id: 's:hidden' }), shown = item({ id: 's:shown', at: T0 - MIN })
    const c = make({ shown: (items) => items.filter((i) => i.id !== 's:hidden') })
    wanted = true
    await settle(c, [hidden, shown])
    expect(calls).toHaveLength(1)
    // The hidden one still has its instant cover (it costs nothing).
    expect(made(c, hidden)?.made).toBe('cover')
    expect(c.status('s:hidden')).toMatchObject({ instant: true, tried: false })
  })

  it('holds a scene to what the post says: a count it does not state is not drawn', async () => {
    const c = make()
    const i = item({ text: 'I finished the hardening run: five of six checks passed, one failed.' })
    answer = () => scene({ scene: 'checks', params: { total: 6, passed: 5 } })
    wanted = true
    await settle(c, [i])
    expect((jobs.at(-1) as CoverJob & { kind: 'cover' }).spec).toMatchObject({ scene: 'checks', params: { total: 6, passed: 5 } })
    const j = item({ id: 's:two', text: 'I ran the checks again.' })
    answer = () => scene({ scene: 'checks', params: { total: 8, passed: 8 } })
    await settle(c, [i, j])
    expect((jobs.at(-1) as CoverJob & { kind: 'cover' }).spec.params).not.toHaveProperty('total')
  })

  it('draws a diagram when the model wrote a flow, and it has no night twin', async () => {
    const c = make()
    const i = item({ text: 'The server now saves each order to the new store before it answers the phone.' })
    answer = () => scene({ scene: 'data-stack', params: { flow: 'in' }, diagram: 'flowchart TD\n  a[Phone]:::phone --> b[Server]:::server\n  b ==> c[New store]:::data:::new\n  b --> a' })
    wanted = true
    await settle(c, [i])
    expect(jobs.at(-1)).toMatchObject({ kind: 'diagram' })
    const m = made(c, i)!
    expect(m.made).toBe('diagram')
    // Named by the post's own line (the model's sentence describes its scene, not the diagram).
    expect(m.alt).toBe('The server now saves each order to the new store before it answers the phone.')
    expect(m.dark).toBeUndefined()
    expect(m.mockup).toBeUndefined()
    expect(shelf.get(m.id)?.name).toMatch(/\.diagram\.png$/)
  })

  it('falls back to the scene when the diagram cannot be drawn, then to the instant cover, which simply stays', async () => {
    const c = make()
    const i = item()
    answer = () => scene({ diagram: 'flowchart TD\n  a[Phone] --> b[Server]\n  b --> c[Store]\n  c --> a' })
    fails = (job) => job.kind === 'diagram'
    wanted = true
    await settle(c, [i])
    expect(jobs.map((j) => j.kind)).toEqual(['cover', 'diagram', 'cover'])
    expect(made(c, i)).toMatchObject({ made: 'cover', alt: 'A phone, its button in place' })

    // An answer that does not validate: nothing better, the instant cover stays, and the post is not asked about again.
    const j = item({ id: 's:two', at: T0 - MIN })
    for (const bad of ['not json at all', '{"scene":"hologram","params":{}}', '{"scene":"rename","params":{"words":"Never Written"},"alt":"x"}', '']) {
      const k = item({ id: `s:${bad.length}`, at: T0 - 2 * MIN })
      answer = () => bad
      const before = calls.length
      await settle(c, [i, j, k])
      expect(c.status(k.id), bad).toMatchObject({ instant: true, tried: true })
      expect(c.status(k.id)?.better, bad).toBeUndefined()
      expect(made(c, k)?.made).toBe('cover')
      await settle(c, [i, j, k])
      expect(calls.length - before, bad).toBeLessThanOrEqual(2)
    }
  })

  it('a model that fails costs one try: the instant cover stays', async () => {
    const c = make({ model: async (p) => { calls.push(p); throw new Error('quota') } })
    const i = item()
    wanted = true
    await settle(c, [i])
    await settle(c, [i])
    expect(calls).toHaveLength(1)
    expect(made(c, i)?.made).toBe('cover')
    expect(logs.join('\n')).toContain('the model did not answer')
  })

  it('takes its second composition when the same scene sits right above or below', async () => {
    const c = make()
    // Same words: the same scene for each; their compositions must not all be the same.
    const list = [1, 2, 3, 4].map((n) => item({ id: `s:${n}`, at: T0 - n * MIN }))
    await settle(c, list)
    const v = jobs.map((j) => (j as CoverJob & { kind: 'cover' }).spec.v)
    for (let n = 1; n < v.length; n++) expect(v[n], `post ${n}`).not.toBe(v[n - 1])
  })
})

describe('a page the post links to', () => {
  it('photographs a public address the post links to, before any model call', async () => {
    const c = make()
    const i = item({ link: { url: 'https://shop.example.com/menu', label: 'The new menu' } })
    wanted = true
    await settle(c, [i])
    const job = jobs.find((j) => j.kind === 'page') as CoverJob & { kind: 'page' }
    expect(job).toMatchObject({ url: 'https://shop.example.com/menu', own: [] })
    expect(job.cookie).toBeUndefined()
    expect(calls).toEqual([])
    expect(made(c, i)).toMatchObject({ made: 'page', alt: 'The new menu' })
    expect(made(c, i)?.dark).toBeUndefined()
  })

  it('finds a public address in the post\'s shown words, never in the long report behind it', () => {
    expect(addressesOf(item({ link: { url: 'https://shop.example.com/' }, text: 'It is live: https://shop.example.com/menu.', body: 'Sources: (http://other.example.com/a).' }))).toEqual(['https://shop.example.com/', 'https://shop.example.com/menu'])
    expect(addressesOf(item({ body: 'Sources: http://other.example.com/a' }))).toEqual([])
  })

  it('gives one page to one post: a job that links the same page run after run gets a drawn picture the next time', async () => {
    const c = make()
    const today = item({ id: 's:today', at: T0 - MIN, link: { url: 'https://shop.example.com/report' } })
    const yesterday = item({ id: 's:yesterday', at: T0 - 24 * 60 * MIN, link: { url: 'https://shop.example.com/report' } })
    wanted = true
    await settle(c, [today, yesterday])
    expect(jobs.filter((j) => j.kind === 'page')).toHaveLength(1)
    expect(made(c, today)?.made).toBe('page')
    expect(made(c, yesterday)?.made).toBe('cover')
    expect(calls).toHaveLength(1)
  })

  it('never opens a private or local address, and falls through to the model', async () => {
    for (const url of ['http://127.0.0.1:8080/admin', 'http://192.168.1.4/', 'http://printer.local/', 'file:///etc/passwd', 'http://localhost:3000']) {
      const c = make()
      const i = item({ id: `s:${url.length}`, text: `Have a look at ${url} when you can.` })
      const before = calls.length
      wanted = true
      await settle(c, [i])
      expect(jobs.filter((j) => j.kind === 'page'), url).toEqual([])
      expect(calls.length - before, url).toBe(1)
    }
    // A public name that resolves to this network.
    const c = make({ lookup: async () => ['10.0.0.7'] })
    wanted = true
    await settle(c, [item({ link: { url: 'https://inside.example.com/' } })])
    expect(jobs.filter((j) => j.kind === 'page')).toEqual([])
  })

  it('falls through when the page fails, asks to sign in or is nearly blank (the renderer says so)', async () => {
    const c = make()
    const i = item({ link: { url: 'https://shop.example.com/login' } })
    fails = (job) => job.kind === 'page'
    wanted = true
    await settle(c, [i])
    expect(jobs.map((j) => j.kind)).toEqual(['cover', 'page', 'cover'])
    expect(calls).toHaveLength(1)
    expect(made(c, i)?.made).toBe('cover')
    // The page is not looked at again for the same content.
    await settle(c, [i])
    expect(jobs.filter((j) => j.kind === 'page')).toHaveLength(1)
  })

  it('opens one of weevils\' own pages on this machine, signed in for a few minutes; never the app itself', async () => {
    const own = { hosts: ['weevils.example.com'], origin: 'http://127.0.0.1:4179', token: () => 'cap-123' }
    expect(await captureTarget('https://weevils.example.com/p/report/week', own)).toEqual({ url: 'http://127.0.0.1:4179/p/report/week', own: true })
    expect(await captureTarget('https://weevils.example.com/#foryou', own)).toBeNull()
    expect(await captureTarget('https://weevils.example.com/api/snapshot', own)).toBeNull()
    expect(await captureTarget('http://127.0.0.1:4179/p/report/week', null)).toBeNull()
    expect(await captureTarget('https://shop.example.com/', own, async () => ['93.184.216.34'])).toEqual({ url: 'https://shop.example.com/', own: false })

    const c = make({ own: () => own })
    const i = item({ kind: 'boss', who: 'weevboss', projectId: undefined, text: '1 new lead worth a reply: https://weevils.example.com/p/opportunities/leads' })
    wanted = true
    await settle(c, [i])
    expect(jobs.find((j) => j.kind === 'page')).toMatchObject({ url: 'http://127.0.0.1:4179/p/opportunities/leads', own: ['http://127.0.0.1:4179'], cookie: 'cap-123' })
  })
})

describe('kept per post and content', () => {
  it('gives a report that changes a new picture, the old one shown meanwhile, and asks the model again', async () => {
    const c = make()
    const i = item()
    wanted = true
    await settle(c, [i])
    const first = made(c, i)!
    expect(calls).toHaveLength(1)

    // The session's next turn: same post, other words. Until the new instant cover is drawn, the old picture shows.
    const next = item({ text: 'The order page now loads in half the time.' })
    expect(contentKey(next)).not.toBe(contentKey(i))
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const slow = make({ draw: async (list) => { await gate; return list.map((job) => { fs.writeFileSync(job.out, PNG); if (job.kind === 'cover') fs.writeFileSync(job.dark, PNG); return { ok: true, ms: 1 } }) } })
    wanted = false
    slow.see([next])
    expect(made(slow, next)?.id).toBe(first.id)
    release()
    await slow.idle()
    const instant = made(slow, next)!
    expect(instant.id).not.toBe(first.id)
    expect(shelf.get(first.id)).toBeNull()

    wanted = true
    const again = make()
    await settle(again, [next])
    expect(calls).toHaveLength(2)
    expect(made(again, next)?.id).not.toBe(instant.id)
  })

  it('does not change with what is not content: the date, being seen', () => {
    expect(contentKey(item({ at: 5, seen: true }))).toBe(contentKey(item()))
    expect(contentKey(item({ title: 'Other' }))).not.toBe(contentKey(item()))
    expect(contentKey(item({ link: { url: 'https://shop.example.com' } }))).not.toBe(contentKey(item()))
  })

  it('is one content whatever language weevils words it in: a cut session, an alert, a list of choices', async () => {
    const cut = (text: string) => item({ id: 's:cut', tone: 'alert', title: 'Trimming texts', text })
    expect(contentKey(cut('Paused mid-work (stopped on the way).'))).toBe(contentKey(cut('En pause en plein travail (arrêtée en route).')))
    const alert = (text: string) => item({ id: 'alert:usage', kind: 'alert', tone: 'alert', title: undefined, text })
    expect(contentKey(alert('the usage window is at 92 %'))).toBe(contentKey(alert('la fenêtre d’usage est à 92 %')))
    const choices = (title: string, answered = false) => item({ id: 'q:1', kind: 'boss', tone: 'question', title, text: '', decisions: [{ id: 'd', question: 'Ship the menu?', choices: [], ...(answered ? { answer: { choices: ['y'], at: 1 } } : {}) }] })
    expect(contentKey(choices('1 choice is yours'))).toBe(contentKey(choices('1 choix à faire')))
    // Answering it is a change.
    expect(contentKey(choices('All answered', true))).not.toBe(contentKey(choices('1 choice is yours')))
    // Read in one language then the other, a cut session keeps its picture and costs one model call.
    const c = make()
    wanted = true
    await settle(c, [cut('Paused mid-work (stopped on the way).')])
    const first = made(c, cut('x'))!.id
    await settle(c, [cut('En pause en plein travail (arrêtée en route).')])
    expect(made(c, cut('x'))!.id).toBe(first)
    expect(calls).toHaveLength(1)
  })

  it('a post whose own words are read back and forth in two versions keeps the picture of the latest, never a third', async () => {
    const c = make()
    const en = item({ text: 'I fixed the checkout button.' }), other = item({ text: 'The checkout button is fixed now.' })
    wanted = true
    await settle(c, [en])
    await settle(c, [other])
    expect(calls).toHaveLength(2)
    const kept = made(c, other)!.id
    const drawn = jobs.length
    // The first version again: known, nothing is redrawn or asked.
    await settle(c, [en])
    await settle(c, [other])
    expect(jobs).toHaveLength(drawn)
    expect(calls).toHaveLength(2)
    expect(made(c, en)!.id).toBe(kept)
  })

  it('survives a restart: nothing drawn again, no second model call, the same picture', async () => {
    const c = make()
    const i = item(), j = item({ id: 's:two', at: T0 - MIN })
    wanted = true
    await settle(c, [i, j])
    const before = [made(c, i)!.id, made(c, j)!.id]
    const drawn = jobs.length
    expect(calls).toHaveLength(2)

    shelf = new MediaShelf({ file: path.join(dir, 'shelf.json'), roots: [dir] })
    const back = make()
    await settle(back, [i, j])
    expect(jobs).toHaveLength(drawn)
    expect(calls).toHaveLength(2)
    // Found on the shelf where they were: not registered a second time (a read of the stream never rewrites the shelf).
    const written = fs.statSync(path.join(dir, 'shelf.json')).mtimeMs
    expect([made(back, i)!.id, made(back, j)!.id]).toEqual(before)
    expect(fs.statSync(path.join(dir, 'shelf.json')).mtimeMs).toBe(written)
  })

  it('draws again a picture whose file is gone', async () => {
    const c = make()
    const i = item()
    await settle(c, [i])
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.png')) fs.rmSync(path.join(dir, f))
    const back = make()
    await settle(back, [i])
    expect(jobs).toHaveLength(2)
    expect(made(back, i)?.made).toBe('cover')
  })

  it('forgets the pictures of a post that left the stream a while ago, files and shelf entries', async () => {
    const c = make()
    const gone = item({ id: 's:gone' }), stays = item({ id: 's:stays', at: T0 - MIN })
    await settle(c, [gone, stays])
    const m = made(c, gone)!
    now += KEEP_GONE_MS / 2
    await settle(c, [stays])
    expect(shelf.get(m.id)).not.toBeNull()
    now += KEEP_GONE_MS
    await settle(c, [stays])
    expect(shelf.get(m.id)).toBeNull()
    expect(shelf.get(m.dark!.split('/').pop()!)).toBeNull()
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('s-gone'))).toEqual([])
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('s-stays')).length).toBe(2)
    expect(c.status('s:gone')).toBeUndefined()
  })

  it('never takes the room of what agents published on the shelf', async () => {
    const c = make()
    const i = item()
    await settle(c, [i])
    const m = made(c, i)!
    // A full shelf of published pictures: the oldest of those leaves, never because of weevils' own.
    for (let n = 0; n < MAX_ENTRIES; n++) {
      const f = path.join(dir, `shot-${n}.png`)
      fs.writeFileSync(f, PNG)
      shelf.add(f)
    }
    expect(shelf.list().filter((e) => !e.made)).toHaveLength(MAX_ENTRIES)
    expect(shelf.get(m.id)).not.toBeNull()
  })
})

describe('the hourly ceiling on model calls', () => {
  it('stops at the ceiling and goes on when the hour has passed', async () => {
    const c = make({ hourly: 2 })
    const list = [1, 2, 3, 4].map((n) => item({ id: `s:${n}`, at: T0 - n * MIN }))
    wanted = true
    await settle(c, list)
    expect(calls).toHaveLength(2)
    expect(list.map((i) => c.status(i.id)?.better)).toEqual(['cover', 'cover', undefined, undefined])
    // The others keep their instant cover meanwhile.
    expect(made(c, list[3])?.made).toBe('cover')
    await settle(c, list)
    expect(calls).toHaveLength(2)
    now += 61 * MIN
    await settle(c, list)
    expect(calls).toHaveLength(4)
  })

  it('counts across a restart', async () => {
    const list = [1, 2, 3].map((n) => item({ id: `s:${n}`, at: T0 - n * MIN }))
    wanted = true
    await settle(make({ hourly: 2 }), list)
    await settle(make({ hourly: 2 }), list)
    expect(calls).toHaveLength(2)
  })

  it('0 turns the model part off and keeps the instant covers; a page is still looked at', async () => {
    const c = make({ hourly: 0 })
    const plain = item(), linked = item({ id: 's:two', at: T0 - MIN, link: { url: 'https://shop.example.com/menu' } })
    wanted = true
    await settle(c, [plain, linked])
    expect(calls).toEqual([])
    expect(made(c, plain)?.made).toBe('cover')
    expect(made(c, linked)?.made).toBe('page')
  })

  it('reads the ceiling from WEEVILS_COVER_HOURLY, 40 by default', () => {
    const c = make({ hourly: undefined })
    const kept = process.env.WEEVILS_COVER_HOURLY
    try {
      delete process.env.WEEVILS_COVER_HOURLY
      expect(c.hourly).toBe(40)
      process.env.WEEVILS_COVER_HOURLY = '0'
      expect(c.hourly).toBe(0)
      process.env.WEEVILS_COVER_HOURLY = '7'
      expect(c.hourly).toBe(7)
      process.env.WEEVILS_COVER_HOURLY = 'many'
      expect(c.hourly).toBe(40)
    } finally {
      if (kept === undefined) delete process.env.WEEVILS_COVER_HOURLY
      else process.env.WEEVILS_COVER_HOURLY = kept
    }
  })
})

describe('when a picture cannot be made', () => {
  it('no renderer on this machine: nothing is held, posts show as before, the log says why once', async () => {
    const c = make({ able: async () => ({ ok: false, why: 'playwright-core is missing' }) })
    const fresh = item({ at: now })
    wanted = true
    await settle(c, [fresh])
    await settle(c, [fresh])
    expect(c.dress(fresh)).toBe(fresh)
    expect(jobs).toEqual([])
    expect(calls).toEqual([])
    expect(logs).toHaveLength(1)
    expect(logs[0]).toContain('no picture renderer on this machine (playwright-core is missing)')
  })

  it('a draw that fails: the post shows as before and is not drawn in a loop', async () => {
    const c = make()
    const i = item()
    fails = () => true
    await settle(c, [i])
    await settle(c, [i])
    expect(c.dress(i)).toBe(i)
    expect(jobs).toHaveLength(1)
    // A renderer that cannot even start is the same.
    const broken = make({ draw: async () => { throw new Error('spawn failed') } })
    const j = item({ id: 's:two' })
    await settle(broken, [j])
    expect(broken.dress(j)).toBe(j)
  })
})

describe('a post that just arrived waits for its first picture, a few seconds at most', () => {
  it('is held back while its instant cover is drawn, then shows with it', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const c = make({ draw: async (list) => { await gate; return list.map((job) => { fs.writeFileSync(job.out, PNG); if (job.kind === 'cover') fs.writeFileSync(job.dark, PNG); return { ok: true, ms: 1 } }) } })
    // The renderer is known to be there (an earlier post was drawn).
    const fresh = item({ id: 's:fresh', at: now })
    c.see([fresh])
    await new Promise((r) => setTimeout(r, 20))
    expect(c.dress(fresh)).toBeNull()
    const before = changed
    release()
    await c.idle()
    expect(changed).toBeGreaterThan(before)
    expect(c.dress(fresh)?.media?.[0].made).toBe('cover')
  })

  it('shows without a picture when the drawing takes longer than the hold, and the app is told to read again', async () => {
    const c = make({ draw: () => new Promise(() => {}) })
    const fresh = item({ id: 's:fresh', at: now })
    c.see([fresh])
    await new Promise((r) => setTimeout(r, 20))
    expect(c.dress(fresh)).toBeNull()
    expect(c.dress(fresh)).toBeNull()
    // One timer for the post, however many reads.
    expect(holds).toHaveLength(1)
    now += HOLD_MS + 50
    const before = changed
    holds[0]()
    expect(changed).toBe(before + 1)
    expect(c.dress(fresh)).toBe(fresh)
  })

  it('never holds a post that is not new, nor an alert: they show at once and get their cover when it is drawn', async () => {
    const c = make({ draw: () => new Promise(() => {}) })
    const old = item({ at: now - 10 * MIN }), alert = item({ id: 'alert:disk', kind: 'alert', tone: 'alert', at: now, title: undefined, text: 'the disk is nearly full' })
    c.see([old, alert])
    await new Promise((r) => setTimeout(r, 20))
    expect(c.dress(old)).toBe(old)
    expect(c.dress(alert)).toBe(alert)
  })
})

describe('the look and the words', () => {
  it('paints a cover in the hue the app paints the post\'s band with', () => {
    const slots = { 'shop-app': 'p2', other: 'p10' }
    expect(lookOf(item(), slots)).toEqual({ hue: 50, print: 'paper' })
    expect(lookOf(item({ projectId: 'other' }), slots)).toEqual({ hue: 230, print: 'paper' })
    // weevboss speaks on a near-white band: the cover takes the hue's tint so it keeps an edge.
    expect(lookOf(item({ kind: 'boss', who: 'weevboss', tone: 'neutral' }), slots)).toEqual({ hue: 'agent', print: 'tint' })
    expect(lookOf(item({ projectId: undefined, tone: 'question' }), slots).hue).toBe('h24')
    expect(lookOf(item({ projectId: undefined, tone: 'result' }), slots).hue).toBe('ok')
    expect(lookOf(item({ projectId: 'unknown' }), slots).hue).toBe('ok')
  })

  it('reads a session\'s outcome in its words and anything else\'s in its title', () => {
    expect(headlineOf(item())).toBe('I fixed the checkout button so it lines up with the others.')
    expect(headlineOf(item({ kind: 'boss', title: 'Weekly report', text: 'Long words.' }))).toBe('Weekly report')
    expect(headlineOf(item({ tone: 'question', lead: 'Ship it?', text: 'The build is ready.' }))).toBe('Ship it?')
  })

  it('asks for the alt in the language the post is written in', () => {
    expect(coverPrompt(item(), 'shop-app')).toContain('one plain sentence in English')
    expect(coverPrompt(item({ text: 'J\'ai corrigé le bouton du panier pour qu\'il soit aligné avec les autres.' }), 'shop-app')).toContain('one plain sentence in French')
  })

  it('tells the model the catalogue, the rules of honesty and the post, and asks for a schema it can check', () => {
    const p = coverPrompt(item({ body: 'The whole report.\nLine two.' }), 'shop-app')
    for (const s of ['screen-detail', 'checks', 'data-stack', 'only when the post states that number', 'letter for letter', 'flowchart TD', ':::new', 'project: shop-app', 'I fixed the checkout button', 'The whole report.']) expect(p).toContain(s)
    expect(COVER_SCHEMA.required).toEqual(['scene', 'params', 'alt'])
    expect(COVER_SCHEMA.properties.scene.enum).toContain('rename')
  })

  it('reads an answer wrapped in words, and refuses a diagram outside what the renderer draws', () => {
    const look = { hue: 50, print: 'paper' }
    const ok = readAnswer(`Here it is: ${scene()} Hope it helps.`, item(), look)
    expect(ok.spec).toMatchObject({ scene: 'screen-detail', hue: 50, alt: 'A phone, its button in place' })
    expect(ok.diagram).toBeUndefined()
    expect(readAnswer(scene({ diagram: 'sequenceDiagram\n  a->>b: hi' }), item(), look).diagram).toBeUndefined()
    expect(readAnswer(scene({ diagram: 'flowchart TD\n  a[One] --> b[Two]' }), item(), look).diagram).toBeUndefined()
    expect(readAnswer(scene({ diagram: `flowchart TD\n${Array.from({ length: 12 }, (_, n) => `  n${n}[Part ${n}] --> n${n + 1}[Part ${n + 1}]`).join('\n')}` }), item(), look).diagram).toBeUndefined()
    expect(readAnswer(scene({ diagram: 'flowchart TD\n  a[Phone] --> b[Server]\n  b ==> c[Store]:::new' }), item(), look).diagram).toContain('flowchart TD')
    // No alt of its own: the post's own line.
    expect(readAnswer(scene({ alt: '' }), item(), look).spec?.alt).toBe('I fixed the checkout button so it lines up with the others.')
    // A count the post does not state is not drawn, and the sentence that may still say it gives way to the post's line.
    const dropped = readAnswer(scene({ scene: 'route', params: { to: 2 }, alt: 'Work goes to two other machines.' }), item({ text: 'New work goes to the server while the laptop is busy.' }), look)
    expect(dropped.spec?.params.to).toBe(1)
    expect(dropped.spec?.alt).toBe('New work goes to the server while the laptop is busy.')
    const kept = readAnswer(scene({ scene: 'route', params: { to: 2 }, alt: 'Work goes to two other machines.' }), item({ text: 'New work goes to two servers.' }), look)
    expect(kept.spec).toMatchObject({ params: { to: 2 }, alt: 'Work goes to two other machines.' })
  })
})
