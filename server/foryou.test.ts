import type { Ask as LedgerAsk } from '../shared/ledger.ts'
import type { Software } from '../shared/softwares.ts'
import { feedNoticeKey } from '../shared/notices.ts'
// The « for you » stream: the store (cap, age, one item per session, what never enters), mail privacy, posts and their
// buttons, replies, media, live alerts and proposals, seen / dismissed across a restart, the order (arrange) and who
// may post. No server, no model: the host (Weevils) is a plain object.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message, Optimizer, Session, Snapshot } from '../shared/api.ts'
import type { ForYouItem, ForYouKind } from '../shared/foryou.ts'
import type { UsageInfo } from '../shared/infra.ts'
import {
  ForYou, KEEP_MS, LIVE_REACH, MAX_CARDS, MAX_FEED, MAX_ITEMS, MAX_MEDIA, MEDIA_JOIN_MS, OFFLINE_AFTER_MS, POOL_LINE, REFRESH_MS,
  HEADLINE_MAX, arrange, keepLive, cleanTitle, headline, firstLine, foryouRoutes, lastWords, withoutPaths, type ForYouDeps, type ForYouHost, type MachineState,
  resultTitleLine, thinGlow, trackName, TRACK_MS,
} from './foryou.ts'
import M from './i18n/foryou.ts'
import { withLang } from './i18n.ts'
import TM from './i18n/tips.ts'
import { LOCAL } from '../test/local-token.ts'
import { parseCardWords } from './foryou-words.ts'
import { postParts } from '../shared/foryou-format.ts'

// Only for the last block (the hooks in core.ts, with a real Weevils): tmux and the voice are simulated, as in
// lifecycle.test.ts. The stream itself imports none of them.
const mux = vi.hoisted(() => ({
  sendText: vi.fn(async (_name: string, _text: string) => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const T0 = new Date('2026-11-10T09:00:00Z').getTime()
const MIN = 60_000
const HOUR = 3600_000

const session = (over: Partial<Session> = {}): Session =>
  ({ id: 's1', projectId: 'myshop', repo: 'myshop', machineId: 'test', tool: 'claude', title: 'Jump physics', status: 'idle', cwd: '/home/u/projects/myshop', lastActivityAt: T0, origin: 'weevils', controllable: true, live: true, hasScreen: true, messageCount: 4, lastMessage: 'short tail', ...over }) as Session
const optimizer = (over: Partial<Optimizer> = {}): Optimizer => ({ id: 'o1', title: 'Harden the tests', why: 'you want to ship myshop', repo: 'myshop', kind: 'tests', heavy: false, state: 'proposed', createdAt: T0, ...over })
const says = (text: string, role: Message['role'] = 'assistant'): Message => ({ id: `m${Math.random()}`, role, text, at: T0 })

let dir: string
let now: number
let snap: Snapshot
let threads: Record<string, Message[]>
let transcripts: Map<string, { firstPrompt?: string; headless?: boolean; originator?: string }>
/** Weevils, as the stream sees it. */
const newHost = () => ({
  snapshot: () => snap,
  bump: vi.fn(() => {}),
  detailAny: async (id: string) => (threads[id] ? { session: session({ id }), messages: threads[id] } : undefined),
  send: vi.fn(async (id: string, _text: string, _from?: string) => ({ id })),
  sendMain: vi.fn(async (_text: string, _brief?: string) => ({ id: 'boss' })),
  resume: vi.fn(async (id: string) => ({ id })),
  close: vi.fn(async (_id: string): Promise<unknown> => ({ ok: true })),
  orchestratorId: 'boss' as string | null,
  store: { get: (id: string) => transcripts.get(id) },
})
let host: ReturnType<typeof newHost>
let later: (() => void)[]
/** A shelf that knows the files it is told about (the real one is tested in foryou-media.test.ts). */
let shelf: NonNullable<ForYouDeps['shelf']> & { known: Set<string>; served: string[] }

// What a person reviewed for their own feed lives in their data (<foryou.json>.reviewed.json): neutral examples here,
// five proposals of which two are covered by the same request.
const reviewedIntents = [
  ['i:11111111aaaa', 'Prepare a first notes canvas beside the feed, with discreet cards for free text and images. Preserve their positions between visits.', 's-canvas', 'msg_canvas', 'notes-canvas'],
  ['i:22222222bbbb', 'Prepare the preview feedback flow with the standard chat composer. Route messages to the session of the current preview.', 's-preview', 'msg_preview', 'preview-feedback'],
  ['i:33333333cccc', 'Prepare project-based colours for the feed cards in each existing theme, keeping the header unchanged.', 's-colours', 'msg_colours', 'project-colours'],
  ['i:44444444dddd', 'Prepare a dedicated workspace on the first automation request, with a separate versioned project for each automation.', 's-workspace', 'msg_workspace', 'automation-workspace'],
  ['d:55555555', 'Implement the proposed automation workspace: create it automatically on the first request and preserve existing history.', 's-workspace', 'msg_workspace', 'automation-workspace'],
].map(([cardId, brief, sessionId, messageId, slug]) => ({ cardId, actionId: 'a1', brief, sessionId, messageId, intentId: `request:${sessionId}:${messageId}:${slug}` }))

const make = (deps: ForYouDeps = {}) =>
  new ForYou(host, { file: path.join(dir, 'foryou.json'), now: () => now, dataDir: '/home/u/.local/share/weevils', machineId: 'test', shelf, later: (fn) => void later.push(fn), extras: true, ...deps })
const flush = () => new Promise((r) => setTimeout(r, 0))
const ids = (fy: ForYou) => fy.feed().items.map((i) => i.id)
const find = (fy: ForYou, id: string) => fy.feed().items.find((i) => i.id === id)

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foryou-'))
  now = T0
  later = []
  threads = {}
  transcripts = new Map()
  snap = { machines: [{ id: 'test', name: 'vps', online: true }], projects: [], sessions: [], optimizers: [], conversationCounts: { pending: 0 } } as unknown as Snapshot
  host = newHost()
  const entry = (p: string) => ({ id: `f${Buffer.from(p).toString('hex').slice(-12)}`, path: p, type: /\.mp4$/.test(p) ? ('video' as const) : ('image' as const), bytes: 10, mtime: T0, name: path.basename(p), at: T0 })
  const known = new Set<string>()
  const byId = new Map<string, ReturnType<typeof entry>>()
  shelf = {
    known,
    served: [],
    add(p, cwd) {
      const abs = path.resolve(cwd ?? '/', p)
      if (!known.has(abs)) throw new Error('not a file weevils can show')
      const e = entry(abs)
      byId.set(e.id, e)
      return e
    },
    fromText(text, cwd, max = 4) {
      return [...text.matchAll(/\S+\.(?:png|mp4)/g)].map((m) => path.resolve(cwd ?? '/', m[0])).filter((p) => known.has(p)).slice(0, max).map((p) => this.add(p))
    },
    get: (id) => byId.get(id) ?? null,
    view: (e) => ({ id: e.id, type: e.type, url: `/api/foryou/media/${e.id}`, name: e.name, bytes: e.bytes }),
    serve(_req, _res, id) {
      this.served.push(id)
    },
    async servePoster(_res, id) {
      this.served.push(`poster:${id}`)
    },
  }
})

// ---------------------------------------------------------------- the store

describe('the store', () => {
  it('a card that announces a real win keeps it (id, kind, when), stored and shown', () => {
    const fy = make()
    fy.add({ id: 'auto-live:a1:0123456789ab', kind: 'boss', who: 'weevils', title: '“Tidy” is live', text: '“Tidy” is live', win: { id: 'land:0123456789ab', kind: 'land' } })
    expect(find(fy, 'auto-live:a1:0123456789ab')?.win).toEqual({ id: 'land:0123456789ab', kind: 'land', at: now })
    fy.add({ id: 'plain', kind: 'boss', text: 'Just a word' })
    expect(find(fy, 'plain')?.win).toBeUndefined()
  })

  it('writes foryou.json for the user only, through a temporary file', () => {
    const fy = make()
    fy.post('hello')
    expect(fs.statSync(fy.file).mode & 0o777).toBe(0o600)
    expect(fs.existsSync(`${fy.file}.tmp`)).toBe(false)
    expect(JSON.parse(fs.readFileSync(fy.file, 'utf8')).items).toHaveLength(1)
  })

  it('keeps at most 400 items, the newest, and nothing older than 14 days', () => {
    const fy = make()
    for (let i = 0; i < MAX_ITEMS + 5; i++) {
      now = T0 + i * 1000
      fy.post(`post ${i}`)
    }
    const kept = JSON.parse(fs.readFileSync(fy.file, 'utf8')).items as { text: string }[]
    expect(kept).toHaveLength(MAX_ITEMS)
    expect(kept.some((i) => i.text === 'post 0')).toBe(false)
    expect(kept.some((i) => i.text === `post ${MAX_ITEMS + 4}`)).toBe(true)
    // The app gets 60 of them at most.
    expect(fy.feed().items).toHaveLength(MAX_FEED)
    expect(MAX_FEED).toBeLessThanOrEqual(60)
    now = T0 + KEEP_MS + HOUR
    fy.post('the only fresh one')
    expect((JSON.parse(fs.readFileSync(fy.file, 'utf8')).items as { text: string }[]).map((i) => i.text)).toEqual(['the only fresh one'])
  })

  it('starts empty on a missing or broken file', () => {
    fs.writeFileSync(path.join(dir, 'foryou.json'), '{ not json')
    const fy = make()
    expect(fy.feed()).toMatchObject({ rev: 0, items: [], pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } })
  })
})

// ---------------------------------------------------------------- sessions

describe('session results', () => {
  it('one item per session: the last words of the turn, replaced by the next turn and unseen again', async () => {
    const fy = make()
    const s = session()
    snap.sessions = [s]
    threads.s1 = [says('do it', 'user'), says('The   jump\nnow feels right.')]
    fy.sessionTurn(s, 'result')
    await flush()
    expect(fy.feed().items).toEqual([
      { id: 's:s1', kind: 'session', tone: 'result', at: T0, who: 'session', projectId: 'myshop', sessionId: 's1', tool: 'claude', title: 'Jump physics', text: 'The jump now feels right.', reply: 'session', open: { page: 'session', id: 's1' } },
    ])
    fy.seen(['s:s1'])
    expect(find(fy, 's:s1')?.seen).toBe(true)
    // Same words again (a turn that said nothing new): nothing moves.
    fy.sessionTurn(s, 'result')
    await flush()
    expect(find(fy, 's:s1')?.seen).toBe(true)
    now = T0 + 10 * MIN
    threads.s1.push(says('more', 'user'), says('Double jump added.'))
    fy.sessionTurn(s, 'result')
    await flush()
    const items = fy.feed().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ id: 's:s1', text: 'Double jump added.', at: T0 + 10 * MIN })
    expect(items[0].seen).toBeUndefined()
    expect(fy.feed().pulse.delivered).toBe(1)
  })

  it('results not seen yet, for weevboss: a session report and a post; seen where they live (its session, its page), they leave', async () => {
    const fy = make()
    const s = session()
    snap.sessions = [s]
    threads.s1 = [says('do it', 'user'), says('The jump now feels right.')]
    fy.sessionTurn(s, 'result')
    await flush()
    now = T0 + MIN
    fy.post('Everything is in the page.', undefined, 'weevboss', undefined, 'Tonight\'s report', undefined, { url: 'https://weevils.example.net/p/report/tonight' })
    const fresh = fy.results()
    expect(fresh.map((r) => [r.id.startsWith('b') ? 'post' : r.id, r.state, r.title])).toEqual([['post', 'done', 'Tonight\'s report'], ['s:s1', 'done', 'Jump physics']])
    expect(fresh[1]).toMatchObject({ sessionId: 's1', seen: false })
    expect(fy.mark(snap).results).toBe(2)
    // Its conversation opened: the report was read there.
    fy.seenAt({ session: 's1' })
    expect(fy.results().map((r) => r.id)).toEqual([fresh[0].id])
    // Its page opened, by its path: the post that brought it is seen.
    fy.seenAt({ page: '/p/report/tonight' })
    expect(fy.results()).toEqual([])
    expect(fy.mark(snap).results).toBe(0)
    expect(fy.results({ all: true }).map((r) => r.seen)).toEqual([true, true])
    // A session at work again: its last report is not finished business.
    snap.sessions = [{ ...s, status: 'working' }]
    expect(fy.results({ all: true }).find((r) => r.id === 's:s1')?.state).toBe('unfinished')
  })

  it('skips a compaction preamble, caps at 600 characters, falls back to the snapshot line', async () => {
    expect(lastWords([says('Real answer.'), says('This session is being continued from a previous conversation that ran out of context.')])).toBe('Real answer.')
    expect(lastWords([says('only me', 'user')])).toBeUndefined()
    const fy = make()
    threads.s1 = [says('x'.repeat(2000))]
    fy.sessionTurn(session(), 'result')
    await flush()
    // One line said in passing; the whole words unfold under it.
    const it1 = find(fy, 's:s1')!
    expect(it1.text.length).toBeLessThanOrEqual(HEADLINE_MAX)
    expect(it1.text.endsWith('…')).toBe(true)
    expect(it1.body).toHaveLength(2000)
    // A session of another machine whose thread cannot be read: what the snapshot says.
    fy.sessionTurn(session({ id: 'far', machineId: 'pc', lastMessage: 'done over there' }), 'result')
    await flush()
    expect(find(fy, 's:far')).toMatchObject({ text: 'done over there' })
  })

  it('reads the thread again a moment later: better words keep the item in place, seen or not', async () => {
    const fy = make()
    const s = session({ lastMessage: 'Running the last che' })
    threads.s1 = []
    fy.sessionTurn(s, 'result')
    await flush()
    expect(find(fy, 's:s1')?.text).toBe('Running the last che')
    fy.seen(['s:s1'])
    threads.s1 = [says('All checks pass.')]
    now = T0 + 4000
    later.forEach((fn) => fn())
    await flush()
    expect(find(fy, 's:s1')).toMatchObject({ text: 'All checks pass.', at: T0, seen: true })
  })

  it('attaches the files the last message cites (at most 4, this machine only)', async () => {
    const fy = make()
    for (const f of ['a.png', 'b.png', 'c.mp4', 'd.png', 'e.png']) shelf.known.add(`/home/u/projects/myshop/out/${f}`)
    threads.s1 = [says('Rendered out/a.png out/b.png out/c.mp4 out/d.png out/e.png and out/missing.png')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')?.media?.map((m) => m.name)).toEqual(['a.png', 'b.png', 'c.mp4', 'd.png'])
    expect(find(fy, 's:s1')?.media?.[2]).toMatchObject({ type: 'video', url: expect.stringMatching(/^\/api\/foryou\/media\//) })
    threads.far = threads.s1
    fy.sessionTurn(session({ id: 'far', machineId: 'pc' }), 'result')
    await flush()
    expect(find(fy, 's:far')?.media).toBeUndefined()
  })

  it('the paths of the files shown under the words leave the words, with the « : » that announced them', async () => {
    const fy = make()
    for (const f of ['menu.png', 'clip.mp4']) shelf.known.add(`/home/u/projects/myshop/out/${f}`)
    threads.s1 = [says('The menu is in, here are the renders:\n- out/menu.png\n- out/clip.mp4\n\nTests are green.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')).toMatchObject({ text: 'The menu is in, here are the renders.', body: 'The menu is in, here are the renders. Tests are green.', media: [{ name: 'menu.png' }, { name: 'clip.mp4' }] })
    threads.s1 = [says('Rendu du menu : /home/u/projects/myshop/out/menu.png')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')?.text).toBe('Rendu du menu.')
    // A file that is not shown keeps its path; words that are only a path stay as they are.
    threads.s1 = [says('See out/menu.png and out/missing.png, then data-menu.png.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')?.body).toBe('See and out/missing.png, then data-menu.png.')
    expect(find(fy, 's:s1')?.text).toBe(M.en.resultUntitled)
    threads.s1 = [says('out/menu.png')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')).toMatchObject({ text: 'out/menu.png', media: [{ name: 'menu.png' }] })
    expect(withoutPaths('Done:\n- `out/menu.png`\n- ![menu](out/menu.png "the menu")\n', ['/x/out/menu.png'])).toBe('Done.')
    expect(withoutPaths('Done: ![menu](out/menu.png "the menu"), (out/clip.mp4) and « out/menu.png ».', ['/x/out/menu.png', '/x/out/clip.mp4'])).toBe('Done.')
    expect(withoutPaths('Nothing shown: out/other.png', ['/x/out/menu.png'])).toBe('Nothing shown: out/other.png')
  })

  it('a session title never shows the signature of who briefed it', async () => {
    const fy = make()
    const s = session({ title: '[from:weevboss] Fix the menu' })
    snap.sessions = [s]
    threads.s1 = [says('Menu fixed.')]
    fy.sessionTurn(s, 'result')
    await flush()
    expect(find(fy, 's:s1')?.title).toBe('Fix the menu')
    expect(JSON.parse(fs.readFileSync(fy.file, 'utf8')).items[0].title).toBe('Fix the menu')
    snap.sessions = [session({ title: '[from:marlow]   Menu, second pass', status: 'needs_user', attention: 'Which font?' })]
    fy.sessionTurn(snap.sessions[0], 'question')
    expect(find(fy, 's:s1')).toMatchObject({ tone: 'question', title: 'Menu, second pass' })
    expect(cleanTitle('[weevils] Old prefix')).toBe('Old prefix')
    expect(cleanTitle('Plain [from:x] title')).toBe('Plain [from:x] title')
    expect(cleanTitle(undefined)).toBe('')
  })

  it('counts the turns delivered today, in all and per project, without counting as a look', async () => {
    const fy = make()
    for (const [id, projectId] of [['a', 'myshop'], ['b', 'myshop'], ['c', 'site']]) {
      threads[id] = [says(`done ${id}`)]
      fy.sessionTurn(session({ id, projectId }), 'result')
      await flush()
    }
    expect(fy.deliveredToday()).toEqual({ n: 3, by: { myshop: 2, site: 1 } })
    expect(make().deliveredToday()).toEqual({ n: 3, by: { myshop: 2, site: 1 } })
    expect(fy.wanted()).toBe(false)
    now += 24 * HOUR
    expect(fy.deliveredToday()).toEqual({ n: 0, by: {} })
    expect(fy.usageKnown()).toBeNull()
  })

  it('never takes a test brief, a probe in /tmp, a one-shot call, weevils own folder, a repo-less automation run or weevboss', async () => {
    const fy = make({ isTestBrief: (p) => !!p && p.startsWith('[test]') })
    transcripts.set('t1', { firstPrompt: '[test] probe' })
    transcripts.set('h1', { headless: true })
    transcripts.set('c1', { originator: 'codex_exec' })
    const out = [
      session({ id: 'archived-case', archived: true }),
      session({ id: 't1' }),
      session({ id: 't2', title: '[test] remote probe', machineId: 'pc' }),
      session({ id: 'h1', origin: 'terminal' }),
      session({ id: 'c1' }),
      session({ id: 'h2', origin: 'headless' }),
      session({ id: 'd1', cwd: '/home/u/.local/share/weevils/titles' }),
      session({ id: 'w1', cwd: '/home/u/projects/.auto/.f6e5d4c3b2' }),
      // An agent's probe in a temporary folder (a Codex run that answered « BANANA », 2026-11-17).
      session({ id: 'p1', cwd: '/tmp/sa-codex/work' }),
      session({ id: 'boss' }),
    ]
    for (const s of out) {
      threads[s.id] = [says('I did things.')]
      expect(fy.eligible(s)).toBe(false)
      fy.sessionTurn(s, 'result')
      fy.sessionTurn({ ...s, status: 'needs_user', attention: 'ok?' }, 'question')
    }
    // Waiting or cut in the snapshot: still not in the stream, nor in the factory line.
    snap.sessions = out.map((s) => ({ ...s, status: 'needs_user' as const }))
    await flush()
    expect(fy.feed()).toMatchObject({ items: [], pulse: { waiting: 0 } })
    // A background task of the auto band is a session like another.
    const auto = session({ id: 'a1', cwd: '/home/u/projects/.auto/myshop/abc' })
    threads.a1 = [says('Tests hardened.')]
    fy.sessionTurn(auto, 'result')
    await flush()
    expect(ids(fy)).toEqual(['s:a1'])
  })
})

describe('headline', () => {
  it('a line said in passing: no markdown, no path, no command, no machine tag, the heading before a colon', () => {
    expect(headline('[VPS] Cause trouvée : l’instance de test PID 3999499 a exécuté `reapPanes()` et fermé les cinq sessions.')).toBe('Cause trouvée')
    expect(headline('« Pour toi » est en ligne : les deux mots en haut, l’aperçu dans la bande.')).toBe('« Pour toi » est en ligne')
    expect(headline('## Fait\n\nLa page passe de 1,8 s à 240 ms, mesuré sur `/api/orders`. Les tests passent.')).toBe('Fait')
    // Its only sentence would read with a hole where the path was: nothing rather than a fragment.
    expect(headline('Index posé sur (boutique, jour) dans ~/projects/comptoir/db/schema.sql, et la page est rapide.')).toBe('')
    expect(headline('Index posé dans ~/projects/comptoir/db/schema.sql pour la boutique. La page des commandes passe à 240 ms.')).toBe('La page des commandes passe à 240 ms.')
    expect(headline('- out/menu.png\n- ok')).toBe('ok')
    const long = headline('Le menu mobile glisse maintenant depuis la gauche avec un ressort plus doux et il se referme quand on touche ailleurs sur la page entière.')
    expect(long.length).toBeLessThanOrEqual(HEADLINE_MAX)
    expect(long).toMatch(/\S…$/)
  })
})

describe('headline never shows a hole where code was', () => {
  it('skips to a whole sentence, puts plain words back, keeps a clean first clause', () => {
    // The live card « All three layers and the terminal work are live on; is pushed too. »
    expect(headline('All three layers and the terminal work are live on `main` (`87aba80`); `feat/terminal-prompts` is pushed too.'))
      .toBe('All three layers and the terminal work are live on main.')
    expect(headline("I didn't start a batch session because `ads/brief.md` doesn't exist. Write the brief and I'll run it.")).toBe("Write the brief and I'll run it.")
    expect(headline("I didn't start a batch session because `ads/brief.md` doesn't exist.")).toBe('')
    // The fragment of IMG_7395: « wasn't applied. »
    expect(headline("`/model sonnet` wasn't applied. It only works typed at the session prompt.")).toBe('It only works typed at the session prompt.')
    // Code that was only an aside leaves no trace.
    expect(headline('The menu is merged (`a063bf2`) and deployed.')).toBe('The menu is merged and deployed.')
    expect(headline('See https://example.com/x for the report, and the logs are clean.')).toBe('')
    expect(headline('Renamed `helperFn` everywhere.')).toBe('')
  })

  it('never a list intro, a cut quote, a heading taken mid-text, or a clause that drops a reservation', () => {
    // Live cards: « The new leads are », « marked "brouillon ».
    expect(headline('I added 3 new leads, and `publish.json` is empty. The new leads are:\n- **DEV post:** a Nov 10 post comparing phone options.'))
      .toBe('DEV post: a Nov 10 post comparing phone options.')
    expect(headline('I saved the draft at `weevils/tweets/launch.md`. It has 3 variants, marked "brouillon — à valider par Scarville" and labelled as AI-generated.'))
      .toBe('It has 3 variants, marked "brouillon — à valider par Scarville" and labelled as AI-generated.')
    // « The menu is live. » would hide that the tests fail.
    expect(headline('The menu is live on the phone; `tests/menu.spec.ts` still fails on CI.')).toBe('')
    expect(headline('Le menu est en ligne ; `tests/menu.spec.ts` échoue encore.')).toBe('')
    expect(headline('The menu is live on the phone; `feat/menu` is pushed too.')).toBe('The menu is live on the phone.')
  })

  it('a card whose words leave no whole sentence says it finished, never a fragment', async () => {
    const fy = make()
    snap.sessions = [session()]
    threads.s1 = [says("I didn't start a batch session because `ads/brief.md` doesn't exist.")]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')?.text).toBe(M.en.resultUntitled)
    // The whole words still unfold under it.
    expect(find(fy, 's:s1')?.body).toContain('batch session')
  })
})

describe('result titles', () => {
  it('leaves out a preamble the model put before the title', () => {
    expect(resultTitleLine("Here is the title for the card: I couldn't review any new prompts today.")).toBe("I couldn't review any new prompts today.")
    expect(resultTitleLine('Sure! Here’s the title: "The menu now slides in from the left."')).toBe('The menu now slides in from the left.')
    expect(resultTitleLine("Voici le titre : J'ai corrigé la page des commandes.")).toBe("J'ai corrigé la page des commandes.")
    expect(resultTitleLine('Title: The menu now slides in from the left.')).toBe('The menu now slides in from the left.')
    expect(resultTitleLine('Title screen now fades in over two seconds.')).toBe('Title screen now fades in over two seconds.')
  })

  it('a title stored with a preamble is shown without it', () => {
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 's:13a', kind: 'session', tone: 'result', who: 'session', text: 'I couldn’t review any new request.', body: 'I couldn’t review any new request.', at: now, sum: { text: "Here is the title for the card: I couldn't review any new prompts today.", lang: 'en' } },
    ] }))
    expect(find(make(), 's:13a')?.text).toBe("I couldn't review any new prompts today.")
  })

  it('words rewritten while their title is asked are titled again, never left a fragment', async () => {
    const releases: ((v: string) => void)[] = []
    const title = vi.fn((_p: string) => new Promise<string>((r) => { releases.push(r) }))
    const fy = make({ title })
    const s = session({ lastMessage: 'Running the last checks before shipping.' })
    snap.sessions = [s]
    threads.s1 = []
    fy.sessionTurn(s, 'result')
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
    // The thread read again while the first call runs: better words.
    threads.s1 = [says('All checks pass and the terminal prompts are live on the phone.')]
    later.splice(0).forEach((fn) => fn())
    await flush(); await flush()
    releases[0]('I am still running the last checks before shipping the terminal prompts.')
    for (let n = 0; n < 4; n++) await flush()
    expect(title).toHaveBeenCalledTimes(2)
    expect(title.mock.calls[1][0]).toContain('All checks pass and the terminal prompts are live on the phone.')
    releases[1]('All checks pass and the terminal prompts are now live on the phone.')
    for (let n = 0; n < 4; n++) await flush()
    expect(find(fy, 's:s1')?.text).toBe('All checks pass and the terminal prompts are now live on the phone.')
  })

  it('keeps only a whole sentence that stands on its own', () => {
    expect(resultTitleLine("wasn't applied.")).toBe('')
    expect(resultTitleLine('Paused')).toBe('')
    expect(resultTitleLine('is in place and tested without a pod (interruption, resume…')).toBe('')
    expect(resultTitleLine('I saved three launch tweet drafts, and')).toBe('')
    expect(resultTitleLine('"I tried to switch the session to Sonnet, but `/model` only works typed at the prompt."'))
      .toBe('I tried to switch the session to Sonnet, but /model only works typed at the prompt.')
    expect(resultTitleLine('weevils now installs on a Mac and runs in production.')).toBe('')
    expect(resultTitleLine('weevils now installs on a Mac and runs in production.', ['weevils macOS installer'])).toBe('weevils now installs on a Mac and runs in production.')
  })

  it('a result card is titled by the model from the whole closing message, never a cut fragment', async () => {
    const title = vi.fn(async (_p: string) => 'I tried to switch this session to Sonnet, but that command only works typed at its prompt.')
    const fy = make({ title })
    snap.sessions = [session()]
    threads.s1 = [says("`/model sonnet` wasn't applied. It's a built-in Claude Code command: it only works when entered directly at the session prompt.")]
    fy.sessionTurn(session(), 'result')
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
    expect(title.mock.calls[0][0]).toContain('it only works when entered directly at the session prompt')
    expect(find(fy, 's:s1')?.text).toBe('I tried to switch this session to Sonnet, but that command only works typed at its prompt.')
  })

  it('a useless answer or a failure is retried a few times, then the card keeps its headline', async () => {
    const title = vi.fn(async (_p: string) => "wasn't applied.")
    title.mockRejectedValueOnce(new Error('down'))
    const fy = make({ title })
    snap.sessions = [session()]
    threads.s1 = [says('The jump now feels right on every level, tested on the phone.')]
    fy.sessionTurn(session(), 'result')
    for (let n = 0; n < 5; n++) { await flush(); later.splice(0).forEach((fn) => fn()) }
    expect(title).toHaveBeenCalledTimes(3)
    expect(find(fy, 's:s1')?.text).toBe('The jump now feels right on every level, tested on the phone.')
  })

  it('recent cards stored without a title, seen or not, are titled once in the background', async () => {
    const title = vi.fn(async (_p: string) => 'I finished the twenty-two still views of the world, the moving ones wait for a GPU.')
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 's:old', kind: 'session', tone: 'result', who: 'session', text: 'For TUX', body: 'For TUX: the full version is not operational yet. The 22 fixed views are ready.', at: now - 60_000, seen: true, sum: {} },
      { id: 's:ancient', kind: 'session', tone: 'result', who: 'session', text: 'Paused', body: 'Paused: everything is stopped until the go-ahead.', at: now - 30 * 86_400_000, seen: true },
    ] }))
    const fy = make({ title })
    fy.titleRecentResults()
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
    expect(find(fy, 's:old')?.text).toBe('I finished the twenty-two still views of the world, the moving ones wait for a GPU.')
  })

  it('the background sweep never asks again before a failed try has waited its delay', async () => {
    const title = vi.fn(async (_p: string) => 'I finished the twenty-two still views of the world, the moving ones wait for a GPU.')
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 's:old', kind: 'session', tone: 'result', who: 'session', text: 'For TUX', body: 'For TUX: the full version is not operational yet. The 22 fixed views are ready.', at: now - 60_000, sum: { tries: 1, at: now - 60_000 } },
    ] }))
    const fy = make({ title })
    fy.titleRecentResults(2)
    await flush(); await flush()
    expect(title).not.toHaveBeenCalled()
    now += 2 * MIN
    fy.titleRecentResults(2)
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
  })

  it('a card is titled in the installation language, whatever the language of the call that ended the turn', async () => {
    const title = vi.fn(async (_p: string) => 'I fixed the command page, it now opens in a quarter of a second.')
    const fy = make({ title })
    snap.sessions = [session()]
    threads.s1 = [says('The command page now opens in 240 ms, tested on the phone.')]
    await withLang('fr', async () => { fy.sessionTurn(session(), 'result'); await flush(); await flush() })
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
    expect(title.mock.calls[0][0]).toContain('In English.')
    expect(find(fy, 's:s1')?.text).toBe('I fixed the command page, it now opens in a quarter of a second.')
  })

  it('a title stored in another language is asked again once, the old one shown until the new one comes', async () => {
    const title = vi.fn(async (_p: string) => 'Je viens de corriger la page des commandes.')
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 's:fr', kind: 'session', tone: 'result', who: 'session', text: 'No batch was started this run.', body: 'No batch was started this run. The previous session has not finished.', at: now - 60_000, sum: { text: "Je n'ai lancé aucun lot cette fois, la session précédente n'est pas terminée.", lang: 'fr' } },
    ] }))
    const fy = make({ title })
    fy.titleRecentResults()
    expect(find(fy, 's:fr')?.text).toBe("Je n'ai lancé aucun lot cette fois, la session précédente n'est pas terminée.")
    await flush(); await flush()
    expect(title).toHaveBeenCalledTimes(1)
    expect(title.mock.calls[0][0]).toContain('In English.')
    // Still French (a stubborn model): never asked again in a loop.
    for (let n = 0; n < 3; n++) { fy.titleRecentResults(); await flush() }
    expect(title).toHaveBeenCalledTimes(1)
    title.mockResolvedValueOnce('I skipped this run because the previous batch is still being reviewed.')
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 's:fr2', kind: 'session', tone: 'result', who: 'session', text: 'No batch was started this run.', body: 'No batch was started this run. The previous session has not finished.', at: now - 60_000, sum: { text: "Je n'ai lancé aucun lot cette fois, la session précédente n'est pas terminée.", lang: 'fr' } },
    ] }))
    const again = make({ title })
    again.titleRecentResults()
    await flush(); await flush()
    expect(find(again, 's:fr2')?.text).toBe('I skipped this run because the previous batch is still being reviewed.')
  })
})

