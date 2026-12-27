// @vitest-environment happy-dom
// The session rows of a project band in next's side bar (next/src/main.tsx ProjectGroup, LooseRows), as drawn: read
// work first and recent filler, bold while at work, waiting on you or unread, no question mark; an automation
// that reruns is one row that unfolds its runs. The rules themselves are pinned in next/src/side-rows.test.ts.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AutoRun, Optimizer, Project, Session, Snapshot } from '../shared/api.ts'

// main.tsx is next's entry: it starts the app on #root. No #root here, so nothing starts; the bands are drawn alone.
vi.mock('react-dom/client', async (orig) => {
  const real = await orig<typeof import('react-dom/client')>()
  return { ...real, createRoot: (el: Element | null, ...rest: []) => (el ? real.createRoot(el, ...rest) : { render() {}, unmount() {} }) }
})
vi.mock('../next/src/worker.ts', () => ({ registerWorker() {}, useWorker: () => null }))
vi.mock('../next/src/fresh.ts', () => ({ keepFresh() {}, freshNow() {} }))
vi.mock('../src/api', () => ({ api: {} }))
// The running sites the side bar asks for (next/src/sites.tsx): one for « shop » when a test sets it.
const siteList: { id: string; name: string; machine: string; port: number; projectId: string; open: string }[] = []
vi.mock('../next/src/data.ts', async (orig) => {
  const real = await orig<typeof import('../next/src/data.ts')>()
  return { ...real, call: (m: string, url: string, ...rest: unknown[]) => (url === '/api/web/sites' ? Promise.resolve({ sites: siteList }) : (real.call as (...a: unknown[]) => unknown)(m, url, ...rest)) }
})

localStorage.setItem('weevils-language', 'en')
const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { sidebarWork } = await import('../next/src/factory.tsx')
const { ProjectGroup, LooseRows } = await import('../next/src/main.tsx')
const { setLang } = await import('../src/i18n/index.ts')
const { markSeen } = await import('../src/ui/seen.ts')
const { resetUnreadForTests } = await import('../next/src/unread.ts')

const NOW = Date.now()
const MIN = 60_000
const project: Project = { id: 'shop', name: 'shop', kind: 'repo', repos: ['shop-app'], where: {}, lastActivityAt: NOW }
const s = (id: string, ago: number, over: Partial<Session> = {}): Session =>
  ({ id, projectId: 'shop', title: `title of ${id}`, status: 'done', cwd: '/home/user/projects/shop-app', openedAt: NOW - ago * MIN, lastActivityAt: NOW - ago * MIN, subagents: [], ...over }) as Session
const run = (sessionId: string, over: Partial<AutoRun> = {}): AutoRun => ({ at: NOW, startedAt: NOW - 5 * MIN, ok: true, sessionId, ...over })
const auto = (id: string, title: string, runs: AutoRun[], over: Partial<Optimizer> = {}): Optimizer => ({ id, title, state: 'queued', runs, ...over }) as Optimizer

let root: Root
let host: HTMLElement
let opened: (string | null)[]
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  opened = []
})
afterEach(() => {
  act(() => root.unmount())
  localStorage.removeItem('weevils-collapsed')
  host.remove()
  setLang(null)
})

function band(sessions: Session[], optimizers: Optimizer[] = [], current: string | null = null, extra?: Session[], of: Project = project) {
  const snap = { now: NOW, projects: [of], sessions, optimizers } as unknown as Snapshot
  act(() => root.render(<ProjectGroup snap={snap} project={of} color="p1" current={current} open={(id) => opened.push(id)} page={() => {}} extra={extra} />))
}
/** The rows under the band's head, in order: [title, sub line, classes that matter, aria-expanded]. */
const rows = () => [...host.querySelectorAll<HTMLElement>('.nx-row.nx-sub:not(.nx-more)')]
const look = (r: HTMLElement) => ({
  title: r.querySelector('.nx-row-title')?.textContent ?? '',
  sub: r.querySelector('.nx-row-sub')?.textContent ?? '',
  cls: ['tone', 'nx-active', 'nx-current', 'nx-run'].filter((c) => r.classList.contains(c)).join(' '),
  expanded: r.getAttribute('aria-expanded'),
  mark: r.querySelector('.nx-mark')?.innerHTML ?? '',
})
const tap = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click() })
const more = () => host.querySelector<HTMLElement>('.nx-more')

