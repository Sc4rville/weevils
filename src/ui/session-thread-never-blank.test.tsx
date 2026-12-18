// @vitest-environment happy-dom
// « pk la conv a sauté wtf » (2026-12-02): on a weevils answering in 10 to 16 s, a conversation opened (and opened
// again after each reload) on its title and « done » alone, its history blank until the first answer came back; a
// failed load left it blank for good, without a word. A thread never renders empty while its history exists: the one
// this device kept shows at once, a failed or endless load keeps it with one plain line and tries again on its own,
// and with nothing kept, the loading weevil, then the session's last message and the line (thread-load.ts).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message, Session, SessionDetail, Snapshot } from '../../shared/api.ts'

type Load = { resolve: (d: unknown) => void; reject: (e: Error) => void }
const loads = vi.hoisted(() => [] as { resolve: (d: unknown) => void; reject: (e: Error) => void }[])
vi.mock('../api', () => ({
  api: {
    session: () => new Promise((resolve, reject) => loads.push({ resolve, reject })),
    modelControls: async () => ({ threadId: 's1', tool: 'claude', models: [], selected: { model: 'opus', effort: 'high' }, active: false, appliesTo: 'next-turn' }),
    transcribeInfo: async () => ({ enabled: false }),
  },
}))
vi.mock('../push', () => ({ ensurePush: async () => {} }))
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate
globalThis.fetch = (async () => new Response('{}')) as typeof fetch

const { setLang } = await import('../i18n')
const { PageView } = await import('./pages')
const { Ctx } = await import('./app-context')
const { RETRY_MS, THREAD_TIMEOUT_MS } = await import('./thread-load')
const { KEEP_CHARS, KEEP_THREADS, forgetMemory, forgetThreads, keepThread, keptThread } = await import('./thread-keep')

const NOW = 1_800_000_000_000
const session: Session = {
  id: 's1', projectId: 'shop-app', repo: 'shop-app', machineId: 'server', tool: 'claude', title: 'Shop app redesign', status: 'idle',
  cwd: '/home/alex/shop-app', openedAt: NOW - 600_000, lastActivityAt: NOW - 30_000, workStartedAt: null, origin: 'weevils', controllable: true,
  live: true, hasScreen: true, subagents: [], background: 0, messageCount: 3, queued: 0,
  lastMessage: 'Already in place: the checkout matches what the app does today.',
} as unknown as Session
const msg = (id: string, role: Message['role'], text: string): Message => ({ id, role, text, at: NOW - 40_000 }) as Message
const detail = (texts: string[], s: Session = session): SessionDetail =>
  ({ session: s, messages: texts.map((t, i) => msg(`${s.id}-m${i}`, i % 2 ? 'assistant' : 'user', t)) }) as SessionDetail
const snap = (version: number): Snapshot => ({
  version, now: NOW, machines: [{ id: 'server', name: 'server', online: true }], projects: [], sessions: [session], h24: [], conversations: [],
  conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 }, main: [], mainWorking: false,
  mainHasScreen: false, mainQueued: 0, devil: { enabled: false, working: false }, pinnedRepos: [], config: { userName: '', exposeDomain: '', publicHost: '' },
}) as unknown as Snapshot

let root: Root
let host: HTMLElement
function render(version: number) {
  const ctx = { snap: snap(version), now: NOW, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null,
    setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><PageView page={{ kind: 'session', id: 's1' }} /></Ctx.Provider>))
}
/** Closing the page and opening it again in a new tab or after a reload: memory empty, the device's copy kept. */
function reload() {
  act(() => root.unmount())
  forgetMemory()
  root = createRoot(host)
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const answer = (l: Load, d: unknown) => act(async () => { l.resolve(d); await vi.advanceTimersByTimeAsync(20) })
const fail = (l: Load) => act(async () => { l.reject(new Error('Bad Gateway')); await vi.advanceTimersByTimeAsync(20) })
const thread = () => (host.querySelector('.session-thread')?.textContent ?? '').replace(/\s+/g, ' ').trim()
const loading = () => !!host.querySelector('.session-thread .weevil-loading')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: NOW })
  loads.length = 0
  forgetThreads()
  setLang('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setLang(null)
  forgetThreads()
  vi.useRealTimers()
})