describe('sessions that wait or were cut', () => {
  it('a question shows once, as the session item, and leaves when the session moves on', async () => {
    const fy = make()
    const s = session({ status: 'needs_user', attention: 'Do you want to proceed?' })
    snap.sessions = [s]
    fy.sessionTurn(s, 'question')
    expect(fy.feed().items).toMatchObject([{ id: 's:s1', kind: 'session', tone: 'question', text: 'Do you want to proceed?', reply: 'session' }])
    expect(fy.feed().items.filter((i) => i.kind === 'alert')).toEqual([])
    snap.sessions = [session({ status: 'working' })]
    expect(fy.feed().items).toEqual([])
    threads.s1 = [says('Proceeded, all good.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(find(fy, 's:s1')).toMatchObject({ tone: 'result', text: 'Proceeded, all good.' })
  })

  it('a conversation watched in its own terminal is never a card: not while it runs, not once it is closed there', async () => {
    threads.s1 = [says('Shopping list now: milk, eggs, bread, coffee, tea.')]
    threads.s2 = [says('Shopping list now: milk, eggs, bread, coffee, tea.')]
    const terminal = { origin: 'terminal', hasScreen: false, cwd: '/home/u/notes' }
    snap.sessions = [session({ ...terminal, status: 'working', live: true, controllable: false, watchOnly: true })]
    const fy = make()
    fy.feed()
    await flush()
    // Closed: a finished conversation like another, and a never-watched one of the same shape is caught up.
    snap.sessions = [session({ ...terminal, status: 'done', live: false, controllable: true, lastActivityAt: T0 + MIN }), session({ ...terminal, id: 's2', status: 'done', live: false, controllable: true })]
    now = T0 + 2 * MIN
    fy.feed()
    await flush()
    fy.feed()
    expect(find(fy, 's:s1')).toBeUndefined()
    expect(find(fy, 's:s2')).toMatchObject({ tone: 'result' })
  })

  it('after a restart, a session already waiting or cut gets its item at the first read', () => {
    snap.sessions = [session({ status: 'needs_user', attention: undefined, lastActivityAt: T0 - 5 * MIN }), session({ id: 's2', status: 'interrupted', interrupted: { at: T0 - HOUR, reason: 'quota' } })]
    const fy = make()
    const items = fy.feed().items
    expect(items.map((i) => [i.id, i.tone, i.text, i.at])).toEqual([
      ['s:s1', 'question', M.en.waiting, T0 - 5 * MIN],
      ['s:s2', 'alert', 'Paused mid-work (usage limit reached). My work is kept: pick me back up whenever you like.', T0 - HOUR],
    ])
    expect(items[1].actions).toEqual([{ id: 'resume', label: 'Resume' }])
    expect(fy.feed('fr' as never, 'fr').items[1]).toMatchObject({ text: 'En pause en plein travail (limite d’usage atteinte). Mon travail est gardé : reprends-moi quand tu veux.', actions: [{ id: 'resume', label: 'Reprendre' }] })
    // Dismissed: the same question does not come back at the next read.
    fy.dismiss('s:s1')
    expect(ids(fy)).toEqual(['s:s2'])
    expect(ids(make())).toEqual(['s:s2'])
  })

  it('« resume » resumes the session and the item leaves; the cut said by core is the same episode', async () => {
    const s = session({ status: 'interrupted', interrupted: { at: T0 - MIN, reason: 'auth' }, lastActivityAt: T0 - MIN })
    snap.sessions = [s]
    const fy = make()
    fy.sessionTurn(s, 'cut')
    const rev = fy.feed().rev
    fy.sessionTurn(s, 'cut')
    expect(fy.feed().rev).toBe(rev)
    await fy.act('s:s1', 'resume')
    expect(host.resume).toHaveBeenCalledWith('s1')
    expect(fy.feed().items).toEqual([])
    await expect(fy.act('s:s1', 'resume')).rejects.toThrow(M.en.notFound)
  })
})

// ---------------------------------------------------------------- mail

describe('mail', () => {
  const mail = { author: 'marlow', subject: 'menu  done', text: 'Hi,\n\n> you asked for the menu\nThe menu is in, with the three buttons.\nMore below.\n', target: 'weevboss', mid: '<m1@example.com>', address: 'marlow@example.com' }

  it('records who, the subject, the first line that says something and the whole text', () => {
    const fy = make()
    fy.mail(mail)
    const [item] = fy.feed().items
    expect(item).toMatchObject({ kind: 'mail', tone: 'neutral', who: 'marlow', title: 'menu done', text: 'The menu is in, with the three buttons.', body: mail.text.trim(), open: { page: 'boss' } })
    expect(firstLine('Bonjour Alex,\n\n' + 'a'.repeat(300))).toHaveLength(140)
    // The user's own mail (no author) is not news to them.
    fy.mail({ ...mail, author: '', mid: '<own@x>' })
    expect(fy.feed().items).toHaveLength(1)
    // Once the session exists, the same mail points at it.
    snap.sessions = [session()]
    fy.mail({ ...mail, target: 's1' })
    expect(fy.feed().items).toMatchObject([{ id: item.id, open: { page: 'session', id: 's1' }, sessionId: 's1', projectId: 'myshop' }])
  })

  it('the sender address stays on the server: in the file, never in what the app reads', () => {
    const write = vi.fn(async () => true)
    const fy = make({ mail: () => ({ write }) })
    fy.mail(mail)
    expect(fs.readFileSync(fy.file, 'utf8')).toContain('marlow@example.com')
    const read = JSON.stringify([fy.feed(), fy.feed(now, 'fr'), fy.recent(['mail']), fy.mark(snap)])
    expect(read).not.toContain('marlow@example.com')
    expect(read).not.toContain('<m1@example.com>')
    expect(read).not.toContain('"mail":{')
  })

  it('the curator may give a mail a short line: shown instead of the first line, the whole mail kept; only raw unseen mails are offered', () => {
    const fy = make()
    fy.mail(mail)
    fy.mail({ ...mail, mid: '<m2@example.com>', text: 'One line only.' })
    const [raw] = fy.rawMails()
    expect(fy.rawMails()).toHaveLength(1)
    expect(raw).toEqual({ id: raw.id, who: 'marlow', subject: 'menu done', text: mail.text.trim() })
    expect(JSON.stringify(raw)).not.toContain('marlow@example.com')
    fy.mailLine(raw.id, '  the menu is in,   three buttons ', 'en')
    expect(find(fy, raw.id)).toMatchObject({ text: 'the menu is in, three buttons', body: mail.text.trim() })
    expect(fy.feed(now, 'fr').items.find((i) => i.id === raw.id)?.text).toBe('the menu is in, three buttons')
    expect(fy.rawMails()).toEqual([])
    // Tried without a line worth keeping: the first line stays and the mail is not offered again; a seen mail never is.
    fy.mail({ ...mail, mid: '<m3@example.com>' })
    const [next] = fy.rawMails()
    fy.mailLine(next.id, null)
    expect(find(fy, next.id)?.text).toBe('The menu is in, with the three buttons.')
    expect(fy.rawMails()).toEqual([])
    fy.mail({ ...mail, mid: '<m4@example.com>' })
    fy.seen([fy.rawMails()[0].id])
    expect(fy.rawMails()).toEqual([])
  })

  it('a reply goes by mail to the author in the same thread; without a bridge the item has no reply', async () => {
    const write = vi.fn(async (_o: { to: string; subject: string; text: string; inReplyTo: string; author: string; target: string }) => true)
    let out: { write: typeof write } | null = null
    const fy = make({ mail: () => out })
    fy.mail(mail)
    const id = fy.feed().items[0].id
    expect(fy.feed().items[0].reply).toBeUndefined()
    await expect(fy.reply(id, 'thanks')).rejects.toThrow(M.en.mailOff)
    out = { write }
    expect(fy.feed().items[0].reply).toBe('mail')
    await fy.reply(id, ' thanks ')
    expect(write).toHaveBeenCalledWith({ to: 'marlow@example.com', subject: 'menu  done', text: 'thanks', inReplyTo: '<m1@example.com>', author: 'marlow', target: 'weevboss' })
    expect(host.sendMain).not.toHaveBeenCalled()
    write.mockResolvedValueOnce(false)
    await expect(fy.reply(id, 'again')).rejects.toThrow(M.en.noReply)
  })
})

// ---------------------------------------------------------------- weevboss's posts

describe('posts', () => {
  it('a post: weevboss by default, capped, two buttons at most, their briefs never sent to the app', () => {
    const fy = make()
    const item = fy.post(`  ${'w'.repeat(1500)}  `, [{ label: 'Ship it', brief: 'merge and deploy. Then run the release script in ~/x and tell the user' }, { label: 'x', brief: '' }, { label: 'B', brief: 'b' }, { label: 'C', brief: 'c' }, { label: 'D', brief: 'd' }])
    // A shorthand label is said with its brief's first plain sentence; the rest of the brief stays on the server.
    expect(item).toMatchObject({ kind: 'boss', who: 'weevboss', reply: 'boss', open: { page: 'boss' }, actions: [{ id: 'a1', label: 'Merge and deploy' }, { id: 'a2', label: 'B' }] })
    expect(item.actions).toHaveLength(2)
    expect(item.text).toHaveLength(1200)
    expect(JSON.stringify(fy.feed())).not.toContain('release script')
    expect(fy.post('from a friend', undefined, 'marlow').who).toBe('marlow')
    expect(() => fy.post('   ')).toThrow(M.en.emptyText)
  })

  it('a button with an op acts here (the cost optimiser), never through weevboss, once', async () => {
    const op = vi.fn(async () => undefined)
    const fy = make({ op })
    const item = fy.add({ id: 'cost:model:s1', kind: 'improve', who: 'weevils', text: 'Switch to Sonnet?', actions: [{ label: 'Switch to Sonnet', brief: 'switch s1 to sonnet', op: 'model:s1:sonnet' }] })!
    expect(JSON.stringify(item.actions)).not.toContain('model:s1')
    await fy.act(item.id, 'a1')
    expect(op).toHaveBeenCalledWith('model:s1:sonnet')
    expect(host.sendMain).not.toHaveBeenCalled()
    await expect(fy.act(item.id, 'a1')).rejects.toThrow(M.en.notFound)
  })

  it('weevils’ own question cards keep three taps (keep my version, take the new one, rebuild); any other post two', async () => {
    const op = vi.fn(async () => undefined)
    const fy = make({ op })
    const three = [{ label: 'Keep my version', brief: 'mine', op: 'update:mine' }, { label: 'Take the new one', brief: 'new', op: 'update:drop' }, { label: 'Rebuild my change', brief: 'rebuild', op: 'update:rebuild' }]
    const item = fy.add({ id: 'update-ask:conflict:x', kind: 'boss', title: 'There’s a weevils update (1.2)', text: 'It changes the same place as your change.', actions: three })!
    expect(item.actions?.map((a) => a.label)).toEqual(['Keep my version', 'Take the new one', 'Rebuild my change'])
    await fy.act(item.id, 'a3', undefined, undefined, 'user')
    expect(op).toHaveBeenCalledWith('update:rebuild')
    const plain = fy.add({ id: 'p3', kind: 'boss', text: 'Three plain buttons', actions: three.map(({ label, brief }) => ({ label, brief })) })!
    expect(plain.actions).toHaveLength(2)
  })

  it('« Update and keep / drop my changes » (updates held back by their own changes): only the person’s own tap acts', async () => {
    const op = vi.fn(async () => undefined)
    const fy = make({ op })
    const item = fy.add({ id: 'update-stuck:own-changes:1', kind: 'boss', who: 'weevils', title: 'Updates are paused because of your changes', text: 'Since 1 December…', open: { page: 'version' }, actions: [{ label: 'Update and keep my changes', brief: 'keep', op: 'update:keep' }, { label: 'Update without my changes', brief: 'drop', op: 'update:drop' }] })!
    expect(JSON.stringify(item.actions)).not.toContain('update:')
    await expect(fy.act(item.id, 'a2')).rejects.toThrow(M.en.noAction)
    expect(op).not.toHaveBeenCalled()
    await fy.act(item.id, 'a2', undefined, undefined, 'user')
    expect(op).toHaveBeenCalledWith('update:drop')
    expect(host.sendMain).not.toHaveBeenCalled()
    await expect(fy.act(item.id, 'a1', undefined, undefined, 'user')).rejects.toThrow(M.en.notFound)
  })

  it('« Land it » under an automation’s work: the person’s own tap hands the run’s session to them with the brief; any other caller is refused', async () => {
    const op = vi.fn(async () => undefined)
    const fy = make({ op })
    const item = fy.add({ id: 'auto-land:x:1', kind: 'boss', who: 'weevils', title: '"Fix" is waiting for your OK', text: 'Its changes touch the server.', open: { page: 'session', id: 'run-s' }, actions: [{ label: 'Land it', brief: 'Land this work.', op: 'land:run-s' }] })!
    await expect(fy.act(item.id, 'a1')).rejects.toThrow(M.en.noAction)
    expect(host.send).not.toHaveBeenCalled()
    await fy.act(item.id, 'a1', undefined, undefined, 'user')
    expect(host.send).toHaveBeenCalledWith('run-s', 'Land this work.', undefined, undefined, 'user')
    expect(op).not.toHaveBeenCalled()
    expect(host.sendMain).not.toHaveBeenCalled()
  })

  it('a tapped button sends once and becomes a link to the existing work', async () => {
    const fy = make()
    const { id } = fy.post('Three things are ready.', [{ label: 'Ship it', brief: 'merge and deploy' }])
    await expect(fy.act(id, 'a9')).rejects.toThrow(M.en.noAction)
    await fy.act(id, 'a1', undefined, 'fr')
    expect(host.sendMain).toHaveBeenCalledWith('Vas-y : Ship it', M.fr.actBrief('Three things are ready.', 'merge and deploy'))
    expect(find(fy, id)).toMatchObject({ actions: [], work: { status: 'requested', open: { page: 'boss' } } })
    await expect(fy.act(id, 'a1')).resolves.toMatchObject({ existing: true, open: { page: 'boss' } })
    expect(host.sendMain).toHaveBeenCalledTimes(1)
  })

  it('on a card with two buttons, the tapped one becomes « sent » then the answer, the other one stays', async () => {
    const fy = make()
    const { id } = fy.post('Two cleanups are possible.', [{ label: 'Prune 36 branches', brief: 'prune the merged branches' }, { label: 'Neutralize the data file', brief: 'neutralize the data file' }])
    await expect(fy.act(id, 'a1', undefined, 'en')).resolves.toMatchObject({ existing: false, open: { page: 'boss' } })
    expect(find(fy, id)).toMatchObject({ open: { page: 'boss' }, work: { status: 'requested', open: { page: 'boss' } }, actions: [{ id: 'a2', label: 'Neutralize the data file' }] })
    transcripts.set('boss', { messages: [
      { id: 'u1', role: 'user', text: 'Go ahead: Prune 36 branches', at: now },
      { id: 'a1', role: 'assistant', text: 'Done: 36 branches pruned.', at: now + 1000 },
    ] } as never)
    expect(find(fy, id)?.work?.reply).toBe('Done: 36 branches pruned.')
  })

  it('an action handed to weevboss never opens weevboss as a session page, and its answer lands on the card', async () => {
    const fy = make()
    const { id } = fy.post('Your demo is live.', [{ label: 'Draft launch tweet', brief: 'write the tweet' }])
    await expect(fy.act(id, 'a1', undefined, 'en')).resolves.toMatchObject({ existing: false, open: { page: 'boss' } })
    expect(find(fy, id)).toMatchObject({ open: { page: 'boss' }, work: { status: 'requested', open: { page: 'boss' } } })
    expect(find(fy, id)?.work?.reply).toBeUndefined()
    transcripts.set('boss', { messages: [
      { id: 'u1', role: 'user', text: 'Go ahead: Draft launch tweet ⟦weevils — note⟧', at: now },
      { id: 'a1', role: 'assistant', text: 'Here is a draft:\n\nweevils is open source.', at: now + 1000 },
    ] } as never)
    expect(find(fy, id)?.work).toMatchObject({ open: { page: 'boss' }, reply: 'Here is a draft:\n\nweevils is open source.' })
    // An older conversation of weevboss is weevboss too.
    host.sendMain.mockResolvedValueOnce({ id: 'old-boss-thread' })
    Object.assign(host, { isBossThread: (sid: string) => sid === 'old-boss-thread' })
    const other = fy.post('Another one.', [{ label: 'Do the other thing', brief: 'other' }])
    await expect(fy.act(other.id, 'a1', undefined, 'en')).resolves.toMatchObject({ open: { page: 'boss' } })
  })

  it('a reply is a real message to weevboss, with the post as a hidden note', async () => {
    const fy = make()
    const { id } = fy.post('Three things are ready.')
    await fy.reply(id, 'which ones?')
    expect(host.sendMain).toHaveBeenCalledWith('which ones?', M.en.replyBrief('Three things are ready.'))
    expect(find(fy, id)?.seen).toBe(true)
    await expect(fy.reply(id, '  ')).rejects.toThrow(M.en.emptyText)
  })

  it('does not offer an unsendable reply while the session channel is unavailable', async () => {
    const s = session({ controllable: false })
    snap.sessions = [s]
    threads.s1 = [says('The preview is ready.')]
    const fy = make()
    fy.sessionTurn(s, 'result')
    await flush()
    expect(find(fy, 's:s1')?.reply).toBeUndefined()
    s.controllable = true
    expect(find(fy, 's:s1')?.reply).toBe('session')
  })

  it('a word written under a session result goes straight back to that session, as the person, the post quoted on top', async () => {
    const fy = make()
    threads.s1 = [says('Done.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    await fy.reply('s:s1', 'and the tests?', undefined, 'user')
    expect(host.sendMain).not.toHaveBeenCalled()
    expect(host.send).toHaveBeenCalledWith('s1', expect.stringMatching(/^> .+\n\nand the tests\?$/), undefined, undefined, 'user')
  })

  it('a post or a picture from a session belongs to it (its id from the command), and the reply goes back there', async () => {
    const s = session()
    snap.sessions = [s]
    const fy = make()
    const item = fy.post('The red bubble is live.', undefined, 'agent', undefined, 'Red bubble', 's1')
    expect(item).toMatchObject({ sessionId: 's1', reply: 'session', open: { page: 'session', id: 's1' } })
    await fy.reply(item.id, 'no underline please', undefined, 'user')
    expect(host.send).toHaveBeenCalledWith('s1', '> Red bubble\n\nno underline please', undefined, undefined, 'user')
    expect(host.sendMain).not.toHaveBeenCalled()
    // An unknown id, or none: weevboss's post, the reply goes to weevboss as before.
    expect(fy.post('Hello.', undefined, undefined, undefined, undefined, 'nope')).toMatchObject({ reply: 'boss', open: { page: 'boss' } })
  })

  it('a shorthand button is said in plain words; a label that already says it stays', async () => {
    const { humanLabel } = await import('./foryou.ts')
    expect(humanLabel('Fix stop check', 'Walk through the new first launch myself and fix what breaks. Report back.')).toBe('Walk through the new first launch myself and fix what breaks')
    expect(humanLabel('Keep all six commands allowed', 'apply the allow-list')).toBe('Keep all six commands allowed')
    // Nothing technical leaks from a brief: the shorthand stays rather than a path or an id.
    expect(humanLabel('Fix it', 'run ~/x/fix.sh on 4b5cf1d6 now')).toBe('Fix it')
  })

  it('the seam for generated items: language kept, visible in every language, « more » waits for the curator', async () => {
    const fy = make()
    const item = fy.add({ kind: 'insight', projectId: 'myshop', text: 'Vite pré-bundle les dépendances.', more: true, lang: 'fr' })!
    expect(fy.feed().items).toMatchObject([{ id: item.id, localization: { status: 'pending', target: 'en' } }])
    expect(fy.mark(snap).unseen).toBe(1)
    expect(fy.feed(now, 'fr').items).toMatchObject([{ id: item.id, kind: 'insight', more: true }])
    await expect(fy.more(item.id)).rejects.toThrow(M.en.noMore)
    fy.curator = { more: vi.fn(async () => ' Longer answer. ') }
    expect(await fy.more(item.id)).toBe('Longer answer.')
    expect(await fy.more(item.id)).toBe('Longer answer.')
    expect(fy.curator.more).toHaveBeenCalledTimes(1)
    expect(fy.feed(now, 'fr').items[0].moreText).toBe('Longer answer.')
    expect(fy.recent(['insight'])).toHaveLength(1)
    expect(fy.wanted()).toBe(true)
  })

  it('a generated item written again under the same id is fresh and unseen; dismissed, it stays dismissed', () => {
    const fy = make()
    const bars = (value: number) => fy.add({ id: 'stat:today', kind: 'stat', text: 'Where the day stands', gauges: [{ label: 'week', value, max: 100, shown: `${value}%` }] })
    bars(40)
    fy.seen(['stat:today'])
    now += HOUR
    bars(55)
    expect(fy.feed().items.filter((i) => i.kind === 'stat')).toMatchObject([{ id: 'stat:today', at: now, gauges: [{ value: 55 }] }])
    expect(find(fy, 'stat:today')?.seen).toBeUndefined()
    fy.dismiss('stat:today')
    expect(bars(70)).toBeNull()
    expect(find(fy, 'stat:today')).toBeUndefined()
  })
})

// ---------------------------------------------------------------- media

describe('media', () => {
  it('« weevils show »: the item finds its session by folder; files shown within two minutes join it', () => {
    const fy = make()
    snap.sessions = [session({ id: 'old', lastActivityAt: T0 - HOUR }), session({ lastActivityAt: T0 }), session({ id: 'other', cwd: '/home/u/projects/site' })]
    for (const f of ['a.png', 'b.mp4', 'c.png']) shelf.known.add(`/home/u/projects/myshop/out/${f}`)
    const a = fy.addMedia({ path: 'a.png', caption: 'The new menu', cwd: '/home/u/projects/myshop/out' })
    expect(a).toMatchObject({ kind: 'media', tone: 'result', who: 'session', sessionId: 's1', projectId: 'myshop', title: 'The new menu', reply: 'session', open: { page: 'session', id: 's1' } })
    expect(a.media).toHaveLength(1)
    fy.seen([a.id])
    now = T0 + MIN
    const b = fy.addMedia({ path: 'b.mp4', cwd: '/home/u/projects/myshop/out' })
    expect(b.id).toBe(a.id)
    expect(b.media?.map((m) => m.type)).toEqual(['image', 'video'])
    expect(b).toMatchObject({ title: 'The new menu', at: T0 + MIN })
    expect(b.seen).toBeUndefined()
    now = T0 + MIN + MEDIA_JOIN_MS + 1
    expect(fy.addMedia({ path: 'c.png', cwd: '/home/u/projects/myshop/out' }).id).not.toBe(a.id)
    expect(() => fy.addMedia({ path: 'nope.png', cwd: '/home/u/projects/myshop' })).toThrow('not a file weevils can show')
  })

  it('a post shows where its result lives: --link on show and post, weevils link afterwards, never a localhost link', () => {
    const fy = make()
    snap.sessions = [session({ lastActivityAt: T0 })]
    shelf.known.add('/home/u/projects/myshop/out/site.png')
    const a = fy.addMedia({ path: 'site.png', caption: 'The new chat', cwd: '/home/u/projects/myshop/out', link: { url: 'https://new-site.example.com', label: '' } })
    expect(a.link).toEqual({ url: 'https://new-site.example.com/' })
    expect(fy.post('Prices come from the sheet now.', undefined, undefined, undefined, 'The menu is live', undefined, { url: 'https://shop.example.com/menu', label: 'The menu' }).link).toEqual({ url: 'https://shop.example.com/menu', label: 'The menu' })
    expect(() => fy.addMedia({ path: 'site.png', cwd: '/home/u/projects/myshop/out', link: { url: 'http://localhost:5173' } })).toThrow(M.en.linkLocal)
    expect(() => fy.post('hi', undefined, undefined, undefined, undefined, undefined, { url: 'not a url' })).toThrow(M.en.linkBad)
    const b = fy.post('An older post')
    expect(b.link).toBeUndefined()
    expect(fy.setLink(b.id, { url: 'https://new-site.example.com/menu', label: 'The site' })!.link).toEqual({ url: 'https://new-site.example.com/menu', label: 'The site' })
    expect(find(fy, b.id)?.link?.label).toBe('The site')
    expect(() => fy.setLink(b.id, { url: 'http://127.0.0.1:4179/' })).toThrow(M.en.linkLocal)
    expect(() => fy.setLink('nope', { url: 'https://x.dev' })).toThrow(M.en.notFound)
    // weevboss reads where each session's result lives: the session's newest post with a link.
    expect(fy.sessionLinks().get('s1')).toEqual({ url: 'https://new-site.example.com/' })
    expect(fy.sessionLinks().size).toBe(1)
  })

  it('a theme link makes the post offer the theme, beside its own link; a theme the running app lacks keeps the post unseen until it is live', () => {
    const live = new Set(['zen', 'dark'])
    const fy = make({ liveThemes: () => live })
    snap.sessions = [session({ lastActivityAt: T0 })]
    shelf.known.add('/home/u/projects/myshop/out/zen.png')
    // A theme the app has: shown at once, with the theme to try and no address in its place.
    const a = fy.addMedia({ path: 'zen.png', caption: 'The zen theme', cwd: '/home/u/projects/myshop/out', link: { url: 'https://weevils.example.com/#theme=zen' } })
    expect(a).toMatchObject({ themes: ['zen'] })
    expect(a.link).toBeUndefined()
    // Added afterwards with a bare hash: the post keeps its own link.
    const b = fy.post('Two themes.', undefined, undefined, undefined, 'New themes', undefined, { url: 'https://weevils.example.com/p/library/themes' })
    expect(fy.setLink(b.id, { url: '#theme=zen,dark' })).toMatchObject({ themes: ['zen', 'dark'], link: { url: 'https://weevils.example.com/p/library/themes' } })
    // One the running app does not have yet: stored, never shown, and the caller is told it waits.
    const waits = fy.post('Departures is a station board at night.', undefined, undefined, undefined, 'New theme', undefined, '#theme=departures')
    expect(waits).toBeNull()
    expect(ids(fy).some((i) => find(fy, i)?.themes?.includes('departures'))).toBe(false)
    // It lands and both apps are rebuilt: the post appears by itself, as of now.
    now = T0 + HOUR
    live.add('departures')
    const shown = fy.feed().items.find((i) => i.themes?.includes('departures'))
    expect(shown).toMatchObject({ title: 'New theme', at: T0 + HOUR, themes: ['departures'] })
    expect(shown?.seen).toBeUndefined()
    // A theme link stored as a post's link by an earlier version reads as its themes, never as an address.
    const old = fy.post('An older theme post.')
    ;(fy as unknown as { s: { items: { id: string; link?: { url: string } }[] } }).s.items.find((i) => i.id === old.id)!.link = { url: 'https://weevils.example.com/#theme=dark' }
    expect(find(fy, old.id)).toMatchObject({ themes: ['dark'] })
    expect(find(fy, old.id)?.link).toBeUndefined()
    // No app built here (a dev server): nothing can be said, nothing is held.
    expect(make({ file: path.join(dir, 'other.json') }).post('Any theme.', undefined, undefined, undefined, undefined, undefined, '#theme=anything')).toMatchObject({ themes: ['anything'] })
  })

  it("an automation's run that adds themes: its post carries them whatever it was told, waits for them to be live, then says it all", () => {
    const live = new Set(['zen'])
    const asked: string[] = []
    const fy = make({ liveThemes: () => live, addedThemes: (cwd) => (asked.push(cwd), ['departures', 'newsprint']) })
    const run = '/home/u/projects/.auto/weevils/themes'
    snap.sessions = [session({ id: 'run', cwd: run, lastActivityAt: T0 }), session({ id: 'mine', lastActivityAt: T0 })]
    shelf.known.add(`${run}/shots/both.png`)
    // The run posts before its branch landed: held, with the themes its worktree adds.
    expect(fy.addMedia({ path: 'shots/both.png', caption: 'Two new themes are ready: departures and newsprint.', cwd: run, source: 'run' })).toBeNull()
    expect(asked).toEqual([run])
    expect(fy.feed().items.some((i) => i.kind === 'media')).toBe(false)
    // A session that is not an automation's run is never asked what it adds.
    fy.post('A note.', undefined, undefined, undefined, undefined, 'mine')
    expect(asked).toEqual([run])
    // Not landed, or landed but not built: still nothing, and weevils has no post of the run to rely on.
    expect(fy.releaseThemes(['departures', 'newsprint'])).toBe(false)
    expect(fy.feed().items.some((i) => i.kind === 'media')).toBe(false)
    // On main and built: the run's post shows, carries the win, and stands for weevils' own line.
    now = T0 + HOUR
    live.add('departures').add('newsprint')
    expect(fy.releaseThemes(['departures', 'newsprint'], { id: 'land:abc', kind: 'land' })).toBe(true)
    expect(fy.feed().items.find((i) => i.kind === 'media')).toMatchObject({ themes: ['departures', 'newsprint'], at: T0 + HOUR, win: { id: 'land:abc', kind: 'land' } })
    // weevils' own line about a theme follows the same rule.
    expect(fy.add({ kind: 'boss', who: 'weevils', text: 'new theme woodblock is in your selector', themes: ['woodblock'] })).toBeNull()
    live.add('woodblock')
    expect(fy.feed().items.find((i) => i.themes?.includes('woodblock'))).toMatchObject({ who: 'weevils' })
  })

  it('a file belongs to the session that showed it: never to another one in the same folder, never joined under a new caption', () => {
    const fy = make()
    // Two agents in one checkout; the landing one runs through weevils' SDK pump only (its transcript says « sdk »).
    transcripts.set('lp', { headless: true })
    snap.sessions = [session({ id: 'lp', lastActivityAt: T0 - MIN }), session({ id: 'th', lastActivityAt: T0 })]
    for (const f of ['lp.mp4', 'thread.compare.png', 'more.png', 'x.png']) shelf.known.add(`/home/u/projects/myshop/${f}`)
    const cwd = '/home/u/projects/myshop'
    const a = fy.addMedia({ path: 'lp.mp4', caption: 'The new landing', cwd, source: 'lp', evidence: { limits: ['not tried in an in-app browser'] } })
    expect(a).toMatchObject({ sessionId: 'lp', title: 'The new landing' })
    now = T0 + 20_000
    const b = fy.addMedia({ path: 'thread.compare.png', caption: 'A conversation always shows its history', cwd, source: 'th' })
    expect(b.id).not.toBe(a.id)
    expect(b).toMatchObject({ sessionId: 'th', title: 'A conversation always shows its history' })
    expect(b.media).toHaveLength(1)
    expect(b.evidence?.limits ?? []).not.toContain('not tried in an in-app browser')
    // The same session, a new caption: a new post. No caption: the same post.
    now += 10_000
    const c = fy.addMedia({ path: 'more.png', caption: 'Something else', cwd, source: 'th' })
    expect(c.id).not.toBe(b.id)
    expect(fy.addMedia({ path: 'x.png', cwd, source: 'th' }).id).toBe(c.id)
    expect(find(fy, b.id)?.media).toHaveLength(1)
    // A caller that names a session this stream does not take is never given another one by its folder.
    const d = fy.addMedia({ path: 'x.png', caption: 'From a probe', cwd, source: 'unknown-session' })
    expect(d.sessionId).toBeUndefined()
  })

  it('one item holds six files at most; no session: weevboss from its folder, else weevils', () => {
    const fy = make()
    for (let i = 0; i < 8; i++) shelf.known.add(`/home/u/.local/share/weevils/orchestrateur/${i}.png`)
    const got = Array.from({ length: 8 }, (_, i) => fy.addMedia({ path: `${i}.png`, cwd: '/home/u/.local/share/weevils/orchestrateur' }))
    expect(got[5].media).toHaveLength(MAX_MEDIA)
    expect(got[6].id).not.toBe(got[0].id)
    expect(got[0]).toMatchObject({ who: 'weevboss', tone: 'neutral', reply: 'boss', open: { page: 'boss' } })
    shelf.known.add('/tmp/x.png')
    expect(fy.addMedia({ path: '/tmp/x.png', cwd: '/tmp' })).toMatchObject({ who: 'weevils' })
    expect(() => make({ shelf: null }).addMedia({ path: '/tmp/x.png' })).toThrow(M.en.noMedia)
  })
})

// ---------------------------------------------------------------- live items

describe('alerts', () => {
  const usage = (percent: number, resetsAt = T0 + HOUR): UsageInfo => ({
    claude: { ok: true, windows: [{ kind: 'session', percent, resetsAt }, { kind: 'week', percent: 40, resetsAt: null }], source: 't', at: T0 },
    codex: { ok: false, windows: [], source: 't', at: T0 },
  })

  it('a usage window at 85 % or more: asked in the background, shown at the next read, gone with its cause', async () => {
    let u = usage(92)
    const fy = make({ quotas: async () => u })
    // The read that asks never waits for the answer.
    expect(fy.feed().items).toEqual([])
    await flush()
    expect(host.bump).toHaveBeenCalled()
    const [a] = fy.feed().items
    expect(a).toMatchObject({ id: `alert:usage:claude:session::${T0 + HOUR}`, kind: 'alert', tone: 'alert', who: 'weevils', text: "You're at 92% of your Claude 5 h window. I’m easing off what can wait.", open: { page: 'usage' }, live: true, at: T0 })
    expect(fy.feed(now, 'fr').items[0].text).toBe('T’es à 92 % de ta fenêtre de 5 h Claude. Je lève le pied sur ce qui peut attendre.')
    expect(JSON.parse(fs.readFileSync(fy.file, 'utf8')).items).toEqual([])
    u = usage(12)
    now = T0 + REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(fy.feed().items).toEqual([])
  })

  it('automatic relay removes the current Claude quota warning and keeps it gone across reset jitter and restart', async () => {
    const u = usage(97)
    const fy = make({ quotas: async () => u })
    fy.feed()
    await flush()
    expect(fy.feed().items.some((i) => i.id.startsWith('alert:usage:claude:'))).toBe(true)
    snap.relay = { mode: 'auto', codex: true, switchAt: 97, plans: [] }
    expect(fy.feed().items.some((i) => i.id.startsWith('alert:usage:claude:'))).toBe(false)
    u.claude.windows[0].resetsAt! += 17
    now += REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(fy.feed().items.some((i) => i.id.startsWith('alert:usage:claude:'))).toBe(false)
    const again = make({ quotas: async () => u })
    again.feed()
    await flush()
    expect(again.feed().items.some((i) => i.id.startsWith('alert:usage:claude:'))).toBe(false)
    snap.relay.codex = false
    expect(again.feed().items.some((i) => i.id.startsWith('alert:usage:claude:'))).toBe(true)
  })

  it('automatic relay preserves Codex quota warnings and model-specific Claude warnings', async () => {
    const u = usage(97)
    u.claude.windows = [{ kind: 'model', label: 'Fable', percent: 100, resetsAt: T0 + HOUR }]
    u.codex = { ok: true, source: 't', at: T0, windows: [{ kind: 'week', percent: 98, resetsAt: T0 + HOUR }] }
    snap.relay = { mode: 'auto', codex: true, switchAt: 97, plans: [] }
    const fy = make({ quotas: async () => u })
    fy.feed()
    await flush()
    expect(fy.feed().items.filter((i) => i.kind === 'alert')).toHaveLength(2)
  })

  it('a machine saturated twice in a row, a full disk, a machine offline for two minutes, a failed auto task', async () => {
    let states: MachineState[] = [{ id: 'test', name: 'vps', level: 'crit', disk: 93 }]
    const fy = make({ machines: async () => states })
    snap.machines.push({ id: 'pc', name: 'pc', online: false })
    snap.optimizers = [optimizer({ id: 'bad', state: 'failed', endedAt: T0 - HOUR, lastEvent: 'stopped after 2 h' }), optimizer({ id: 'old', state: 'failed', endedAt: T0 - 25 * HOUR })]
    fy.feed()
    await flush()
    // One peak is not an alert; the tunnel may hiccup.
    expect(ids(fy)).toEqual(['alert:disk:test'])
    expect(find(fy, 'alert:auto:bad')).toBeUndefined()
    now = T0 + REFRESH_MS + 1
    fy.feed()
    await flush()
    // The only machine that answers is saturated: every machine is full, said with what happens then.
    expect(ids(fy).sort()).toEqual(['alert:disk:test', 'alert:machines-full', 'alert:offline:pc'])
    expect(find(fy, 'alert:machines-full')).toMatchObject({ text: 'vps is at full capacity: new sessions still start, tests and builds wait their turn.', open: { page: 'machine' } })
    expect(find(fy, 'alert:offline:pc')).toMatchObject({ text: "I can't reach pc anymore.", open: { page: 'machine' }, at: T0 })
    expect(now - T0).toBeGreaterThanOrEqual(OFFLINE_AFTER_MS)
    states = [{ id: 'test', name: 'vps', level: 'ok', disk: 40 }]
    snap.machines[1].online = true
    snap.optimizers = []
    now += REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(fy.feed().items).toEqual([])
  })

  it('a saturated machine while another takes the new work: no warning, one calm line that is never news', async () => {
    let states: MachineState[] = [{ id: 'test', name: 'vps', level: 'crit' }, { id: 'pc', name: 'laptop', level: 'ok' }]
    snap.machines.push({ id: 'pc', name: 'laptop', online: true })
    const fy = make({ machines: async () => states })
    fy.feed()
    await flush()
    now = T0 + REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(ids(fy)).toEqual([POOL_LINE])
    expect(find(fy, POOL_LINE)).toMatchObject({ kind: 'insight', tone: 'neutral', text: 'New work goes to laptop while vps is busy.', seen: true })
    expect(fy.feed().items.some((i) => /out of breath/.test(i.text))).toBe(false)
    expect(fy.mark(snap).unseen).toBe(0)
    expect(fy.feed(now, 'fr').items[0].text).toBe('Tant que vps tourne à fond, le nouveau travail part sur laptop.')
    // laptop full too: one alert for all, with what happens then.
    states = [{ id: 'test', name: 'vps', level: 'crit' }, { id: 'pc', name: 'laptop', level: 'crit' }]
    now += REFRESH_MS + 1
    fy.feed()
    await flush()
    now += REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(ids(fy)).toEqual(['alert:machines-full'])
    expect(find(fy, 'alert:machines-full')!.text).toBe('Every machine is at full capacity (vps and laptop): new sessions go to the least busy one, tests and builds wait their turn.')
    // Both cool again: nothing.
    states = [{ id: 'test', name: 'vps', level: 'ok' }, { id: 'pc', name: 'laptop', level: 'warn' }]
    now += REFRESH_MS + 1
    fy.feed()
    await flush()
    expect(fy.feed().items).toEqual([])
  })

  it('the other machine cannot take the work (turned off, signed out of Claude): the saturated one is an alert', async () => {
    const states: MachineState[] = [{ id: 'test', name: 'vps', level: 'crit' }, { id: 'pc', name: 'laptop', level: 'ok' }]
    for (const pc of [{ off: true }, { claude: { installed: true, logged: false } }]) {
      snap.machines = [{ id: 'test', name: 'vps', online: true }, { id: 'pc', name: 'laptop', online: true, ...pc }]
      now = T0
      const fy = make({ machines: async () => states })
      fy.feed()
      await flush()
      now = T0 + REFRESH_MS + 1
      fy.feed()
      await flush()
      expect(ids(fy)).toEqual(['alert:machines-full'])
      expect(find(fy, 'alert:machines-full')!.text).toBe('vps is at full capacity: new sessions still start, tests and builds wait their turn.')
    }
  })

  it('seen and dismissed are kept by id, across a restart, while the cause lasts', async () => {
    const machines = async (): Promise<MachineState[]> => [{ id: 'one', level: 'ok', name: 'one', disk: 96 }, { id: 'two', level: 'ok', name: 'two', disk: 94 }]
    const fy = make({ machines })
    fy.feed()
    await flush()
    expect(fy.mark(snap).unseen).toBe(2)
    fy.seen(['alert:disk:one'])
    expect(fy.dismiss('alert:disk:two')).toBe(true)
    expect(fy.dismiss('alert:disk:never')).toBe(false)
    const again = make({ machines })
    again.feed()
    await flush()
    expect(again.feed().items).toMatchObject([{ id: 'alert:disk:one', seen: true }])
    expect(again.mark(snap).unseen).toBe(0)
  })
})

describe('proposals', () => {
  it('never offers an incomplete creation conversation for approval', async () => {
    snap.optimizers = [optimizer({ draft: true })]
    const fy = make()
    expect(fy.feed().items.find((i) => i.id === 'proposals')).toBeUndefined()
    await expect(fy.act('proposals', 'accept', 'o:o1')).rejects.toThrow(M.en.cardGone)
  })

  const unmanaged = () => session({ id: 'u1', title: 'left open', controllable: false, status: 'idle', lastActivityAt: T0 - 13 * HOUR })
  const tips: ForYouDeps['tips'] = (s, at) => ({ snap: s, now: at, loads: [], dictation: false, reapMs: 24 * HOUR })

  it('one item: proposed auto tasks first, then the tips that act on the server or through weevboss; four cards at most', () => {
    const fy = make({ tips })
    expect(fy.feed().items.filter((i) => !i.id.startsWith('auto:proposed:'))).toEqual([])
    snap.optimizers = [optimizer(), optimizer({ id: 'o2', title: 'Watch fairs', kind: 'watch' }), optimizer({ id: 'run', state: 'running' }), optimizer({ id: 'q', state: 'queued' })]
    snap.sessions = [unmanaged(), session({ id: 'i1', status: 'done', lastActivityAt: T0 - 13 * HOUR })]
    const p = fy.feed().items.find((i) => i.id === 'proposals')!
    expect(p).toMatchObject({ id: 'proposals', kind: 'proposals', who: 'weevils', live: true, text: 'I have 4 ideas for you', at: T0 })
    // Tips that only open a page of the app (no dictation, one machine) stay in the app.
    expect(p.cards?.map((c) => [c.id.slice(0, 2), c.source, c.kind])).toEqual([['o:', 'optimizer', 'tests'], ['o:', 'optimizer', 'watch'], ['t:', 'tip', 'idle-sessions'], ['t:', 'tip', 'idle-unmanaged']])
    expect(p.cards?.[2]).toMatchObject({ title: TM.en.idleSessions(1, true), accept: TM.en.closeThem(1) })
    expect(fy.feed().pulse.auto).toBe(2)
    snap.optimizers.push(optimizer({ id: 'o3' }), optimizer({ id: 'o4' }), optimizer({ id: 'o5' }))
    expect(fy.feed().items.find((i) => i.id === 'proposals')!.cards).toHaveLength(MAX_CARDS)
    expect(fy.feed(now, 'fr').items.find((i) => i.id === 'proposals')!.text).toBe('J’ai 4 idées pour toi')
  })

  it('accept / refuse go through the auto band; an answered card never comes back, even after a restart', async () => {
    const auto = { accept: vi.fn(() => true), refuse: vi.fn(() => true) }
    const fy = make({ tips, optimizers: () => auto })
    snap.optimizers = [optimizer(), optimizer({ id: 'o2' })]
    await fy.act('proposals', 'accept', 'o:o1')
    expect(auto.accept).toHaveBeenCalledWith('o1')
    // The band still says « proposed » until its next tick: the card is already gone.
    expect(fy.feed().items.find((i) => i.id === 'proposals')!.cards?.map((c) => c.id)).toEqual(['o:o2'])
    await fy.act('proposals', 'refuse', 'o:o2')
    expect(auto.refuse).toHaveBeenCalledWith('o2')
    expect(fy.feed().items.filter((i) => !i.id.startsWith('auto:proposed:'))).toEqual([])
    expect(make({ tips }).feed().items.filter((i) => !i.id.startsWith('auto:proposed:'))).toEqual([])
    await expect(fy.act('proposals', 'accept', 'o:o1')).rejects.toThrow(M.en.cardGone)
    auto.accept.mockReturnValueOnce(false)
    snap.optimizers = [optimizer({ id: 'o9' })]
    await expect(fy.act('proposals', 'accept', 'o:o9')).rejects.toThrow(M.en.cardGone)
    await expect(fy.act('proposals', 'launch', 'o:o9')).rejects.toThrow(M.en.noAction)
  })

  it('a tip accepted runs on the server or goes to weevboss; refused, it is only remembered', async () => {
    const fy = make({ tips })
    snap.sessions = [unmanaged(), session({ id: 'i1', status: 'done', lastActivityAt: T0 - 13 * HOUR }), session({ id: 'i2', status: 'idle', lastActivityAt: T0 - 14 * HOUR })]
    const cards = fy.feed().items.find((i) => i.id === 'proposals')!.cards!
    const closing = cards.find((c) => c.kind === 'idle-sessions')!
    const asking = cards.find((c) => c.kind === 'idle-unmanaged')!
    await fy.act('proposals', 'accept', closing.id)
    expect(host.close.mock.calls.map((c) => c[0]).sort()).toEqual(['i1', 'i2'])
    await fy.act('proposals', 'refuse', asking.id)
    expect(host.sendMain).not.toHaveBeenCalled()
    expect(fy.feed().items.filter((x) => x.kind !== 'session' && !x.id.startsWith('auto:proposed:'))).toEqual([])
    // Another situation, another card: accepted, weevboss gets the prepared message.
    snap.sessions.push(session({ id: 'u2', controllable: false, status: 'idle', lastActivityAt: T0 - 20 * HOUR }))
    const next = fy.feed().items.find((i) => i.id === 'proposals')!.cards!.find((c) => c.kind === 'idle-unmanaged')!
    await fy.act('proposals', 'accept', next.id)
    expect(host.sendMain).toHaveBeenCalledTimes(1)
    expect(host.sendMain.mock.calls[0][0]).toContain('left open')
  })

  it('dismissed, the band comes back unseen when a new card arrives', () => {
    const fy = make()
    snap.optimizers = [optimizer()]
    fy.feed()
    fy.seen(['proposals'])
    fy.dismiss('proposals')
    expect(fy.feed().items.filter((x) => x.kind !== 'session' && !x.id.startsWith('auto:proposed:'))).toEqual([])
    now = T0 + HOUR
    snap.optimizers.push(optimizer({ id: 'o2' }))
    const p = fy.feed().items.find((i) => i.id === 'proposals')!
    expect(p).toMatchObject({ id: 'proposals', at: T0 + HOUR })
    expect(p.seen).toBeUndefined()
  })

  it('one-off tasks stay within reach of the stream, however many newer items came in (r34)', () => {
    const fy = make()
    snap.optimizers = [optimizer(), optimizer({ id: 'o2', every: 24 * HOUR }), optimizer({ id: 'o3', userCreated: true })]
    fy.feed()
    fy.seen(['proposals'])
    for (let i = 0; i < MAX_FEED + 40; i++) {
      now = T0 + MIN + i * 1000
      fy.post(`post ${i}`)
    }
    now += 3 * 24 * HOUR
    const items = fy.feed().items
    expect(items).toHaveLength(MAX_FEED)
    const at = items.findIndex((i) => i.id === 'proposals')
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThanOrEqual(LIVE_REACH)
    // Only the one-off task: recurring proposals and the user's own drafts live on the automated page.
    expect(items[at].cards?.map((c) => c.id)).toEqual(['o:o1'])
    // Answered by a dismiss, it leaves for good (until a new card comes).
    fy.dismiss('proposals')
    expect(fy.feed().items.some((i) => i.id === 'proposals')).toBe(false)
  })
})

// ---------------------------------------------------------------- revision, unseen, restart

describe('the mark in the snapshot', () => {
  it('rev moves at every visible change, live ones included, and only then', () => {
    const fy = make()
    const r0 = fy.mark(snap).rev
    expect(fy.mark(snap)).toMatchObject({ rev: r0, unseen: 0 })
    fy.post('one')
    const r1 = fy.mark(snap).rev
    expect(r1).toBe(r0 + 1)
    expect(fy.mark(snap)).toMatchObject({ rev: r1, unseen: 1 })
    // A live item comes, then leaves: each time one revision, counted while the snapshot is built (no bump from there).
    host.bump.mockClear()
    snap.optimizers = [optimizer()]
    expect(fy.mark(snap)).toMatchObject({ rev: r1 + 1, unseen: 3 })
    expect(fy.mark(snap).rev).toBe(r1 + 1)
    snap.optimizers = []
    expect(fy.mark(snap)).toMatchObject({ rev: r1 + 2, unseen: 1 })
    expect(host.bump).not.toHaveBeenCalled()
    // Found while answering the app instead: the snapshot is asked to follow.
    snap.optimizers = [optimizer()]
    expect(fy.feed().rev).toBe(r1 + 3)
    expect(host.bump).toHaveBeenCalledTimes(1)
    // The language of the reader does not move the revision.
    fy.add({ kind: 'insight', text: 'Une chose vraie.', lang: 'fr' })
    const r = fy.mark(snap).rev
    expect(fy.feed(now, 'fr').rev).toBe(r)
    expect(fy.feed(now, 'en').rev).toBe(r)
    expect(fy.mark(snap).rev).toBe(r)
  })

  it('seen on a device is seen everywhere, dismissed stays dismissed, the revision goes on after a restart', async () => {
    const fy = make()
    const a = fy.post('first')
    const b = fy.post('second')
    threads.s1 = [says('Done.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    fy.seen([a.id, 'unknown'])
    fy.dismiss(b.id)
    const { rev } = fy.mark(snap)
    expect(fy.mark(snap).unseen).toBe(1)
    const again = make()
    expect(again.mark(snap)).toMatchObject({ rev, unseen: 1 })
    expect(again.feed().items.map((i) => [i.id, !!i.seen]).sort()).toEqual([[a.id, true], ['s:s1', false]].sort())
    expect(again.has(b.id)).toBe(false)
    expect(again.dismiss('nope')).toBe(false)
    // The dismissed item of a session is replaced by its next turn.
    again.dismiss('s:s1')
    threads.s1.push(says('Second pass done.'))
    again.sessionTurn(session(), 'result')
    await flush()
    expect(find(again, 's:s1')?.text).toBe('Second pass done.')
  })

  it('the factory line: working, waiting (asking or cut), delivered today, auto tasks', async () => {
    const fy = make()
    snap.sessions = [session({ id: 'w1', status: 'working' }), session({ id: 'w2', status: 'working' }), session({ id: 'n1', status: 'needs_user' }), session({ id: 'c1', status: 'interrupted', interrupted: { at: T0, reason: 'api' } }), session({ id: 'd1' })]
    snap.optimizers = [optimizer({ state: 'running' }), optimizer({ id: 'q', state: 'queued' }), optimizer({ id: 'p' })]
    threads.d1 = [says('Done.')]
    fy.sessionTurn(snap.sessions[4], 'result')
    await flush()
    expect(fy.feed().pulse).toEqual({ working: 2, waiting: 1, delivered: 1, auto: 2 })
    now = T0 + 24 * HOUR
    expect(fy.feed().pulse.delivered).toBe(0)
  })
})

// ---------------------------------------------------------------- order and pace

describe('arrange', () => {
  let n = 0
  const item = (kind: ForYouKind, over: Partial<ForYouItem> = {}): ForYouItem => ({ id: `${kind}-${n++}`, kind, tone: 'neutral', at: T0 - MIN, who: 'x', text: '', ...over })

  it('newest first, whatever the kind, seen or not: news always comes in at the top', () => {
    const list = [
      item('insight', { at: T0 - 5 * MIN }),
      item('session', { tone: 'result', at: T0 - MIN, seen: true }),
      item('mail', { at: T0 - 3 * MIN }),
      item('proposals', { at: T0 - 2 * MIN }),
      item('session', { tone: 'question', at: T0 - 9 * MIN }),
    ]
    expect(arrange(list, T0).map((i) => i.at)).toEqual([T0 - MIN, T0 - 2 * MIN, T0 - 3 * MIN, T0 - 5 * MIN, T0 - 9 * MIN])
  })

  it('temporarily resurfaces unread useful items below arrivals, then lets them expire', () => {
    const rows = Array.from({ length: 8 }, (_, n) => item(n % 2 ? 'mail' : 'boss', { at: T0 - (n + 1) * 12 * MIN }))
    const useful = item('media', { id: 'useful', at: T0 - 100 * MIN })
    const news = item('session', { id: 'new', at: T0 })
    const list = [useful, ...rows, news]
    expect(arrange(list, T0)[0].id).toBe('new')
    expect(arrange(list, T0).findIndex((i) => i.id === 'useful')).toBeLessThan(5)
    expect(arrange(list, T0 + 2 * HOUR).at(-1)?.id).toBe('useful')
    expect(arrange([{ ...useful, seen: true }, ...rows, news], T0).at(-1)?.id).toBe('useful')
  })

  it('keepLive: a waiting proposals band never falls under the cut nor below LIVE_REACH; news keeps its order', () => {
    const news = Array.from({ length: 30 }, (_, k) => item('boss', { id: `n${k}` }))
    const band = item('proposals', { id: 'proposals', live: true })
    const kept = keepLive([...news, band], 20)
    expect(kept).toHaveLength(20)
    expect(kept.findIndex((i) => i.id === 'proposals')).toBe(LIVE_REACH)
    expect(kept.filter((i) => i.id !== 'proposals').map((i) => i.id)).toEqual(news.slice(0, 19).map((i) => i.id))
    // Already within reach: it stays where the order put it.
    expect(keepLive([news[0], band, news[1]], 20).map((i) => i.id)).toEqual(['n0', 'proposals', 'n1'])
  })

  it('opens on the fresh session result before optional questions, keeping alerts and decisions in front', () => {
    const talk = item('talk', { id: 'invite', live: true, talk: { id: 'invite' } as never })
    const answer = item('session', { id: 'answer', tone: 'result', at: T0 - 4 * MIN, seen: true })
    const choice = item('boss', { id: 'choice', decisions: [{ id: 'a', question: 'q', choices: [] }] })
    const alert = item('alert', { id: 'alert' })
    const order = (result: ForYouItem) => arrange([talk, result, choice, alert], T0).map((i) => i.id)
    expect(order(answer)).toEqual(['alert', 'choice', 'answer', 'invite'])
    expect(order({ ...answer, quiet: true }).at(-1)).toBe('answer')
    expect(order({ ...answer, at: T0 - 14 * HOUR }).at(-1)).toBe('answer')
  })

  it('only what waits on the person leads, and only while recent: For you opens on the newest results (7 Dec)', () => {
    // The morning it went wrong: three talks (opened hours before) and a choice held the top, the fresh posts sank below.
    const talk = (id: string, at: number, opened: boolean) => item('talk', { id, at, live: true, talk: { id, headline: id, opened } as never })
    const choice = (id: string, at: number) => item('boss', { id, at, decisions: [{ id: 'a', question: 'q', choices: [] }] })
    const posts = Array.from({ length: 6 }, (_, k) => item(k % 2 ? 'session' : 'media', { id: `post${k}`, tone: 'result', at: T0 - (k + 1) * 10 * MIN, seen: true }))
    const list = [
      talk('talk:opened-old', T0 - 7 * HOUR, true), talk('talk:opened-new', T0 - 2 * HOUR, true),
      talk('talk:unopened-stale', T0 - 13 * HOUR, false), talk('talk:unopened', T0 - 3 * HOUR, false),
      choice('q:stale', T0 - 13 * HOUR), choice('q:open', T0 - 4 * HOUR), ...posts,
    ]
    const ids = keepLive(arrange(list, T0), MAX_FEED).map((i) => i.id)
    // Above the news: the talk not opened yet, then the open choice; the newest post right under them.
    expect(ids.slice(0, 3)).toEqual(['talk:unopened', 'q:open', 'post0'])
    // The rest of the posts, newest first.
    expect(ids.filter((id) => id.startsWith('post'))).toEqual(posts.map((p) => p.id))
    // Opened talks take their place in time, never above a newer post.
    expect(ids.indexOf('talk:opened-new')).toBeGreaterThan(ids.indexOf('post5'))
    expect(ids.indexOf('talk:opened-old')).toBeGreaterThan(ids.indexOf('talk:opened-new'))
    // Past LEAD_MS, a card still waiting leaves the top but stays within reach.
    for (const id of ['talk:unopened-stale', 'q:stale']) {
      expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('post0'))
      expect(ids.indexOf(id)).toBeLessThanOrEqual(LIVE_REACH + 1)
    }
    // Nothing is hidden: every item is still in the stream.
    expect([...ids].sort()).toEqual(list.map((i) => i.id).sort())
  })

  it('keepLive keeps a talk within reach only while it is not opened', () => {
    const news = Array.from({ length: 30 }, (_, k) => item('boss', { id: `n${k}` }))
    const opened = item('talk', { id: 'talk:o', live: true, talk: { id: 'o', opened: true } as never })
    const fresh = item('talk', { id: 'talk:f', live: true, talk: { id: 'f' } as never })
    expect(keepLive([...news, fresh], 40).findIndex((i) => i.id === 'talk:f')).toBe(LIVE_REACH)
    expect(keepLive([...news, opened], 40).at(-1)?.id).toBe('talk:o')
  })

  it('a talk the person saw keeps its place a moment, then sits at its time: read and left, it never holds the top', () => {
    const talk = (id: string, at: number, t: object) => item('talk', { id, at, live: true, talk: { id, headline: id, lines: [], ...t } as never })
    const posts = Array.from({ length: 4 }, (_, k) => item('media', { id: `post${k}`, tone: 'result', at: T0 - (k + 1) * 10 * MIN, seen: true }))
    const list = [
      talk('talk:just-seen', T0 - 5 * HOUR, { seenAt: T0 - 2 * MIN }),
      talk('talk:seen-and-left', T0 - 5 * HOUR, { seenAt: T0 - 3 * HOUR }),
      talk('talk:answering', T0 - 6 * HOUR, { seenAt: T0 - 3 * HOUR, opened: true, lines: [{ id: 'l', who: 'you', text: 'ok', at: T0 - MIN }] }),
      ...posts,
    ]
    const ids = arrange(list, T0).map((i) => i.id)
    // Under the eyes or being answered: it does not slide away.
    expect(ids.slice(0, 2).sort()).toEqual(['talk:answering', 'talk:just-seen'])
    expect(ids[2]).toBe('post0')
    // Seen hours ago, nothing written: under the newest post, with the news (the pace may lift it a few places among
    // posts of one sort, never back above them).
    expect(ids.indexOf('talk:seen-and-left')).toBeGreaterThan(ids.indexOf('post0'))
  })

  it('seen is the person\'s own: a capture of the app leaves no trace', async () => {
    const fy = make()
    const { id } = fy.post('Three things.')
    const routes = (person: boolean) => foryouRoutes(fy, () => undefined, async () => ({ ids: [id] }), { person: () => person })
    const seen = async (person: boolean) => { const [, , h] = routes(person).find(([m, re]) => m === 'POST' && re.test('/api/foryou/seen'))!; await h({} as never, {} as never, new URL('http://x/api/foryou/seen'), []) }
    await seen(false)
    expect(fy.feed().items.find((i) => i.id === id)?.seen).toBeFalsy()
    await seen(true)
    expect(fy.feed().items.find((i) => i.id === id)?.seen).toBe(true)
  })

  it('the system alerts sit above, newest first among them', () => {
    const a1 = item('alert', { at: T0 - 60 * MIN })
    const a2 = item('alert', { at: T0 - 30 * MIN })
    const fresh = item('media', { at: T0 })
    expect(arrange([fresh, a1, a2], T0).map((i) => i.id)).toEqual([a2.id, a1.id, fresh.id])
  })

  it('stable for equal times, never twice the same sort in a row when a neighbour can step up, leaves its input alone', () => {
    const list = [item('boss', { id: 'b' }), item('boss', { id: 'a' }), item('mail', { id: 'c' })]
    const ids = list.map((i) => i.id)
    expect(arrange(list, T0).map((i) => i.id)).toEqual(['a', 'c', 'b'])
    expect(list.map((i) => i.id)).toEqual(ids)
  })
})

// ---------------------------------------------------------------- routes

describe('routes', () => {
  const local = { socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:4179', ...LOCAL } }
  const phone = { socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'weevils.example.com', 'x-forwarded-for': '203.0.113.7', cookie: 'wv=valid' } }
  const call = async (fy: ForYou, method: string, url: string, body: unknown = {}, req: unknown = phone) => {
    const got = { status: 0, body: undefined as any }
    const routes = foryouRoutes(fy, (_res, status, b) => void ((got.status = status), (got.body = b)), async () => body)
    const u = new URL(url, 'http://x')
    for (const [m, re, handler] of routes) {
      const hit = m === method ? re.exec(u.pathname) : null
      if (!hit) continue
      await handler(req as never, {} as never, u, hit.slice(1))
      return got
    }
    return { status: 404, body: { error: 'no route' } }
  }

  it('post and media: from this machine only, whatever « from » the request claims', async () => {
    const fy = make()
    shelf.known.add('/home/u/projects/myshop/a.png')
    expect(await call(fy, 'POST', '/api/foryou/post', { text: 'hi', from: 'weevboss' })).toEqual({ status: 403, body: { error: M.en.localOnly } })
    expect(await call(fy, 'POST', '/api/foryou/media', { path: '/home/u/projects/myshop/a.png' })).toEqual({ status: 403, body: { error: M.en.localOnly } })
    // A page of another local server (another port) is not this machine's CLI either.
    const page = { socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:4179', origin: 'http://127.0.0.1:4173' } }
    expect((await call(fy, 'POST', '/api/foryou/post', { text: 'hi' }, page)).status).toBe(403)
    expect(fy.feed().items).toEqual([])
    const posted = await call(fy, 'POST', '/api/foryou/post', { text: 'hi', actions: [{ label: 'Go', brief: 'do it' }], from: 'weevils' }, local)
    expect(posted).toMatchObject({ status: 200, body: { item: { kind: 'boss', who: 'weevboss', text: 'hi', actions: [{ id: 'a1', label: 'Go' }] } } })
    expect(await call(fy, 'POST', '/api/foryou/post', { text: '' }, local)).toEqual({ status: 400, body: { error: M.en.emptyText } })
    expect(await call(fy, 'POST', '/api/foryou/media', { path: '/home/u/projects/myshop/a.png', caption: 'menu', cwd: '/home/u/projects/myshop' }, local)).toMatchObject({ status: 200, body: { item: { kind: 'media', title: 'menu' } } })
    expect(await call(fy, 'POST', '/api/foryou/media', { path: '/etc/passwd' }, local)).toMatchObject({ status: 400 })
  })

  it('the stream, seen, dismiss, act, reply, more and the bytes', async () => {
    const fy = make()
    const { id } = fy.post('Three things.', [{ label: 'Go', brief: 'do it' }])
    expect(fy.lastWanted).toBe(0)
    const feed = await call(fy, 'GET', '/api/foryou?lang=fr')
    expect(feed).toMatchObject({ status: 200, body: { items: [{ id }], pulse: { working: 0 } } })
    expect(fy.lastWanted).toBe(T0)
    expect(await call(fy, 'POST', '/api/foryou/seen', { ids: [id] })).toEqual({ status: 200, body: { ok: true } })
    expect(find(fy, id)?.seen).toBe(true)
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(id)}/reply`, { text: '' })).toEqual({ status: 400, body: { error: M.en.emptyText } })
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(id)}/more`)).toEqual({ status: 400, body: { error: M.en.noMore } })
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(id)}/act?lang=fr`, { action: 'nope' })).toEqual({ status: 400, body: { error: M.fr.noAction } })
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(id)}/reply`, { text: 'ok' })).toEqual({ status: 200, body: { ok: true } })
    expect(host.sendMain).toHaveBeenCalledWith('ok', expect.any(String))
    expect(find(fy, id)).toBeUndefined()
    const actionable = fy.post('Another request.', [{ label: 'Go', brief: 'do it' }]).id
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(actionable)}/act`, { action: 'a1' })).toMatchObject({ status: 200, body: { existing: false, open: { page: 'boss' } } })
    expect(await call(fy, 'POST', `/api/foryou/${encodeURIComponent(actionable)}/act`, { action: 'a1' })).toMatchObject({ status: 200, body: { existing: true, open: { page: 'boss' } } })
    expect(await call(fy, 'POST', '/api/foryou/b%3Anope/dismiss')).toEqual({ status: 404, body: { error: M.en.notFound } })
    // Ids with colons travel encoded.
    fy.add({ id: 'b:news', kind: 'boss', text: 'New artwork for the menu.' })
    expect(await call(fy, 'POST', '/api/foryou/b%3Anews/dismiss')).toEqual({ status: 200, body: { ok: true } })
    expect(fy.feed().items).toMatchObject([{ id: actionable, actions: [], work: { status: 'requested' } }])
    await call(fy, 'GET', '/api/foryou/media/abc123')
    expect(shelf.served).toEqual(['abc123'])
    expect(await call(make({ shelf: null }), 'GET', '/api/foryou/media/abc123')).toEqual({ status: 404, body: { error: M.en.noMedia } })
  })
})

// ---------------------------------------------------------------- the hooks in core.ts

describe('wired into core', async () => {
  const { Weevils, isTestBrief } = await import('./core.ts')
  const { DATA_DIR, HOME } = await import('./config.ts')
  type Transcript = import('./transcripts.ts').Transcript
  const cwd = path.join(HOME, 'projects', 'demo')
  const ALIVE = process.pid
  const DEAD = spawnSync('true').pid
  let w: InstanceType<typeof Weevils>
  let fy: ForYou
  const transcript = (over: Partial<Transcript> = {}): Transcript => {
    const id = over.id ?? 's1'
    return { id, tool: 'claude', file: `/nowhere/${id}.jsonl`, cwd, openedAt: T0 - 2 * MIN, lastActivityAt: T0 - MIN, workStartedAt: null, phase: 'idle', firstPrompt: 'earlier', messages: [{ id: `${id}-m0`, role: 'user', text: 'earlier', at: T0 - MIN }], subagents: [], offset: 0, partial: '', queued: [], ...over }
  }
  const put = (t: Transcript) => (w.store.byFile.set(t.file, t), t)
  const settle = () => vi.advanceTimersByTimeAsync(250)

  beforeEach(() => {
    vi.useFakeTimers({ now: T0 })
    for (const f of Object.values(mux)) f.mockReset()
    mux.capture.mockResolvedValue('')
    mux.listWv.mockResolvedValue([])
    fs.mkdirSync(cwd, { recursive: true })
    fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
    w = new Weevils()
    fy = new ForYou(w, { file: path.join(dir, 'foryou.json'), shelf: null, isTestBrief })
    w.foryou = fy
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('a turn that ends and a question enter the stream without any push; the first pass after a start is silent', async () => {
    put(transcript())
    put(transcript({ id: 'probe', file: '/nowhere/probe.jsonl', firstPrompt: '[test] probe' }))
    w.panes = [{ name: 'wv-demo-abc123', tool: 'claude', sessionId: 's1', title: 't', cwd, createdAt: T0 - MIN }, { name: 'wv-demo-def456', tool: 'claude', sessionId: 'probe', title: 't', cwd, createdAt: T0 - MIN }]
    w.hooks.set('s1', { event: 'Stop', at: T0 - MIN, pid: ALIVE })
    w.hooks.set('probe', { event: 'Stop', at: T0 - MIN, pid: ALIVE })
    w.bump()
    await settle()
    expect(w.push.enabled).toBe(false)
    expect(fy.feed().items).toEqual([])
    expect(w.snapshot().foryou).toMatchObject({ rev: 0, unseen: 0 })
    // A short turn (under the 15 s of the push) is still a result.
    for (const id of ['s1', 'probe']) w.hook({ session_id: id, hook_event_name: 'UserPromptSubmit' })
    await settle()
    await vi.advanceTimersByTimeAsync(5000)
    for (const id of ['s1', 'probe']) {
      const t = w.store.get(id)!
      t.messages.push({ id: `${id}-a1`, role: 'assistant', text: 'All three buttons are in.', at: Date.now() })
      t.lastActivityAt = Date.now()
      w.hook({ session_id: id, hook_event_name: 'Stop' })
    }
    await settle()
    expect(fy.feed().items).toMatchObject([{ id: 's:s1', kind: 'session', tone: 'result', text: 'All three buttons are in.', projectId: 'demo' }])
    expect(w.snapshot().foryou).toMatchObject({ unseen: 1 })
    expect(w.snapshot().foryou!.rev).toBeGreaterThan(0)
    // Nothing of the stream but its mark rides in the snapshot.
    expect(JSON.stringify(w.snapshot())).not.toContain('"kind":"session"')
    w.hook({ session_id: 's1', hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash' })
    await settle()
    expect(fy.feed().items).toMatchObject([{ id: 's:s1', tone: 'question', text: 'Claude needs your permission to use Bash' }])
    expect(fy.feed().pulse).toMatchObject({ waiting: 1 })
  })

  it('a technical cut stays in the session and a mail told by the bridge is kept', async () => {
    put(transcript({ phase: 'working', lastActivityAt: T0 - MIN, messages: [{ id: 'm', role: 'user', text: 'build the page', at: T0 - MIN }] }))
    w.hooks.set('s1', { event: 'PostToolUse', at: T0 - MIN, pid: DEAD })
    w.bump()
    await settle()
    expect(fy.feed().items).toEqual([])
    expect(fy.results({ all: true })).toEqual([])
    expect(w.sessions().find(s => s.id === 's1')?.status).toBe('interrupted')
    w.mailed({ author: 'marlow', subject: 'done', text: 'The page is built.', target: 'weevboss', mid: '<m@x>', address: 'g@example.com' })
    expect(fy.feed().items.map((i) => i.kind).sort()).toEqual(['mail'])
    expect(JSON.stringify(fy.feed())).not.toContain('g@example.com')
  })
})


describe('question option routing', () => {
  it('sends to its session and refuses an outdated question', async () => {
    const fy = make()
    const q = session({ status: 'needs_user', attention: 'Which colour should I use?' })
    snap.sessions = [q]
    fy.sessionTurn(q, 'question')
    fy.askRead('s:s1', { ask: true, question: 'Which colour?', options: ['Blue', 'Green'] })
    const oldChoice = find(fy, 's:s1')!.actions![1].id
    await fy.act('s:s1', oldChoice)
    expect(host.send).toHaveBeenCalledWith('s1', 'Green', undefined, undefined, undefined)
    expect(host.sendMain).not.toHaveBeenCalled()
    q.attention = 'Which size should I use?'
    fy.sessionTurn(q, 'question')
    fy.askRead('s:s1', { ask: true, question: 'Which size?', options: ['Small', 'Large'] })
    await expect(fy.act('s:s1', oldChoice)).rejects.toThrow()
    const nextChoice = find(fy, 's:s1')!.actions![0].id
    q.status = 'working'
    await expect(fy.act('s:s1', nextChoice)).rejects.toThrow()
    expect(host.send).toHaveBeenCalledTimes(1)
  })
})


describe('retired technical events', () => {
  it('cleans persisted commit/build cards and rejects their recreation across restarts', () => {
    const file = path.join(dir, 'foryou.json')
    const old = ['commit:myshop:abc', 'deploy:abc'].map((id) => ({ id, kind: 'boss', who: 'weevils', text: 'raw engineering log', at: now }))
    fs.writeFileSync(file, JSON.stringify({ rev: 3, items: [...old, { id: 'd:useful', kind: 'boss', who: 'weevboss', text: 'Your application is ready to use.', at: now }] }))
    const fy = make({ voiceOf: () => 'default' })
    expect(ids(fy)).toContain('d:useful')
    for (const item of old) expect(fy.add({ ...item, kind: 'boss' })).toBeNull()
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).items.map((i: { id: string }) => i.id)).toEqual(['d:useful'])
    const restarted = make({ voiceOf: () => 'default' })
    expect(ids(restarted).some((id) => /^(commit|deploy):/.test(id))).toBe(false)
    expect(find(restarted, 'd:useful')?.voice).toBeUndefined()
  })
})


describe('useful spoken ideas', () => {
  it('keeps real proposals linked without automatic voice, but never announces a draft or a missing idea', () => {
    snap.optimizers = [optimizer(), optimizer({ id: 'draft', draft: true })]
    const fy = make({ voiceOf: () => 'default' })
    expect(find(fy, 'auto:proposed:o1')).toMatchObject({ open: { page: 'auto', id: 'o1' } })
    expect(find(fy, 'auto:proposed:draft')).toBeUndefined()
    fy.add({ id: 'auto:proposed:missing', kind: 'boss', text: 'An idea that does not exist' })
    expect(find(fy, 'auto:proposed:missing')).toBeUndefined()
    snap.optimizers = []
    expect(find(fy, 'auto:proposed:o1')).toBeUndefined()
    expect(find(make(), 'auto:proposed:draft')).toBeUndefined()
  })
})

describe('dismissed notification events', () => {
  it('a late close of the previous question cannot hide a new question of the same session', () => {
    const fy = make()
    const first = session({ status: 'needs_user', noticeId: 'question-one', attention: 'First?' })
    snap.sessions = [first]
    fy.sessionTurn(first, 'question')
    const old = find(fy, 's:s1')!
    const second = { ...first, noticeId: 'question-two', attention: 'Second?' }
    snap.sessions = [second]
    fy.sessionTurn(second, 'question')
    expect(fy.dismiss('s:s1', feedNoticeKey(old))).toBe(true)
    expect(find(fy, 's:s1')).toMatchObject({ eventId: 'question-two', text: 'Second?' })
    fy.dismiss('s:s1', 'question-two')
    fy.sessionTurn({ ...second, lastActivityAt: now + 1000 }, 'question')
    expect(find(fy, 's:s1')).toBeUndefined()
    const again = make()
    expect(find(again, 's:s1')).toBeUndefined()
    const third = { ...second, noticeId: 'question-three', attention: 'Second?' }
    snap.sessions = [third]
    again.sessionTurn(third, 'question')
    expect(find(again, 's:s1')).toMatchObject({ eventId: 'question-three' })
    expect(host.send).not.toHaveBeenCalled()
    expect(host.close).not.toHaveBeenCalled()
    expect(host.resume).not.toHaveBeenCalled()
  })
  it('quota dismissal survives API timestamp jitter and restart; a genuinely new window can notify', async () => {
    const u: UsageInfo = { claude: { ok: true, source: 'test', at: now, windows: [{ kind: 'week', percent: 98, resetsAt: T0 + HOUR - 12 }] }, codex: { ok: false, source: 'test', at: now, windows: [] } }
    const fy = make({ quotas: async () => u })
    fy.feed(); await flush()
    const first = fy.feed().items.find((i) => i.kind === 'alert')!
    fy.dismiss(first.id, feedNoticeKey(first))
    u.claude.windows[0].resetsAt! += 31
    now += REFRESH_MS + 1
    fy.feed(); await flush()
    expect(fy.feed().items.filter((i) => i.kind === 'alert')).toEqual([])
    // A dismissal written by an older server used the raw (jittering) timestamp in its id.
    const saved = JSON.parse(fs.readFileSync(fy.file, 'utf8'))
    saved.live[first.id.replace(/:\d+$/, `:${T0 + HOUR + 19}`)] = saved.live[first.id]
    delete saved.live[first.id]
    fs.writeFileSync(fy.file, JSON.stringify(saved))
    const again = make({ quotas: async () => u })
    again.feed(); await flush()
    expect(again.feed().items.filter((i) => i.kind === 'alert')).toEqual([])
    u.claude.windows[0].resetsAt! += 7 * 24 * HOUR
    now += REFRESH_MS + 1
    again.feed(); await flush()
    expect(again.feed().items.filter((i) => i.kind === 'alert')).toHaveLength(1)
  })
})


describe('answered request persistence', () => {
  it('keeps failed questions, persists a successful reply over restart/refinement and accepts a new event', async () => {
    const fy = make()
    const q = session({ status: 'needs_user', noticeId: 'q-one', attention: 'Go?' })
    snap.sessions = [q]
    fy.sessionTurn(q, 'question')
    host.send.mockRejectedValueOnce(new Error('offline'))
    await expect(fy.reply('s:s1', 'yes')).rejects.toThrow('offline')
    expect(find(fy, 's:s1')).toBeDefined()
    await fy.reply('s:s1', 'yes')
    expect(find(fy, 's:s1')).toBeUndefined()
    const again = make()
    again.sessionTurn({ ...q, attention: 'Go, refined?' }, 'question')
    expect(find(again, 's:s1')).toBeUndefined()
    snap.sessions = [{ ...q, noticeId: 'q-two' }]
    again.sessionTurn(snap.sessions[0], 'question')
    expect(find(again, 's:s1')).toMatchObject({ eventId: 'q-two' })
  })
  it('a successful direct session response resolves only the request it answered', () => {
    const fy = make()
    const old = session({ status: 'needs_user', noticeId: 'old', attention: 'Old?' })
    const next = { ...old, noticeId: 'new', attention: 'New?' }
    snap.sessions = [next]
    fy.sessionTurn(next, 'question')
    fy.resolveSession(old)
    expect(find(fy, 's:s1')).toMatchObject({ eventId: 'new' })
    fy.resolveSession(next)
    expect(find(fy, 's:s1')).toBeUndefined()
    expect(find(make(), 's:s1')).toBeUndefined()
  })
})

it('retires raw announcements hidden behind post/digest ids and refuses their regeneration or voice', () => {
  const file = path.join(dir, 'foryou.json')
  const raw = 'weevils a un nouveau commit (435cf0d) : fix(auto): propColors kept (auto-model.ts)'
  fs.writeFileSync(file, JSON.stringify({ rev: 3, items: [
    { id: 'b:legacy', kind: 'boss', who: 'weevils', text: raw, at: now },
    { id: 'd:legacy', kind: 'boss', who: 'weevboss', text: raw, at: now },
    { id: 'd:human', kind: 'boss', who: 'weevboss', text: 'Le thème et les notifications sont prêts.', at: now },
  ] }))
  const fy = make({ voiceOf: () => 'default' })
  expect(ids(fy)).toEqual(['d:human'])
  expect(JSON.parse(fs.readFileSync(file, 'utf8')).items).toHaveLength(1)
  expect(fy.add({ id: 'd:again', kind: 'boss', text: raw })).toBeNull()
  expect(() => fy.post(raw)).toThrow(M.en.technicalPost)
  expect(ids(make({ voiceOf: () => 'default' }))).toEqual(['d:human'])
  const useful = fy.add({ id: 'd:useful', kind: 'boss', text: 'Le thème est en ligne (commit 2d5496f, poussé sur main).' })!
  expect(useful.text).toBe('Le thème est en ligne.')
  expect(useful.voice).toBeUndefined()
})

it('coalesces concurrent actions on the same card before delivery is acknowledged', async () => {
  const fy = make()
  const { id } = fy.post('Prepare the sketches', [{ label: 'Prepare', brief: 'make three sketches' }])
  let resolve!: () => void
  host.sendMain.mockImplementationOnce(() => new Promise((done) => { resolve = () => done({ id: 'boss' }) }))
  const first = fy.act(id, 'a1')
  const second = fy.act(id, 'a1')
  await Promise.resolve()
  expect(host.sendMain).toHaveBeenCalledTimes(1)
  resolve()
  await Promise.all([first, second])
  expect(find(fy, id)).toMatchObject({ actions: [], work: { status: 'requested' } })
})


describe('acknowledgements are not deliveries', () => {
  it('filters old coordination cards and recomputes the count from concrete session results', async () => {
    const file = path.join(dir, 'foryou.json')
    fs.writeFileSync(file, JSON.stringify({ delivered: { day: '2026-11-10', n: 76 }, items: [{ id: 's:ack', kind: 'session', tone: 'result', text: 'Compris', body: 'Compris : bêtas inchangées, suivi dans la PR.', at: now }] }))
    const fy = make()
    expect(ids(fy)).not.toContain('s:ack')
    expect(fy.deliveredToday().n).toBe(0)
    threads.s1 = [says('OK, le bouton est réparé.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(fy.deliveredToday().n).toBe(1)
    threads.s1 = [says('Compris. Aucun conflit.')]
    fy.sessionTurn(session(), 'result')
    await flush()
    expect(fy.deliveredToday().n).toBe(1)
    expect(find(fy, 's:s1')?.text).toContain('réparé')
    expect(make().deliveredToday().n).toBe(1)
  })
})


it('retires reservoir cards across reloads and does not voice generated summaries', () => {
  const fy = make({ voiceOf: () => 'default' })
  fy.add({ id: 'r:retired', kind: 'boss', text: 'A proposed sketch about an avatar.' })
  fy.add({ id: 'd:summary', kind: 'boss', text: 'The checkout is fixed.' })
  expect(find(fy, 'r:retired')).toBeUndefined()
  expect(find(make({ voiceOf: () => 'default' }), 'r:retired')).toBeUndefined()
  expect(find(fy, 'd:summary')?.voice).toBeUndefined()
  expect(fy.post('Here is a useful personal message.').voice).toBe('default')
})

describe('explicit visual proposals', () => {
  const input = () => ({ key: 'cafe-corridor', sessionId: 's1', title: 'Café to corridor', text: 'Three existing views to choose the pace.', proposal: { question: 'Which pace?', recommendation: 'A slower threshold', caveat: 'Existing blur remains.', frames: [0, 1, 2].map(n => ({ path: `/frames/${n}.png`, title: `View ${n}`, description: `Existing view ${n}` })), options: [{ id: 'A', label: 'Keep', description: 'Keep pace', instruction: 'Keep existing pace.' }, { id: 'B', label: 'Slower', description: 'Read more slowly', instruction: 'Adjust private preview only; no rendering or publication.', recommended: true }] } })
  const prepare = () => { snap.sessions = [session()]; [0, 1, 2].forEach(n => shelf.known.add(`/frames/${n}.png`)); return make({ voiceOf: () => 'voice' }) }
  it('publishes once without voice, preserves frames, sends only the selected instruction to its session', async () => {
    const fy = prepare()
    const item = fy.publishVisualProposal(input())!
    expect(item.media).toHaveLength(3)
    expect(item.voice).toBeUndefined()
    expect(item.visualProposal?.frames[1].description).toBe('Existing view 1')
    expect(host.send).not.toHaveBeenCalled()
    expect(fy.publishVisualProposal(input())!.id).toBe(item.id)
    await expect(fy.act(item.id, 'choice:bad')).rejects.toThrow()
    expect(host.send).not.toHaveBeenCalled()
    await Promise.all([fy.act(item.id, 'choice:B'), fy.act(item.id, 'choice:B')])
    expect(host.send).toHaveBeenCalledTimes(1)
    expect(host.send).toHaveBeenCalledWith('s1', expect.stringContaining('Adjust private preview only'), undefined, undefined, undefined)
    expect(host.sendMain).not.toHaveBeenCalled()
    expect(find(fy, item.id)).toBeUndefined()
    const loaded = make()
    expect(loaded.visualExample()?.visualProposal?.selected).toBe('B')
    expect(loaded.publishVisualProposal(input())).toBeNull()
    await expect(loaded.act(item.id, 'choice:A')).rejects.toThrow()
  })
  it('keeps a failed dispatch available for retry and rejects absent destinations', async () => {
    const fy = prepare()
    const item = fy.publishVisualProposal(input())!
    host.send.mockRejectedValueOnce(new Error('offline'))
    await expect(fy.act(item.id, 'choice:A')).rejects.toThrow('offline')
    expect(find(fy, item.id)?.visualProposal?.selected).toBeUndefined()
    snap.sessions = []
    await expect(fy.act(item.id, 'choice:A')).rejects.toThrow()
    expect(() => fy.publishVisualProposal({ ...input(), key: 'other' })).toThrow()
  })
})

describe('locale is presentation only', () => {
  it('keeps populated FR EN FR history, identities, order, seen flags, media, actions and selected choices through reload', async () => {
    const fy=make()
    snap.sessions=[session()]
    shelf.known.add('/shots/scene.png')
    const media=fy.addMedia({path:'/shots/scene.png',caption:'Le passage vers le café est visible.'})
    const first=fy.add({kind:'insight',id:'i:locale',text:'Le passage vers le café est prêt.',lang:'fr',actions:[{label:'Ouvrir le café',brief:'Keep this exact authoritative instruction.'}]})!
    fy.seen([first.id])
    fy.feed(now,'fr')
    const raw=fs.readFileSync(path.join(dir,'foryou.json'),'utf8')
    const shape=(l:'fr'|'en')=>fy.feed(now,l).items.map(i=>({id:i.id,at:i.at,seen:i.seen,media:i.media,actions:i.actions?.map(a=>a.id)}))
    expect(shape('en')).toEqual(shape('fr'));expect(shape('fr')).toEqual(shape('en'))
    expect(fs.readFileSync(path.join(dir,'foryou.json'),'utf8')).toBe(raw)
    const reloaded=make()
    expect(reloaded.feed(now,'en').items.map(i=>i.id)).toEqual(fy.feed(now,'fr').items.map(i=>i.id))
    expect(reloaded.feed(now,'en').items.find(i=>i.id===media.id)?.media).toHaveLength(1)
    expect(host.send).not.toHaveBeenCalled();expect(host.sendMain).not.toHaveBeenCalled()
  })
  it('does not generate a placeholder card or model work for an empty feed',()=>{
    const fy=make();expect(fy.feed(now,'fr').items).toEqual([]);expect(fy.feed(now,'en').items).toEqual([]);expect(fy.localization.job()).toBeNull()
  })
})

describe('explicit editorial compositions', () => {
  const input = () => ({ key: 'avatar-scene', title: 'One quick look', text: 'A fictional scene with the existing avatar.', layout: 'split', panels: [{path:'/reviewed/office.png',title:'Before',text:'Just one image.'},{path:'/reviewed/phone.png',title:'After',text:'One more detail.'}] })
  const prepare = () => { shelf.known.add('/reviewed/office.png'); shelf.known.add('/reviewed/phone.png'); return make({ voiceOf: () => 'voice' }) }
  it('publishes once, preserves identity/read state across repeats and reload, never adds voice', () => {
    const fy=prepare(), item=fy.publishComposition(input())!
    expect(item.composition?.layout).toBe('split');expect(item.media).toHaveLength(2);expect(item.voice).toBeUndefined()
    expect(item.composition?.panels.map(p=>p.mediaId)).toEqual(item.media!.map(m=>m.id))
    fy.seen([item.id]);now+=1000
    expect(fy.publishComposition(input())).toMatchObject({id:item.id,at:item.at,seen:true})
    const loaded=make()
    expect(find(loaded,item.id)).toMatchObject({id:item.id,seen:true,composition:item.composition})
    loaded.dismiss(item.id)
    expect(loaded.publishComposition(input())).toBeNull()
  })
  it('keeps missing-media text and refuses malformed or unrelated project input',()=>{
    const fy=prepare()
    expect(()=>fy.publishComposition({...input(),projectId:'unknown'})).toThrow()
    expect(()=>fy.publishComposition({...input(),panels:[]})).toThrow()
    expect(()=>fy.publishComposition({...input(),layout:'autoplay'})).toThrow()
    const item=fy.publishComposition(input())!
    const get=shelf.get;shelf.get=()=>null
    expect(find(fy,item.id)?.composition?.panels).toHaveLength(2)
    shelf.get=get
  })
})

describe('authorized work provenance', () => {
  const brief = 'Build a Think canvas with text notes, images and undoable arrangements.'
  it('accepts equivalent cards once, including refresh and locale variants, with source records retained', async () => {
    const fy = make()
    const a = fy.post('Think can hold notes and images.', [{ label: 'Build Think', brief }])
    const b = fy.post('A canvas for your notes.', [{ label: 'Préparer Think', brief }])
    const results = await Promise.all([fy.act(a.id, 'a1', undefined, 'en'), fy.act(b.id, 'a1', undefined, 'fr')])
    expect(host.sendMain).toHaveBeenCalledTimes(1)
    expect(results[0]).toMatchObject({ open: { page: 'boss' } })
    expect(results[1]).toMatchObject({ existing: true, open: { page: 'boss' } })
    for (const lang of ['en', 'fr', 'en']) {
      const items = make().feed(now, lang).items
      expect(items).toHaveLength(2)
      expect(items.every(i => i.work?.status === 'requested' && !i.actions?.length)).toBe(true)
    }
    const raw = JSON.parse(fs.readFileSync(fy.file, 'utf8')).items
    expect(raw).toHaveLength(2)
    expect(raw.every((i: any) => i.actions[0].brief === brief && i.actions[0].id === 'a1')).toBe(true)
  })
  it.each(['direct-first', 'card-first'])('shares an intent with a concurrent direct request (%s)', async order => {
    const fy = make(), run = vi.fn(async () => ({id:'boss'}))
    const a = fy.post('Think can hold notes and images.', [{label:'Build Think',brief}])
    const direct = () => fy.directRequest(brief, undefined, run)
    const card = () => fy.act(a.id, 'a1')
    await Promise.all(order === 'direct-first' ? [direct(),card()] : [card(),direct()])
    expect(run.mock.calls.length + host.sendMain.mock.calls.length).toBe(1)
    expect(find(fy,a.id)?.actions).toEqual([])
  })
  it('rejects rephrased proposals tied to an existing source, but accepts a genuinely different task', () => {
    const fy = make()
    fy.intents.observe({id:'request:think',brief,status:'running',open:{page:'session',id:'think'}})
    expect(fy.add({kind:'improve',text:'Arrange your notes on a spatial canvas.',actions:[{label:'Prepare canvas',brief:'A rephrased instruction for the existing work.',sourceIntentId:'request:think'}]})).toBeNull()
    expect(fy.add({kind:'improve',text:'Export your notes as a portable archive.',actions:[{label:'Prepare export',brief:'Export Think notes and their images as a portable archive.'}]})).not.toBeNull()
    expect(fy.add({kind:'improve',text:'An unverified source must not create work.',actions:[{label:'Prepare',brief,sourceIntentId:'invented'}]})).toBeNull()
  })
  it('tracks completed automation by its ID without accepting it again or interpreting an idle session as completed work', async () => {
    const fy = make()
    snap.optimizers = [optimizer({id:'job-existing',state:'done',talk:[{who:'user',text:brief,at:now}]})]
    const card = fy.post('The canvas task is recorded.',[{label:'Build Think',brief}])
    expect(find(fy,card.id)).toMatchObject({actions:[],work:{intentId:'auto:job-existing',status:'completed',open:{page:'auto',id:'job-existing'}}})
    expect(await fy.act(card.id,'a1')).toMatchObject({existing:true,open:{page:'auto',id:'job-existing'}})
    expect(host.sendMain).not.toHaveBeenCalled()
  })
  it('does not deduplicate ordinary repeated conversation', async () => {
    const fy = make(), run = vi.fn(async () => ({id:'boss'}))
    const text = 'What is the current status of my Think canvas today?'
    await fy.directRequest(text, undefined, run)
    await fy.directRequest(text, undefined, run)
    expect(run).toHaveBeenCalledTimes(2)
  })
})

it('resolves the five reviewed historical proposals to four precise requested tasks, preserving records', async () => {
  const items = reviewedIntents.map((link,n) => ({id:link.cardId,kind:'improve',tone:'magic',who:'weevils',text:'Prepare the requested work for this existing project.',at:now-n,seen:true,lang:'en',actions:[{id:link.actionId,label:'Prepare',brief:link.brief}]}))
  snap.sessions = [...new Set(reviewedIntents.map(l => l.sessionId))].map(id => session({id,status:'done'}))
  fs.writeFileSync(path.join(dir,'foryou.json'),JSON.stringify({items,rev:1}))
  fs.writeFileSync(path.join(dir,'foryou.json.reviewed.json'),JSON.stringify({intents:reviewedIntents}))
  const fy=make()
  for(const locale of ['en','fr','en']){
    const result=fy.feed(now,locale).items
    for(const source of reviewedIntents){
      const item=result.find(i=>i.id===source.cardId)!
      expect(item).toMatchObject({seen:true,actions:[],work:{intentId:source.intentId,status:'requested',source:{sessionId:source.sessionId,messageId:source.messageId},open:{page:'session',id:source.sessionId}}})
      expect(item.editorial?.original.text).toBe(items.find(i=>i.id===source.cardId)!.text)
      expect(await fy.act(source.cardId,source.actionId,undefined,locale)).toMatchObject({existing:true,open:{id:source.sessionId}})
    }
  }
  expect(host.sendMain).not.toHaveBeenCalled()
  expect(host.send).not.toHaveBeenCalled()
  expect(JSON.parse(fs.readFileSync(fy.file,'utf8')).items.filter((i: {id:string}) => items.some(source=>source.id===i.id))).toEqual(items)
  expect(new Set(fy.feed().items.flatMap(i=>i.work ? [i.work.intentId] : [])).size).toBe(4)
})

it('an automation proposal follows a matching direct request without accepting another job', async () => {
  const brief='Build a Think canvas with text notes, images and undoable arrangements.'
  const auto={accept:vi.fn(()=>true),refuse:vi.fn(()=>true)}
  const fy=make({optimizers:()=>auto})
  snap.optimizers=[optimizer({id:'next-job',talk:[{who:'user',text:brief,at:now}]})]
  await fy.directRequest(brief,undefined,async()=>({id:'already-working'}))
  expect(await fy.act('proposals','accept','o:next-job')).toMatchObject({existing:true,open:{id:'already-working'}})
  expect(auto.accept).not.toHaveBeenCalled()
})
it('does not collapse two unrelated tracked actions into a single existing-work target', async () => {
  const fy=make()
  fy.intents.observe({id:'one',brief:'Build a canvas with notes and images for Think.',status:'running',open:{page:'session',id:'one'}})
  fy.intents.observe({id:'two',brief:'Export images from the café as a portable archive.',status:'requested',open:{page:'session',id:'two'}})
  const card=fy.post('Two separate tasks are available.',[{label:'Canvas',brief:'Build a canvas with notes and images for Think.',sourceIntentId:'one'},{label:'Export',brief:'Export images from the café as a portable archive.',sourceIntentId:'two'}])
  expect(find(fy,card.id)?.work).toBeUndefined()
  expect(find(fy,card.id)?.actions?.map(a=>a.id)).toEqual(['a1','a2'])
  expect(await fy.act(card.id,'a1')).toMatchObject({existing:true,open:{id:'one'}})
  expect(await fy.act(card.id,'a2')).toMatchObject({existing:true,open:{id:'two'}})
  expect(host.sendMain).not.toHaveBeenCalled()
})

it('indexes later explicit request IDs in an existing session without replaying them or swallowing status questions', async () => {
  const messages=[{id:'first',role:'user',text:'Build a simple text canvas with spatial notes and undo.',at:now-100},
    {id:'later',role:'orchestrator',text:'Scarville requests export of Think notes and their images as a portable archive.',at:now-10},
    {id:'status',role:'user',text:'What is the current status of my Think canvas today?',at:now}]
  snap.sessions=[session({id:'ongoing',status:'working'})]
  Object.assign(host,{store:{get:()=>({messages})}})
  const fy=make()
  const context=JSON.parse(fy.intentContext())
  expect(context).toEqual(expect.arrayContaining([expect.objectContaining({sourceIntentId:'request:ongoing:later',brief:messages[1].text})]))
  expect(fy.add({kind:'improve',text:'Export notes and images together.',actions:[{label:'Prepare export',brief:'A rephrased export request.',sourceIntentId:'request:ongoing:later'}]})).toBeNull()
  const run=vi.fn(async()=>({id:'ongoing'}))
  await fy.directRequest(messages[2].text,'ongoing',run)
  await fy.directRequest(messages[2].text,'ongoing',run)
  expect(run).toHaveBeenCalledTimes(2)
  expect(host.sendMain).not.toHaveBeenCalled()
})


it('projects current software links across locale changes and reload without altering stored cards', async () => {
  const software = { id:'test:deployed', name:'Actual project', machine:'test', repo:'actual-repo', repos:['actual-repo'], kind:'web', run:'running', url:'https://deployed.example/' } as Software
  let catalog = { at: now, items: [{...software, repos:[...software.repos]}] }
  const fy = make({ softwares: async()=>catalog })
  const posted = fy.post('The preview is ready at https://deployed.example/.', [{label:'Review',brief:'Review this exact preview'}])
  fy.seen([posted.id])
  const raw = JSON.parse(fs.readFileSync(fy.file,'utf8')).items
  await fy.refreshSoftware()
  for (const lang of ['en','fr','en'] as const) {
    const card=fy.feed(now,lang).items.find(i=>i.id===posted.id)!
    expect(card.software).toEqual({id:software.id,name:software.name,state:'running',url:software.url})
    expect(card.seen).toBe(true)
    expect(card.actions?.map(a=>a.id)).toEqual(posted.actions?.map(a=>a.id))
  }
  expect(JSON.parse(fs.readFileSync(fy.file,'utf8')).items).toEqual(raw)
  const again=make({softwares:async()=>catalog})
  await again.refreshSoftware()
  expect(again.feed().items.find(i=>i.id===posted.id)?.software?.id).toBe(software.id)
  catalog={at:now,items:[]}
  await again.refreshSoftware()
  expect(again.feed().items.find(i=>i.id===posted.id)?.software).toBeUndefined()
  expect(again.feed().items.find(i=>i.id===posted.id)?.seen).toBe(true)
})

// ---------------------------------------------------------------- the user's own ideas

describe('the user’s own ideas are never offered back as weevils’', () => {
  const memory = ['wants to make the weevils app open source by Friday, with first access given to whoever responds to his announcement tweet', 'Wants the weevils project pinned on the main page of the app.']
  const firstAccess = { kind: 'improve' as const, title: 'First access reply', text: 'You want to give first access to people who reply to your announcement tweet. I suggest preparing a short reply with the installer link.', actions: [{ label: 'Draft access reply', brief: 'Prepare a reply template with the installer link.' }] }

  it('a generated suggestion that restates the memory or opens on « You want… » is not published', () => {
    const fy = make({ said: () => memory })
    expect(fy.add(firstAccess)).toBeNull()
    expect(fy.add({ kind: 'improve', title: 'Colour by project', text: 'You want cards coloured by project. Prepare a palette that works in every theme.' })).toBeNull()
    expect(fy.add({ kind: 'improve', title: 'Keep renders after RunPod stops', text: 'Your launch trailer lost full-size frames when RunPod credit ran out. I suggest a save step that copies each render to the VPS.' })).not.toBeNull()
  })

  it('what the user just told weevboss counts too', () => {
    transcripts.set('boss', { messages: [{ id: 'u1', role: 'user', text: 'I want a weekly digest of the TUX renders sent every Sunday morning.', at: now - HOUR }] } as never)
    const fy = make({ said: () => [] })
    expect(fy.add({ kind: 'improve', title: 'Sunday TUX digest', text: 'A weekly digest of the TUX renders every Sunday morning would keep you posted.' })).toBeNull()
  })

  it('cards already published are taken out of the stream, unless the user already acted on them', () => {
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 'i:own', tone: 'magic', who: 'weevils', at: now - HOUR, ...firstAccess, actions: [{ id: 'a1', ...firstAccess.actions[0] }] },
      { id: 'i:new', kind: 'improve', tone: 'magic', who: 'weevils', at: now - HOUR, title: 'Pick your launch excerpt', text: 'Your four films are finished. I suggest a shortlist of three excerpts with timestamps.' },
      { id: 'cost:model:x', kind: 'improve', tone: 'question', who: 'weevils', at: now - HOUR, title: 'Cost optimizer', text: 'You want to keep costs down: this session runs on Opus.', actions: [{ id: 'a1', label: 'Switch', brief: 'Switch session x to Sonnet.', op: 'model:x:sonnet' }] },
    ] }))
    const fy = make({ said: () => memory })
    expect(find(fy, 'i:own')).toBeUndefined()
    expect(find(fy, 'i:new')).toBeDefined()
    // A card the user acted on that tells them « You want… » goes too; one that only resembles their words stays.
    // A cost button acts here: not a suggestion of weevils, never filtered as one.
    expect(find(fy, 'cost:model:x')).toBeDefined()
  })

  it('a card the user acted on goes when it tells them « You want… », stays when it only resembles their words', () => {
    const brief = (x: string) => `Prepare the ${x} in the content repo, keep it as a draft and report back.`
    fs.writeFileSync(path.join(dir, 'foryou.json.intents.json'), JSON.stringify(['echo', 'close'].map((x) => ({ id: `brief:${x}`, brief: brief(x), status: 'requested', at: now - HOUR }))))
    fs.writeFileSync(path.join(dir, 'foryou.json'), JSON.stringify({ rev: 1, items: [
      { id: 'i:echo', kind: 'improve', tone: 'magic', who: 'weevils', at: now - HOUR, title: 'Launch tweet', text: 'Your demo is live, and you want to announce the launch. I suggest a tweet.', actions: [{ id: 'a1', label: 'Draft it', brief: brief('echo') }] },
      { id: 'i:close', kind: 'improve', tone: 'magic', who: 'weevils', at: now - HOUR, title: 'First access reply', text: 'Give first access to the people who reply to your announcement tweet.', actions: [{ id: 'a1', label: 'Draft it', brief: brief('close') }] },
    ] }))
    const fy = make({ said: () => memory })
    expect(find(fy, 'i:echo')).toBeUndefined()
    expect(find(fy, 'i:close')?.work).toBeDefined()
  })

  it('an auto task that carries out the user’s own idea says so, a parroting why is dropped', () => {
    snap.optimizers = [optimizer({ id: 'pin', title: 'Pin weevils project on main', why: 'you want the weevils project first' }), optimizer({ id: 'tests', title: 'Harden the save tests', why: 'You want to ship myshop this year.' })]
    const fy = make({ said: () => memory })
    const cards = find(fy, 'proposals')?.cards ?? []
    expect(cards.find((c) => c.id === 'o:pin')).toMatchObject({ why: 'Your idea, ready to run.', own: true })
    expect(cards.find((c) => c.id === 'o:tests')).toMatchObject({ why: '' })
    expect(find(fy, 'auto:proposed:pin')?.text).toBe('Your idea, ready to run: "Pin weevils project on main". It’s waiting in the proposals.')
    expect(find(fy, 'auto:proposed:tests')?.text).toBe('I have an idea for you: "Harden the save tests". You can find it in the proposals.')
  })
})

// ---------------------------------------------------------------- evidence labels

describe('evidence labels (shared/evidence.ts)', () => {
  // What session 68fd4d11 actually published: « interrupt anytime » in the caption, never checked on a real iPhone.
  const fx = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../test/fixtures/foryou-voice-mode-68fd4d11.json'), 'utf8'))
  const cwd = '/home/u/projects/weevils'
  const voice = () => {
    snap.sessions = [session({ id: fx.session, projectId: 'weevils', cwd, title: 'weevils voice mode' })]
    shelf.known.add(`${cwd}/${fx.card.file}`)
    shelf.known.add(`${cwd}/later.png`)
  }

  it('the voice-mode card as published (no evidence), with a commit saying « verified »: implemented, never verified', () => {
    const fy = make()
    voice()
    // Whatever the words say (caption, commit message, the agent's own « works »), nothing supplied is nothing proven.
    const card = fy.addMedia({ path: fx.card.file, caption: `${fx.card.title} — ${fx.verifiedCommit}`, cwd })
    expect(card.evidence).toEqual({ level: 'implemented' })
    expect(find(fy, card.id)?.evidence).toEqual({ level: 'implemented' })
  })

  it('the voice-mode card with its supplied evidence: the iPhone limitation stays visible and it is never verified', () => {
    const fy = make()
    voice()
    const limit = fx.evidence.limits[0]
    const card = fy.addMedia({ path: fx.card.file, caption: fx.card.title, cwd, evidence: fx.evidence })
    expect(card).toMatchObject({ title: fx.card.title, evidence: { level: 'demonstrated', where: fx.evidence.demonstrated, limits: [limit] } })
    // A later file on the same card, claiming verification on a real iPhone, cannot lift the open limitation.
    now += MIN
    const later = fy.addMedia({ path: 'later.png', cwd, evidence: { verified: 'real iPhone, Safari PWA', level: 'verified' } })
    expect(later.id).toBe(card.id)
    expect(later.evidence).toEqual({ level: 'demonstrated', where: 'real iPhone, Safari PWA', limits: [limit] })
    // Through the whole read path (curation, localization, a restart): the limit is still there, word for word.
    for (const l of ['en', 'fr'] as const) expect(fy.feed(now, l).items.find((i) => i.id === card.id)?.evidence).toEqual(later.evidence)
    expect(find(make(), card.id)?.evidence).toEqual(later.evidence)
    expect(JSON.stringify(fy.feed().items)).not.toContain('"level":"verified"')
  })

  it('a commit message posted alone never upgrades a label', () => {
    const fy = make()
    // A raw commit is an engineering log: refused as a post. Its claim in plain words carries no evidence either.
    expect(() => fy.post(fx.verifiedCommit)).toThrow()
    const subject = 'Interruption verified on a real iPhone, works'
    expect(fy.post(subject).evidence).toBeUndefined()
    const claimed = fy.post(subject, undefined, undefined, { level: 'verified', verified: 'yes', commit: fx.verifiedCommit })
    expect(claimed.evidence).toBeUndefined()
    expect(fy.post(subject, undefined, undefined, { limits: [fx.evidence.limits[0]], commit: fx.verifiedCommit }).evidence).toEqual({ level: 'implemented', limits: fx.evidence.limits })
    const shown = fy.post('Live voice mode is ready.', undefined, undefined, { demonstrated: 'test server' })
    expect(shown.evidence).toEqual({ level: 'demonstrated', where: 'test server' })
  })

  it('the routes carry the evidence of weevils post / show', async () => {
    const fy = make()
    voice()
    const routes = foryouRoutes(fy, (res, status, body) => void Object.assign(res, { status, body }), async (req) => (req as unknown as { body: unknown }).body)
    const call = async (url: string, body: unknown) => {
      const [, , handler] = routes.find(([m, re]) => m === 'POST' && re.test(url))!
      const res = {} as { status?: number; body?: { item?: ForYouItem } }
      await handler({ body, socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:4179', ...LOCAL } } as never, res as never, new URL('http://x' + url), [])
      return res
    }
    const media = await call('/api/foryou/media', { path: fx.card.file, caption: fx.card.title, cwd, evidence: fx.evidence })
    expect(media.body?.item?.evidence).toMatchObject({ level: 'demonstrated', limits: fx.evidence.limits })
    const post = await call('/api/foryou/post', { text: 'Checked.', evidence: { verified: 'real iPhone, Safari PWA' } })
    expect(post.body?.item?.evidence).toEqual({ level: 'verified', environment: 'real iPhone, Safari PWA' })
  })
})

describe('the stream makes posts only', () => {
  it('figures alone, proposals, ideas and trivia are never stored once retired (the default)', () => {
    const w = { snapshot: () => ({ sessions: [], machines: [], projects: [], optimizers: [] }) as unknown as Snapshot, bump: () => undefined } as unknown as ForYouHost
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fy-posts-'))
    const fy2 = new ForYou(w, { file: path.join(dir2, 'foryou.json'), shelf: null })
    for (const kind of ['milestone', 'stat', 'improve', 'insight'] as const) expect(fy2.add({ kind, text: '42 turns today, up from 30 yesterday.' })).toBeNull()
    const post = fy2.post('Prices come from the sheet now.', undefined, undefined, undefined, 'The new menu is live')
    expect(post).toMatchObject({ kind: 'boss', title: 'The new menu is live', text: 'Prices come from the sheet now.' })
    expect(fy2.feed().items.map((i) => i.kind)).toEqual(['boss'])
  })
})

describe('older stored tiles', () => {
  it('a figure or an idea stored before the change is kept as history but never sent', () => {
    const w = { snapshot: () => ({ sessions: [], machines: [], projects: [], optimizers: [] }) as unknown as Snapshot, bump: () => undefined } as unknown as ForYouHost
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fy-old-'))
    const file = path.join(dir2, 'foryou.json')
    const old = new ForYou(w, { file, shelf: null, extras: true })
    old.add({ kind: 'milestone', text: '648 commits shipped this week, vs 1677 last week.' })
    old.post('Prices come from the sheet now.', undefined, undefined, undefined, 'The new menu is live')
    const fy2 = new ForYou(w, { file, shelf: null })
    expect(fy2.feed().items.map((i) => i.kind)).toEqual(['boss'])
  })
})

// ---------------------------------------------------------------- automation runs that did nothing

describe('an automation run that did nothing is never a card', () => {
  const run = (over: Partial<Session> = {}) => session({ id: 'run-1', title: 'Building the ad factory', cwd: '/home/u/projects/.auto/myshop-ads/a1b2c3d4e5', ...over })

  it('« weevils post » from a run that skipped is refused, whatever its words; the same words from a person’s session, or a run with news, are posted', () => {
    const fy = make()
    snap.sessions = [run(), run({ id: 'hunt-1', cwd: '/home/u/projects/.auto/.f6e5d4c3b2' }), session()]
    expect(() => fy.post("UI ad factory: I didn't start a batch. The factory is still stopped for the v2 rewrite.", undefined, 'claude', undefined, undefined, 'run-1')).toThrow(M.en.quietRun)
    expect(() => fy.post('The factory is still stopped for the v2 rewrite.', undefined, 'claude', undefined, "UI ad factory: I didn't start a batch", 'run-1')).toThrow(M.en.quietRun)
    expect(() => fy.post('No new leads this run.', undefined, 'claude', undefined, undefined, 'hunt-1')).toThrow(M.en.quietRun)
    expect(() => fy.post('Opportunity hunter: nothing new since yesterday.', undefined, 'claude', undefined, undefined, 'hunt-1')).toThrow(M.en.quietRun)
    // No session named, but the caller is in an automation's jail.
    expect(() => fy.post('Skipped: no batch this run.', undefined, 'claude', undefined, undefined, undefined, undefined, true)).toThrow(M.en.quietRun)
    expect(fy.feed().items).toEqual([])
    // A run with something to show, a run asking the person, a person's own session: posted.
    fy.post('1 new lead worth a reply: https://example.com/p/leads', undefined, 'claude', undefined, undefined, 'hunt-1')
    fy.post('The factory is stopped and its stop file is hidden from it.', [{ label: 'Keep it stopped', brief: 'pause it' }], 'claude', undefined, 'Resume the ad factory on the new cast?', 'run-1')
    fy.post("I skipped this run's flaky test and fixed the rest.", undefined, 'claude', undefined, undefined, 's1')
    expect(fy.feed().items).toHaveLength(3)
  })

  it('a run’s closing turn that only says it was skipped makes no session card; one with work does', async () => {
    const fy = make()
    const s = run()
    snap.sessions = [s]
    threads['run-1'] = [says('go', 'user'), says('**Skipped:** no ad batch was started this run.\n\nThe factory is still stopped.')]
    fy.sessionTurn(s, 'result')
    await flush()
    later.splice(0).forEach((f) => f())
    await flush()
    expect(fy.feed().items).toEqual([])
    now = T0 + 3 * HOUR
    threads['run-1'].push(says('go', 'user'), says('Done: one ad batch started; it will make the next 4 ads.'))
    fy.sessionTurn(s, 'result')
    await flush()
    expect(ids(fy)).toEqual(['s:run-1'])
  })

  it('one card per pending decision: the same card never stacks, and a newer run’s « Land it » replaces the older one', () => {
    const fy = make()
    const land = (run: number) => fy.add({ id: `auto-land:ad:${run}`, replaces: 'auto-land:ad:', kind: 'boss', who: 'weevils', title: '"Ad factory" is waiting for your OK', text: `Run ${run}: it is in another project.`, actions: [{ label: 'Land it', brief: 'Land this work.', op: `land:s${run}` }] })
    for (let r = 1; r <= 6; r++) {
      now = T0 + r * HOUR
      land(r)
    }
    expect(ids(fy)).toEqual(['auto-land:ad:6'])
    // Another automation's card is its own decision.
    fy.add({ id: 'auto-land:other:1', replaces: 'auto-land:other:', kind: 'boss', who: 'weevils', title: '"Night lens" is waiting for your OK', text: 'main moved meanwhile.' })
    expect(ids(fy).sort()).toEqual(['auto-land:ad:6', 'auto-land:other:1'])
    // The very same words posted again: one card, the newest.
    fy.post('The server is back.', undefined, 'weevils')
    fy.post('The server is back.', undefined, 'weevils')
    expect(fy.feed().items.filter((i) => i.text === 'The server is back.')).toHaveLength(1)
  })
})

// ---------------------------------------------------------------- status or moment (r1340)

describe('status or moment: a post that follows something still moving updates in place, a moment stays', () => {
  const stored = (fy: ForYou) => (JSON.parse(fs.readFileSync(fy.file, 'utf8')).items as { id: string; text: string }[])
  const post = (fy: ForYou, text: string, o: { title?: string; source?: string; from?: string; track?: string; actions?: unknown; jailed?: boolean } = {}) =>
    fy.post(text, o.actions, o.from ?? 'claude', undefined, o.title, o.source ?? 's1', undefined, o.jailed ?? false, o.track)

  it('a name is one key whatever its spelling', () => {
    expect(trackName('TLO Unreal build')).toBe('tlo-unreal-build')
    expect(trackName('  tlo-unreal-build ')).toBe('tlo-unreal-build')
    expect(trackName('Déploiement du site !')).toBe('deploiement-du-site')
    expect(trackName('---')).toBe('')
    expect(trackName(undefined)).toBe('')
    expect(trackName('x'.repeat(200))).toHaveLength(60)
  })

  it('each new state takes the same card: one card, its words now, news again, nothing of the old state left on it', () => {
    snap.sessions = [session()]
    const fy = make()
    const first = post(fy, 'It should take about 19 hours at this pace.', { title: 'The Unreal build started', track: 'Unreal build', actions: [{ label: 'Raise it to 10 cores', brief: 'raise the build to 10 cores' }] })
    expect(first.follows).toEqual({ since: T0, times: 0 })
    fy.seen([first.id])
    now = T0 + 2 * HOUR
    const second = post(fy, 'Down to 4 to 6 hours, still at no cost.', { title: 'The Unreal build is halfway', track: 'unreal-build' })
    now = T0 + 4 * HOUR
    const last = post(fy, 'The first render of the district can start.', { title: 'The Unreal build finished in two hours', track: 'unreal-build' })
    expect(second.id).toBe(first.id)
    expect(last.id).toBe(first.id)
    const items = fy.feed().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ id: first.id, title: 'The Unreal build finished in two hours', text: 'The first render of the district can start.', at: T0 + 4 * HOUR, follows: { since: T0, times: 2 } })
    // A new state is news: unseen again, and the button of the state before is gone with it.
    expect(items[0].seen).toBeUndefined()
    expect(items[0].actions).toBeUndefined()
    expect(stored(fy).filter((i) => /Unreal|render/.test(i.text))).toHaveLength(1)
    expect(fy.mark(snap).unseen).toBe(1)
  })

  it('a moment stays as written: a decision, a step, a picture are never replaced, even between the states of a tracked card', () => {
    snap.sessions = [session()]
    shelf.known.add('/home/u/projects/myshop/before-after.compare.png')
    const fy = make()
    const status = post(fy, 'It should take about 19 hours.', { title: 'The Unreal build started', track: 'unreal-build' })
    now += MIN
    const decision = post(fy, 'Everything already compiled is kept.', { title: 'We switched to compiling only the parts the game uses, so 19 hours becomes 5' })
    now += MIN
    const picture = fy.addMedia({ path: 'before-after.compare.png', caption: 'The district before and after the grain fix', cwd: '/home/u/projects/myshop', source: 's1' })
    now += MIN
    const step = post(fy, 'The movement code compiled.', { title: 'Climbing and dodging are written' })
    now += MIN
    const done = post(fy, 'Two hours in the end.', { title: 'The Unreal build finished', track: 'unreal-build' })
    expect(done.id).toBe(status.id)
    expect(ids(fy).sort()).toEqual([status.id, decision.id, picture.id, step.id].sort())
    for (const moment of [decision, picture, step]) expect(find(fy, moment.id)!.follows).toBeUndefined()
    // The same words without a name, twice: still never one card replacing the other's history (only an exact twin folds).
    post(fy, 'Raised to 10 cores.', { title: 'More cores for the build' })
    now += MIN
    post(fy, 'Back to 5 cores, Unity was slowing down.', { title: 'Fewer cores for the build' })
    expect(fy.feed().items).toHaveLength(6)
  })

  it('a name lives in its scope: another project, weevboss, an automation keep their own card; a dismissed or old card is never taken back', () => {
    snap.sessions = [session(), session({ id: 's2', projectId: 'site', cwd: '/home/u/projects/site' }), session({ id: 'run-1', cwd: '/home/u/projects/.auto/.a1b2c3' })]
    const fy = make()
    const mine = post(fy, 'Deploying the shop.', { track: 'deploy' })
    const site = post(fy, 'Deploying the site.', { track: 'deploy', source: 's2' })
    const boss = post(fy, 'Deploying weevils.', { track: 'deploy', source: '', from: 'weevboss' })
    const auto = post(fy, 'Deploying the nightly report.', { track: 'deploy', source: 'run-1' })
    expect(new Set([mine.id, site.id, boss.id, auto.id]).size).toBe(4)
    // Another session of the same project takes the project's card: the same thing, carried on.
    snap.sessions.push(session({ id: 's3', title: 'Deploy, take two' }))
    expect(post(fy, 'The shop is live.', { track: 'deploy', source: 's3' }).id).toBe(mine.id)
    // Dismissed: the person is done with that card, the next state starts a new one.
    fy.dismiss(site.id)
    const again = post(fy, 'The site is live.', { track: 'deploy', source: 's2' })
    expect(again.id).not.toBe(site.id)
    expect(again.follows).toEqual({ since: now, times: 0 })
    // Its last state too old: a new card.
    now += TRACK_MS + MIN
    expect(post(fy, 'Deploying the shop again.', { track: 'deploy' }).id).not.toBe(mine.id)
  })

  it('the curator’s cards follow the same rule in their own scope (add with a track), never an author’s post', () => {
    const fy = make()
    const boss = fy.post('The sign-in link expired; here is a new one.', undefined, 'weevboss', undefined, undefined, undefined, undefined, false, 'unity-sign-in')
    const a = fy.add({ id: 'd:1', kind: 'boss', who: 'weevboss', text: 'The Unity sign-in link expired before you opened it.', track: 'unity-sign-in' })!
    now += 30 * MIN
    const b = fy.add({ id: 'd:2', kind: 'boss', who: 'weevboss', text: 'Your Unity sign-in went through and the free licence is active.', track: 'unity-sign-in' })!
    expect(b.id).toBe('d:1')
    expect(a.id).not.toBe(boss.id)
    expect(ids(fy).sort()).toEqual(['d:1', boss.id].sort())
    expect(fy.followed()).toEqual([{ name: 'unity-sign-in', text: 'Your Unity sign-in went through and the free licence is active.', at: now }])
    // A recap without a name is a moment: a card of its own.
    fy.add({ id: 'd:3', kind: 'boss', who: 'weevboss', text: 'We kept the free Personal licence rather than a trial.' })
    expect(ids(fy)).toContain('d:3')
  })

  it('the command hears that its post updated the one before', async () => {
    snap.sessions = [session()]
    const fy = make()
    const routes = foryouRoutes(fy, (res, status, body) => void Object.assign(res, { status, body }), async (req) => (req as unknown as { body: unknown }).body)
    const [, , handler] = routes.find(([m, re]) => m === 'POST' && re.test('/api/foryou/post'))!
    const call = async (body: unknown) => {
      const res = {} as { status?: number; body?: { item?: ForYouItem; note?: string } }
      await handler({ body, socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:4179', ...LOCAL } } as never, res as never, new URL('http://x/api/foryou/post'), [])
      return res
    }
    const first = await call({ text: 'Deploying the shop.', session: 's1', track: 'deploy' })
    expect(first.status).toBe(200)
    expect(first.body?.note).toBeUndefined()
    const second = await call({ text: 'The shop is live.', session: 's1', track: 'deploy' })
    expect(second.body?.item?.id).toBe(first.body?.item?.id)
    expect(second.body?.note).toBe(M.en.followed)
  })
})

describe('card words in plain language (server/foryou-words.ts)', () => {
  it('a result reads in plain words once the model wrote them, read once; nothing to see hides it', async () => {
    const answers: Record<string, string> = {
      'b:jump': '{"headline": "The double jump feels right on phones", "sentence": "You can try it on the first three levels now.", "quiet": false, "glow": true}',
      'b:none': '{"headline": "Nothing new", "sentence": "", "quiet": true}',
    }
    const words = vi.fn(async (p: string) => (p.includes('cut in two') ? '{"headline": "Landed 4f3a2b1c on next", "sentence": ""}' : p.includes('double jump') ? answers['b:jump'] : answers['b:none']))
    const fy = make({ words })
    fy.post('Landed the double jump on next (4f3a2b1c), 12 tests pass.', undefined, 'session', undefined, 'Double jump')
    const jump = fy.feed().items[0].id
    fy.post('Read-only check: no new support mails since 14 December, nothing to fix.', undefined, 'session', undefined, 'Support inbox')
    const none = fy.feed().items.find((i) => i.id !== jump)!.id
    fy.wordRecent(now, true)
    await vi.waitFor(() => expect(words).toHaveBeenCalledTimes(2))
    await flush(); await flush()
    const item = find(fy, jump)!
    expect(item.card).toEqual({ head: 'The double jump feels right on phones', line: 'You can try it on the first three levels now.', glow: true })
    expect(postParts(item)).toEqual({ title: 'The double jump feels right on phones', text: 'You can try it on the first three levels now.' })
    // Nothing to see: still in the stream's data, never a card, never counted as a result.
    expect(find(fy, none)?.quiet).toBe(true)
    expect(fy.results({ all: true }).map((r) => r.id)).toEqual([jump])
    expect(fy.results({ all: true })[0].title).toBe('The double jump feels right on phones')
    // Read once: a second sweep asks nothing.
    fy.wordRecent(now + 60_000, true)
    await flush()
    expect(words).toHaveBeenCalledTimes(2)
  })

  it('an answer with engineering words is refused: the card keeps its own words and is tried again later', () => {
    expect(parseCardWords('{"headline": "Landed 4f3a2b1c on next", "sentence": ""}')).toBeNull()
    expect(parseCardWords('{"headline": "The fix waits in a bundle", "sentence": ""}')).toBeNull()
    expect(parseCardWords('Sure: {"headline": "The menu now slides in from the left.", "sentence": "The menu now slides in from the left on every page."}')).toEqual({ head: 'The menu now slides in from the left' })
    expect(parseCardWords('{"headline": "Arcane episode 3 is playing on your TV", "sentence": "In English, with French subtitles.", "glow": true}')).toEqual({ head: 'Arcane episode 3 is playing on your TV', line: 'In English, with French subtitles.', glow: true })
    expect(parseCardWords('{"headline": "x", "quiet": true}')).toEqual({ quiet: true })
    expect(parseCardWords('{"headline":"A shorter list","topic":"Shorter conversations list","how":"Older sessions fold away."}')).toEqual({
      head: 'A shorter list', topic: 'Shorter conversations list', how: 'Older sessions fold away.',
    })
    expect(parseCardWords('no json')).toBeNull()
  })
})

describe('the signature colour on a headline', () => {
  it('is a moment now and then: the first of any six cards in a row that ask for it', () => {
    const items = Array.from({ length: 9 }, (_, k) => ({ id: `b:${k}`, kind: 'boss', tone: 'result', at: k, who: 'session', text: 'x', card: { head: `Card ${k}`, glow: true } }) as ForYouItem)
    expect(thinGlow(items).map((i) => !!i.card?.glow)).toEqual([true, false, false, false, false, false, true, false, false])
  })
})

describe('cards that wait on the person (server/foryou-settle.ts)', () => {
  it('a post waiting on a sign-in closes itself once its check passes: one plain line, seen, never a result again', async () => {
    let signedIn = false
    const fy = make({ check: async () => signedIn })
    const item = fy.post('Approve the GitHub access request so the three sessions can push.', undefined, 'weevboss', undefined, 'GitHub access is waiting on your approval', undefined, undefined, false, 'gh-vps-workflow', { until: 'gh auth status', resolved: 'GitHub access works now' })
    expect(fy.results().map((r) => r.id)).toEqual([item.id])
    await fy.checkWaits(now)
    expect(find(fy, item.id)?.settled).toBeUndefined()
    signedIn = true
    await fy.checkWaits(now + 61_000)
    const done = find(fy, item.id)!
    expect(done.settled).toEqual({ as: 'done', line: 'GitHub access works now' })
    expect(done.seen).toBe(true)
    expect(postParts(done)).toEqual({ title: 'GitHub access works now', text: '' })
    expect(fy.results({ all: true }).map((r) => r.id)).toEqual([])
    expect(fy.mark(snap).results).toBe(0)
  })

  it('a device code lapses by itself after 15 minutes, checked against the clock, not left waiting', async () => {
    const fy = make()
    const item = fy.post('Open github.com/login/device and enter the code WXYZ-1234 to sign in.', undefined, 'weevboss', undefined, 'Sign in to GitHub')
    await fy.checkWaits(now + 14 * 60_000)
    expect(find(fy, item.id)?.settled).toBeUndefined()
    await fy.checkWaits(now + 16 * 60_000)
    expect(find(fy, item.id)?.settled?.as).toBe('expired')
    expect(fy.results({ all: true })).toEqual([])
  })
})

describe('actual results of work across the feed and weevboss', () => {
  const request = (over: Partial<LedgerAsk> = {}): LedgerAsk => ({
    id: 'r1',
    from: 'user',
    status: 'dispatched',
    kind: 'task',
    title: 'Export du catalogue',
    text: 'Exporter le catalogue',
    quote: '',
    src: 'm1',
    at: now - MIN,
    progressAt: now,
    dispatches: [{ session: 's1', at: now - MIN, outcome: 'failed', judgedAt: now }],
    ...over,
  })
  const setup = async (asks: LedgerAsk[], messages = [says('The latest run ended.')]) => {
    Object.assign(host, { ledger: { asks: () => asks } })
    snap.sessions = [session()]
    threads.s1 = messages
    const fy = make({ extras: false })
    fy.sessionTurn(snap.sessions[0], 'result')
    await flush()
    return fy
  }

  it('keeps an existing automatic report recap out of both lists even if the wrapper exited successfully', () => {
    const row = { id: 'd:example', who: 'weevboss', kind: 'boss', tone: 'neutral', text: '[Rapport](/p/report/daily)', at: now, seen: true }
    const file = path.join(dir, 'foryou.json')
    fs.writeFileSync(file, JSON.stringify({ rev: 1, items: [row] }))
    snap.optimizers = [optimizer({ state: 'queued', resultsPage: 'report/daily', runs: [{ ok: true, at: now, startedAt: now - MIN, files: 1 }] })]
    const fy = make({ extras: false })
    expect(fy.results({ all: true })).toEqual([])
    expect(fy.feed(now, 'fr').items).toEqual([])
    expect(fy.older(now + 1, 'en').items).toEqual([])
    expect(fy.recent(['boss'])).toEqual([])
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).items).toEqual([row])
    expect(fy.post('The audit found a fault.', undefined, 'codex', undefined, 'Audit', undefined, { url: 'https://example.com/p/report/daily' }).who).toBe(
      'codex',
    )
    expect(fy.results()).toHaveLength(1)
  })
  it('leaves failed attempts and internal turns in session history, even after reload', async () => {
    const fy = await setup([], [{ ...says('API refusal'), apiError: 'api' }])
    expect(fy.feed().detailOnly).toContain('s:s1')
    expect(fy.mark(snap).results).toBe(0)
    expect(make().results({ all: true })).toEqual([])
    threads.s1 = [{ ...says('Technical handoff', 'orchestrator'), coordination: true }, says('Everything is complete.')]
    fy.sessionTurn(snap.sessions[0], 'result')
    await flush()
    expect(fy.feed().items).toEqual([])
    expect(fy.deliveredToday().n).toBe(0)
    expect(threads.s1).toHaveLength(2)
  })
  it('keeps an unjudged stop out of results until a delivery is confirmed', async () => {
    const ask = request({ dispatches: [{ session: 's1', at: now - MIN }] })
    const fy = await setup([ask])
    expect(fy.results({ all: true })).toEqual([])
    expect(fy.feed().items).toEqual([])
    Object.assign(ask.dispatches[0], { outcome: 'done', judgedAt: now })
    expect(fy.results()).toMatchObject([{ id: 's:s1', state: 'done' }])
    ask.dispatches[0].reportAt = now - MIN
    expect(fy.results()).toEqual([])
  })
  it('reports the final user impact once, withdraws it during a retry, then updates the same result', async () => {
    const ask = request()
    const fy = await setup([ask])
    expect(fy.results({ all: true })).toEqual([])
    Object.assign(ask.dispatches[0], { followUp: 'repair', report: 'The export worker stopped.' })
    expect(fy.feed(now, 'fr').items).toEqual([])
    expect(fy.mark(snap).results).toBe(0)
    Object.assign(ask.dispatches[0], { followUp: 'impact', report: 'Le catalogue est indisponible pour les clients.' })
    const blocked = fy.feed(now, 'fr')
    expect(blocked.items).toMatchObject([{ id: 's:s1', outcome: 'blocked', card: { head: 'Le catalogue est indisponible pour les clients.' } }])
    expect(blocked.items[0].actions).toBeUndefined()
    expect(fy.results()).toMatchObject([{ state: 'blocked' }])
    expect(fy.deliveredToday().n).toBe(0)
    snap.sessions[0].status = 'working'
    expect(fy.feed().items).toEqual([])
    expect(fy.results({ all: true })).toEqual([])
    now += MIN
    snap.sessions[0].status = 'done'
    snap.sessions[0].lastActivityAt = now
    ask.status = 'done'
    Object.assign(ask.dispatches[0], { outcome: 'done', judgedAt: now })
    threads.s1 = [says('Your catalogue is available.')]
    fy.sessionTurn(snap.sessions[0], 'result')
    await flush()
    expect(fy.results()).toMatchObject([{ id: 's:s1', state: 'done', text: 'Your catalogue is available.' }])
    expect(fy.feed().pulse.delivered).toBe(1)
  })
  it('retains a partial delivery with its limit and changes the revision on a new judgment', async () => {
    const ask = request()
    const fy = await setup([ask])
    const rev = fy.feed().rev
    Object.assign(ask.dispatches[0], { evidence: 'aa1bb22', report: 'Exported the prices. Pictures are missing.' })
    expect(fy.results()).toMatchObject([{ id: 's:s1', state: 'partial', text: 'Exported the prices. Pictures are missing.' }])
    const feed = fy.feed(now, 'en')
    expect(feed.rev).toBeGreaterThan(rev)
    expect(feed.items[0].card).toEqual({ head: 'Partial result', line: 'Exported the prices. Pictures are missing.' })
    expect(feed.items[0].who).toBe('session')
  })
  it('recognizes only run-specific evidence, regardless of exit code or file count', async () => {
    const run = { sessionId: 's1', startedAt: now - MIN, at: now, files: 1, ok: true }
    snap.optimizers = [optimizer({ state: 'done', runs: [run] })]
    const fy = await setup([])
    expect(fy.results({ all: true })).toEqual([])
    run.ok = false
    expect(fy.feed().items).toEqual([])
    Object.assign(run, { summary: 'Prices exported. Images unavailable.', metrics: { prices: 12 } })
    expect(fy.results()).toMatchObject([{ state: 'partial', text: 'Prices exported. Images unavailable.' }])
  })

  it('updates a late judgment without reviving an obsolete recap or re-counting the same turn', async () => {
    const ask = request()
    const asks: (typeof ask)[] = []
    const fy = await setup(asks)
    fy.add({ id: 'd:recap', kind: 'boss', text: 'The export finished.', digestSources: [{ id: 's:s1', at: now }] })
    expect(ids(fy)).toContain('d:recap')
    asks.push(ask)
    const fr = fy.feed(now, 'fr')
    expect(fr.items).toEqual([])
    expect(fy.feed(now, 'en').rev).toEqual(fr.rev)
    Object.assign(ask.dispatches[0], { outcome: 'question', report: 'Quel format veux-tu conserver ?' })
    expect(fy.results()).toMatchObject([{ state: 'waiting' }])
    expect(fy.feed(now, 'fr').items).toMatchObject([{ id: 's:s1', tone: 'question', text: 'Quel format veux-tu conserver ?' }])
    Object.assign(ask.dispatches[0], { outcome: 'progress', delivery: 'partial', report: 'Prices only.' })
    expect(fy.results()).toMatchObject([{ state: 'partial' }])
    ask.dispatches.push({ session: 's2', at: now, outcome: 'done' })
    ask.status = 'done'
    snap.sessions.push(session({ id: 's2' }))
    threads.s2 = [says('Prices and images are ready.')]
    fy.sessionTurn(snap.sessions[1], 'result')
    await flush()
    expect(fy.results({ all: true })).toMatchObject([{ id: 's:s2', state: 'done' }])
  })

  it('keeps a requested audit with zero edits and an intermediate failure', async () => {
    const ask = request({
      kind: 'question',
      status: 'done',
      dispatches: [{ session: 's1', at: now - MIN, outcome: 'done', report: 'The backup failed because the disk is full.' }],
    })
    const fy = await setup([ask], [{ ...says('Temporary error'), apiError: 'api' }, says('No files changed.')])
    expect(fy.results()).toMatchObject([{ state: 'done', title: 'The backup failed because the disk is full.' }])
    expect(fy.feed().items[0].outcome).toBe('diagnosis')
  })
  it('keeps a real human question and drops the stale failed dispatch after another session takes over', async () => {
    const ask = request()
    ask.dispatches.push({ session: 's2', at: now, outcome: 'question' })
    const fy = await setup([ask])
    snap.sessions.push(session({ id: 's2', status: 'needs_user', attention: 'Which format should I use?' }))
    expect(fy.results()).toMatchObject([{ id: 's:s2', state: 'waiting' }])
    expect(fy.feed().items.map((i) => i.id)).toEqual(['s:s2'])
  })
})