it('compact work first, newest other conversations, unread emphasis and hidden genuine attention', () => {
  act(() => resetUnreadForTests(NOW - 60 * MIN))
  const said = { messageCount: 3, lastMessage: 'Done: the cart is fixed.' }
  const list = [s('mb-work', 40, { status: 'working', workStartedAt: NOW - 40 * MIN, now: 'Running the tests' }), s('mb-news', 10, said), s('mb-waits', 20, { status: 'needs_user', attention: 'Allow the push?' }), s('mb-read', 5, said)]
  act(() => markSeen('mb-read', NOW))
  band(list)
  const drawn = () => rows().map(r => [look(r).title, look(r).cls])
  expect(drawn()).toEqual([['title of mb-work', 'nx-active'], ['title of mb-read', ''], ['title of mb-news', 'nx-active']])
  expect(more()?.textContent).toBe('See all')
  expect(more()?.classList.contains('tone')).toBe(true)
  tap(more())
  expect(look(rows()[3])).toMatchObject({ title: 'title of mb-waits', sub: 'Allow the push?', cls: 'tone nx-active', mark: '' })
  tap(rows()[3]); expect(opened).toEqual(['mb-waits'])
  tap(more())
  band(list, [], 'mb-news')
  act(() => markSeen('mb-news', NOW))
  expect(drawn()).toEqual([['title of mb-work', 'nx-active'], ['title of mb-read', ''], ['title of mb-news', 'nx-current']])
  // New work replaces recent filler immediately; it never accumulates stale rows.
  band([...list, s('new-work', 1, { status: 'working' })])
  expect(rows().map(r => look(r).title)).toEqual(['title of new-work', 'title of mb-work', 'title of mb-read'])
  act(() => resetUnreadForTests())
})

it('an automation that reran is one row under its name alone (no count beside it); a tap unfolds its runs, each opening its own session', async () => {
  const ids = ['r0', 'r1', 'r2']
  const sessions = [...ids.map((id, i) => s(id, 60 + i * 180, { title: `Checking prices, take ${i}` })), s('mine', 5, { title: 'Fix the checkout' })]
  const jobs = [auto('a1', 'Price watch', ids.map((id, i) => run(id, i === 0 ? { note: '**Done:** 3 prices updated.' } : {})))]
  band(sessions, jobs, 'r2')
  // Finished: behind « 2 done » with the person's own session.
  expect(rows()).toHaveLength(2)
  expect(more()?.textContent).toBe('')
  const fold = () => rows().find((r) => r.hasAttribute('aria-expanded'))!
  expect(look(fold())).toMatchObject({ title: 'Price watch', cls: 'nx-current', expanded: 'false' })
  expect(look(fold()).sub.startsWith('3 prices updated. · ')).toBe(true)
  // Shut, it draws no row for its runs.
  expect(rows().map((r) => look(r).title)).toEqual(['Fix the checkout', 'Price watch'])
  expect(host.querySelectorAll('.nx-run')).toHaveLength(0)

  tap(fold())
  expect(opened).toEqual([])
  expect(fold().getAttribute('aria-expanded')).toBe('true')
  const runs = rows().filter((r) => r.classList.contains('nx-run'))
  expect(runs.map((r) => look(r).title)).toEqual(['Checking prices, take 0', 'Checking prices, take 1', 'Checking prices, take 2'])
  expect(runs.map((r) => look(r).cls)).toEqual(['nx-run', 'nx-run', 'nx-current nx-run'])
  // Each wears its check.
  expect(look(runs[1]).mark).toBe(look(runs[0]).mark)
  expect(look(runs[2]).mark).toBe(look(runs[0]).mark)
  expect(look(runs[0]).sub).not.toBe('')
  tap(runs[1])
  expect(opened).toEqual(['r1'])

  // A fresh snapshot (a new run started) keeps it unfolded, and the row turns to working.
  band([s('r3', 1, { title: 'Checking prices, take 3', status: 'working', now: 'Reading two shops' }), ...sessions], [auto('a1', 'Price watch', jobs[0].runs!, { state: 'running', sessionId: 'r3' })], 'r2')
  expect(look(rows()[0])).toMatchObject({ title: 'Checking prices, take 3', sub: 'Reading two shops', cls: 'nx-active' })
  expect(look(fold())).toMatchObject({ title: 'Price watch', cls: 'nx-current', expanded: 'true' })
  expect(rows().filter((r) => r.classList.contains('nx-run'))).toHaveLength(3)
  tap(fold())
  expect(fold().getAttribute('aria-expanded')).toBe('false')
  // Folded back: its runs leave once their fold has closed.
  await act(async () => new Promise((r) => setTimeout(r, 30)))
  expect(rows().filter((r) => r.classList.contains('nx-run'))).toHaveLength(0)
})