describe('a conversation never opens blank while its history exists', () => {
  it('shows the loading weevil while its first answer is on its way, never a bare title', async () => {
    render(1)
    expect(loads).toHaveLength(1)
    expect(loading()).toBe(true)
    await answer(loads[0], detail(['redesign the app', 'Done: the app is clean and readable.']))
    expect(loading()).toBe(false)
    expect(thread()).toContain('Done: the app is clean and readable.')
  })

  it('opens again (a reload, a slow server) on the thread this device kept, at once, then takes the fresh one', async () => {
    render(1)
    await answer(loads[0], detail(['redesign the app', 'Done: the app is clean and readable.']))
    reload()
    render(2)
    // Nothing came back yet: the kept thread is there, no weevil over it, no blank.
    expect(loads).toHaveLength(2)
    expect(loading()).toBe(false)
    expect(thread()).toContain('Done: the app is clean and readable.')
    await answer(loads[1], detail(['redesign the app', 'Done: the app is clean and readable.', 'here is the reply', 'Already in place.']))
    expect(thread()).toContain('Already in place.')
  })

  it('keeps the last messages when a load fails, says so in one plain line, and tries again on its own', async () => {
    render(1)
    await answer(loads[0], detail(['redesign the app', 'Done: the app is clean and readable.']))
    reload()
    render(2)
    await fail(loads[1])
    expect(thread()).toContain('Done: the app is clean and readable.')
    expect(thread()).toContain('Not up to date: the latest messages didn’t load. Trying again…')
    expect(thread()).not.toContain('Bad Gateway')
    // No snapshot move needed: a new try comes by itself, and its answer clears the line.
    expect(loads).toHaveLength(2)
    await wait(RETRY_MS[0])
    expect(loads).toHaveLength(3)
    await answer(loads[2], detail(['redesign the app', 'Done: the app is clean and readable.', 'here is the reply', 'Already in place.']))
    expect(thread()).toContain('Already in place.')
    expect(thread()).not.toContain('Trying again')
  })

  it('with nothing kept here, a failed load shows the session’s last message and the line, never an empty thread', async () => {
    render(1)
    await fail(loads[0])
    expect(loading()).toBe(false)
    expect(thread()).toContain('Already in place: the checkout matches what the app does today.')
    expect(thread()).toContain('This conversation didn’t load. Trying again…')
  })

  it('a load that never answers counts as failed after the timeout, and the next try starts', async () => {
    render(1)
    expect(loads).toHaveLength(1)
    await wait(THREAD_TIMEOUT_MS)
    expect(thread()).toContain('This conversation didn’t load. Trying again…')
    await wait(RETRY_MS[0])
    expect(loads).toHaveLength(2)
    await answer(loads[1], detail(['redesign the app', 'Done: the app is clean and readable.']))
    expect(thread()).toContain('Done: the app is clean and readable.')
    expect(thread()).not.toContain('Trying again')
  })

  it('an empty answer never wipes a thread this device saw with messages', async () => {
    render(1)
    await answer(loads[0], detail(['redesign the app', 'Done: the app is clean and readable.']))
    render(2)
    await answer(loads[1], detail([]))
    expect(thread()).toContain('Done: the app is clean and readable.')
  })
})

describe('what the device keeps', () => {
  it('restores corrected author metadata but no stale pending controls on reconnect', () => {
    const d = detail(['Report', 'Received'])
    keepThread({ ...d, waiting: [{ ...d.messages[0], id: 'later', queued: true }] })
    expect(keptThread(session.id)?.waiting).toBeUndefined()
    const report = { ...d.messages[0], role: 'orchestrator' as const, author: 'codex', sourceThreadId: 'studio', coordination: true }
    keepThread({ ...d, messages: [report, d.messages[1]] })
    forgetMemory()
    expect(keptThread(session.id)?.messages[0]).toEqual(report)
  })

  it('keeps the threads opened last, each bounded, and forgets them all on sign out', () => {
    for (let i = 0; i < KEEP_THREADS + 3; i++) keepThread(detail(['ask', `answer ${i}`], { ...session, id: `t${i}` } as Session))
    // In memory too: the threads opened last only, not one per conversation opened all day.
    expect(keptThread('t0')).toBeNull()
    expect(keptThread('t3')?.messages.at(-1)?.text).toBe('answer 3')
    forgetMemory()
    expect(keptThread('t0')).toBeNull()
    expect(keptThread(`t${KEEP_THREADS + 2}`)?.messages.at(-1)?.text).toBe(`answer ${KEEP_THREADS + 2}`)
    const long = 'x'.repeat(5_000)
    keepThread(detail(Array.from({ length: 200 }, (_, i) => `${i} ${long}`), { ...session, id: 'big' } as Session))
    forgetMemory()
    const big = keptThread('big')!
    expect(JSON.stringify(big).length).toBeLessThanOrEqual(KEEP_CHARS)
    expect(big.messages.at(-1)?.text.startsWith('199 ')).toBe(true)
    forgetThreads()
    expect(keptThread('big')).toBeNull()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('weevils-thread'))).toEqual([])
  })
})