it('an automation with a single run here is a row that opens it, under the automation\'s name', () => {
  band([s('only', 20, { title: 'Checking prices, take 0', openQuestions: [{ key: 'q', text: 'Tap Yes to resume.' }] })], [auto('a1', 'Price watch', [run('only')])])
  expect(rows().map(look)).toMatchObject([{ title: 'Price watch', cls: '', expanded: null }])
  expect(look(rows()[0]).sub).not.toContain('Tap Yes')
  tap(rows()[0])
  expect(opened).toEqual(['only'])
})

it('an automation holding a run that waits live: one tap on its row opens that run, and leaves its runs unfolded', () => {
  // Its own automation id: the unfolded choice is kept per automation for the whole visit.
  const jobs = [auto('a2', 'Price watch', [run('old1'), run('old2')], { state: 'running', sessionId: 'live' })]
  band([s('old1', 200), s('old2', 400), s('live', 2, { title: 'Checking prices, take 2', status: 'needs_user', attention: 'Allow the push?' })], jobs)
  const fold = () => rows().find((r) => r.hasAttribute('aria-expanded'))!
  // A live wait: the row wears the tone band, with what the run asks.
  expect(rows().map(look)).toMatchObject([{ title: 'Price watch', sub: 'Allow the push?', cls: 'tone nx-active', expanded: 'false' }])
  tap(fold())
  expect(opened).toEqual(['live'])
  expect(fold().getAttribute('aria-expanded')).toBe('true')
  const runs = rows().filter((r) => r.classList.contains('nx-run'))
  expect(runs.map((r) => look(r).title)).toEqual(['Checking prices, take 2', 'title of old1', 'title of old2'])
  expect(runs.map((r) => look(r).cls)).toEqual(['tone nx-active nx-run', 'nx-run', 'nx-run'])
})

it('extra sessions share the compact budget and inline history', async () => {
  // A band of its own: folding it is kept on the device.
  const notes: Project = { ...project, id: 'notes', name: 'notes' }
  const loose = [
    s('lw', 50, { projectId: 'divers', title: 'loose at work', status: 'working' }),
    s('lo', 1, { projectId: 'divers', title: 'loose just over' }),
  ]
  band([
    s('n2', 30, { projectId: 'notes', title: 'Checking prices', openQuestions: [{ key: 'q', text: 'Pick one.' }] }),
    s('n1', 5, { projectId: 'notes', status: 'working', now: 'Reading two shops' }),
    s('n3', 2, { projectId: 'notes', title: 'Old fix' }),
    ...loose,
  ], [], null, loose, notes)
  expect(rows().map((r) => look(r).title)).toEqual(['title of n1', 'loose at work', 'loose just over'])
  expect(more()?.textContent).toBe('See all')
  tap(more())
  expect(rows().map((r) => look(r).title)).toEqual(['title of n1', 'loose at work', 'loose just over', 'Old fix', 'Checking prices'])
  // Kept on the device: drawn again, still open.
  band([s('n3', 2, { projectId: 'notes', title: 'Old fix' })], [], null, [], notes)
  expect(rows().map((r) => look(r).title)).toEqual(['Old fix'])
})

it('a long history fills three rows, then offers one See all toggle', () => {
  band([s('w', 1, { status: 'working' }), ...Array.from({ length: 6 }, (_, i) => s(`d${i}`, 10 + i, { status: i % 2 ? 'idle' : 'done' }))])
  expect(rows().map((r) => look(r).title)).toEqual(['title of w', 'title of d0', 'title of d1'])
  expect(more()?.textContent).toBe('See all')
  tap(more())
  expect(rows()).toHaveLength(7)
})

it('French history controls use the catalog', () => {
  act(() => setLang('fr'))
  band([s('r0', 60), s('r1', 240), s('mine', 5), s('other', 10), s('older', 100)], [auto('a1', 'Veille des prix', [run('r0'), run('r1')])])
  expect(more()?.textContent).toBe('Tout voir')
  tap(more())
  expect(rows().map((r) => look(r).title)).toContain('Veille des prix')
  expect(more()?.textContent).toBe('Voir moins')
})

it('a conversation with no repo that is over and still asks: a plain finished row, folded; one that waits has no mark', () => {
  const draw = (x: Session) => {
    const snap = { now: NOW, projects: [], sessions: [{ ...x, projectId: 'divers', messageCount: 4, origin: 'weevils' }], optimizers: [] } as unknown as Snapshot
    act(() => root.render(<LooseRows snap={snap} current={null} open={(id) => opened.push(id)} />))
    // A plain finished one is behind « 1 done »: unfolded to be looked at.
    const fold = host.querySelector('.nx-loose .nx-more[aria-expanded="false"]')
    if (fold) tap(fold)
    const row = host.querySelector('.nx-loose .nx-row:not(.nx-more)')!
    return { sub: row.querySelector('.nx-row-sub')?.textContent ?? '', mark: row.querySelector('.nx-mark')!.innerHTML, folded: !!fold }
  }
  const waits = draw(s('w', 5, { status: 'needs_user', attention: 'Allow the push?' }))
  const plain = draw(s('p', 5))
  expect(plain.folded).toBe(false)
  expect(waits).toMatchObject({ folded: false, sub: 'Allow the push?', mark: '' })
  const asks = draw(s('a', 5, { openQuestions: [{ key: 'q', text: 'Pick one of the two names.' }] }))
  expect({ sub: asks.sub, mark: asks.mark }).toEqual({ sub: plain.sub, mark: plain.mark })
  expect(plain).toMatchObject({ sub: '' })
  expect(plain.mark).not.toBe('')
})

it('the conversations with no repo (no weevils repo here): plain rows like a project\'s, no band, no label, only while at work or just over', () => {
  const snap = { now: NOW, projects: [], optimizers: [], sessions: [
    s('mine', 5, { projectId: 'divers', messageCount: 4, origin: 'weevils' }),
    s('busy', 60 * 30, { projectId: 'divers', messageCount: 4, origin: 'weevils', status: 'working', live: true }),
    s('test', 5, { projectId: 'divers', messageCount: 4, origin: 'weevils', cwd: '/tmp/warmtest' }),
    s('old', 60 * 30, { projectId: 'divers', messageCount: 4, origin: 'weevils' }),
    s('typed', 5, { projectId: 'divers', messageCount: 4, origin: 'terminal' }),
  ] } as unknown as Snapshot
  act(() => root.render(<LooseRows snap={snap} current={null} open={(id) => opened.push(id)} />))
  // At work: a row. Just over: behind « 1 done ».
  expect([...host.querySelectorAll('.nx-loose .nx-row-title')].map((e) => e.textContent)).toEqual(['title of busy', 'title of mine'])
  expect(host.querySelector('.nx-loose .nx-more')).toBeNull()
  expect([...host.querySelectorAll('.nx-loose .nx-row-title')].map((e) => e.textContent)).toEqual(['title of busy', 'title of mine'])
  expect(host.querySelector('.band')).toBeNull()
  expect(host.querySelector('[style]')).toBeNull()
  expect(host.querySelector('.nx-loose .nx-row.nx-sub')).not.toBeNull()
  expect(host.querySelector('.nx-project-head')).toBeNull()
  // None at work and none just over: nothing at all.
  act(() => root.render(<LooseRows snap={{ ...snap, sessions: [snap.sessions[3]] }} current={null} open={() => {}} />))
  expect(host.innerHTML).toBe('')
})

it('the engine at work is a quiet word on the line of a row that works or waits, never on a resting row, never before an engine is connected (r1008)', () => {
  const list = [
    s('busy', 1, { status: 'working', tool: 'codex', now: 'Reading the cart' }),
    s('waits', 2, { status: 'needs_user', tool: 'claude', attention: 'Allow the push?' }),
    s('quiet', 3, { status: 'working', tool: 'claude' }),
    s('over', 4, { status: 'idle', tool: 'codex' }),
  ]
  const draw = (engines?: string[]) => {
    const snap = { now: NOW, projects: [project], sessions: list, optimizers: [], ...(engines ? { engines } : {}) } as unknown as Snapshot
    act(() => root.render(<ProjectGroup snap={snap} project={project} color="p1" current={null} open={() => {}} page={() => {}} />))
  }
  draw(['claude', 'codex'])
  const subs = () => Object.fromEntries(rows().map((r) => [r.querySelector('.nx-row-title')?.textContent, r.querySelector('.nx-row-sub')?.textContent ?? '']))
  expect(subs()).toEqual({ 'title of busy': 'Codex · Reading the cart', 'title of waits': 'Claude · Allow the push?', 'title of quiet': 'Claude' })
  expect(host.querySelectorAll('.nx-row-sub .engine-name')).toHaveLength(3)
  // A fresh install, both sign-ins on the machine, nothing tapped yet: no engine named anywhere.
  draw([])
  expect(subs()).toEqual({ 'title of busy': 'Reading the cart', 'title of waits': 'Allow the push?', 'title of quiet': '' })
  expect(host.querySelector('.engine-name')).toBeNull()
})

it('a project\'s running site: nothing while the project is folded; unfolded, one quiet coloured link « See the site », no icon, that opens the site on the first tap', async () => {
  siteList.splice(0, siteList.length, { id: 'mac:shop', name: 'shop', machine: 'mac', port: 5173, projectId: 'shop', open: '/?__wv=k5173.mac' })
  const pages: unknown[] = []
  const snap = { now: NOW, projects: [project], sessions: [s('a', 5)], optimizers: [] } as unknown as Snapshot
  const draw = () => act(() => root.render(<ProjectGroup snap={snap} project={project} color="p1" current={null} open={() => {}} page={(p) => pages.push(p)} />))
  draw()
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  const link = host.querySelector<HTMLElement>('.nx-site-row')!
  expect(link.textContent).toBe('See the site')
  expect(link.querySelector('.living.lk-look')).not.toBeNull()
  expect(link.querySelector('svg, .nx-mark')).toBeNull()
  expect(link.classList.contains('nx-row')).toBe(false)
  // A plain link opened on the first tap (in a tab of its own); only an iPhone's home-screen app opens it as a page.
  expect(link.getAttribute('href')).toBe('/?__wv=k5173.mac')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(pages).toEqual([])
  // Folded by a tap on its name: the link goes with its sessions.
  await tap(host.querySelector('.nx-project-head'))
  expect(host.querySelector('.nx-site-row')).toBeNull()
  expect(host.textContent).not.toContain('See the site')
  siteList.length = 0
})

for (const n of [0, 1, 2, 3, 5]) it(`draws ${n} working conversations before recent filler and starts compact on a fresh opening`, () => {
  const list = [...Array.from({ length: n }, (_, i) => s(`work-${i}`, 100 + i, { status: 'working', tool: i % 2 ? 'codex' : 'claude' })), ...Array.from({ length: 20 }, (_, i) => s(`past-${i}`, i + 1))]
  localStorage.setItem('weevils-collapsed', JSON.stringify({ 'shop/done': false }))
  band(list)
  expect(rows()).toHaveLength(Math.max(3, n))
  expect(rows().slice(0, n).every(r => look(r).cls.includes('nx-active'))).toBe(true)
  tap(more()); expect(rows()).toHaveLength(n + 20)
  act(() => root.render(null))
  band(list)
  expect(rows()).toHaveLength(Math.max(3, n))
  expect(more()?.textContent).toBe('See all')
})

it('expanded history keeps order through transitions and new rows, collapse recomputes compact membership and restores focus', () => {
  const list = Array.from({ length: 8 }, (_, i) => s(`past-${i}`, i + 1))
  band(list); tap(more())
  const before = rows().map(r => look(r).title)
  const updated = list.map((r, i) => i === 6 ? { ...r, status: 'working' as const } : r)
  band([s('fresh', 0), ...updated])
  expect(rows().map(r => look(r).title)).toEqual([...before, 'title of fresh'])
  tap(more())
  expect(rows().map(r => look(r).title)).toEqual(['title of past-6', 'title of fresh', 'title of past-0'])
  expect(document.activeElement).toBe(more())
})

it('counts one star per working conversation from its first message, across the sidebar and machines', () => {
  const live = (id: string, extra: Partial<Session> = {}) => s(id, 1, { status: 'working', messageCount: 1, ...extra })
  const snap = { now: NOW, projects: [project], sessions: [
    live('order'), live('copy', { thread: 'order' }), live('labels'),
    live('loose', { projectId: 'divers' }), live('offline', { offline: true }),
    live('archived', { archived: true }), live('page'), live('auto', { projectId: 'auto' }),
    live('finished', { status: 'done' }),
  ], pageBand: [{ session: 'page' }] } as unknown as Snapshot
  act(() => root.render(<LooseRows snap={snap} current={null} open={() => {}} />))
  expect(host.querySelectorAll('.nx-loose .spin.fluo')).toHaveLength(1)
  expect(sidebarWork(snap).map(row => row.id)).toEqual(['order', 'labels', 'loose'])
})
