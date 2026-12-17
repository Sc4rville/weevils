// @vitest-environment happy-dom
// The settings band and an open project band: machines by their name (never their id), one machines line, a job's
// state in words (never the raw last line of its log), one conversations line (import lives on its page).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { H24Activity, Machine, Project, Session, Snapshot } from '../../shared/api.ts'

const timeZone = vi.fn(async (o: { chosen?: string | null }) => ({ tz: o.chosen ?? 'Europe/Paris', chosen: !!o.chosen, device: 'Europe/Paris', machine: 'UTC' }))
const sync = vi.hoisted(() => ({ now: { state: 'off', synced: 0, total: 0, kept: false } as { state: 'off' | 'running' | 'done'; synced: number; total: number; kept: boolean } }))
const setupDo = vi.fn(async () => ({ ok: true }))
vi.mock('../api', () => ({ api: { usageRate: async () => ({ step: 15_000, end: Date.now(), buckets: [] }), timeZone, setupSync: async () => sync.now, setupDo } }))
vi.mock('../push', () => ({ ensurePush: async () => {} }))
vi.mock('./infra', async (orig) => ({ ...(await orig<typeof import('./infra')>()), UsageLine: () => null }))

for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate
const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { FootBand, ProjectBand } = await import('./bands')
const { Ctx } = await import('./app-context')
const { setLang } = await import('../i18n')

const NOW = 1_800_000_000_000
const H = 3_600_000

const session = (over: Partial<Session> = {}): Session => ({
  id: 's1', projectId: 'p', repo: 'shop', machineId: 'm-7f3a9c', tool: 'claude', title: 'refonte', status: 'working', cwd: '/x',
  openedAt: NOW - H, lastActivityAt: NOW - 60_000, workStartedAt: null, origin: 'weevils', controllable: true, live: true, hasScreen: false,
  subagents: [], background: 0, messageCount: 3, queued: 0, ...over,
})
const project: Project = { id: 'p', name: 'Shop', kind: 'repo', repos: ['shop'], where: { shop: 'm-7f3a9c' }, lastActivityAt: NOW - 60_000 }
const job: H24Activity = { id: 'job:render', title: 'Render', kind: 'job', projectId: 'p', schedule: '', enabled: true, runState: 'waiting', runStartedAt: null, lastEvent: 'npm ERR! code ELIFECYCLE', canToggle: false, nextRunAt: NOW + H, lastRunAt: NOW - 2 * H }

const snap = (machines: Machine[], over: Partial<Snapshot> = {}): Snapshot => ({
  version: 1, now: NOW, machines, projects: [project], sessions: [session()], h24: [job], conversations: [],
  conversationCounts: { total: 120, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 }, main: [], mainWorking: false,
  mainHasScreen: false, mainQueued: 0, devil: { enabled: false, working: false }, pinnedRepos: [], config: { userName: '', exposeDomain: '', publicHost: '' },
  ...over,
})

let root: Root
let host: HTMLElement
let pushed: unknown[]

function render(node: React.ReactNode, s: Snapshot, expanded: string | null = null) {
  const ctx = {
    snap: s, now: NOW, offline: false, colors: {}, push: (p: unknown) => void pushed.push(p), replace: () => {}, back: () => {}, home: () => {},
    expanded, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {},
  }
  act(() => root.render(<Ctx.Provider value={ctx}>{node}</Ctx.Provider>))
}
const rows = () => [...host.querySelectorAll('button.row')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim())
const click = (el: Element | undefined) => act(async () => void (el as HTMLElement).click())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  pushed = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setLang(null)
})

describe('settings band', () => {
  // These read its lines: this device left it open. The device is in Paris, whatever the machine running the tests.
  beforeEach(() => {
    localStorage.setItem('weevils-settings-open', '1')
    vi.stubEnv('TZ', 'Europe/Paris')
  })
  afterEach(() => {
    localStorage.removeItem('weevils-settings-open')
    vi.unstubAllEnvs()
  })

  it('folds from its name to its one band, folded by default, and this device remembers it', async () => {
    localStorage.removeItem('weevils-settings-open')
    render(<FootBand />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }]))
    const name = host.querySelector<HTMLButtonElement>('h2 button.settings-fold')!
    expect(name.textContent).toBe('settings')
    expect(name.getAttribute('aria-expanded')).toBe('false')
    expect(rows()).toEqual([])
    await click(name)
    expect(name.getAttribute('aria-expanded')).toBe('true')
    expect(rows()).toContain('log out')
    expect(localStorage.getItem('weevils-settings-open')).toBe('1')
    await click(name)
    expect(localStorage.getItem('weevils-settings-open')).toBeNull()
  })

  it('is headed settings, with one machines line that says how many are online', async () => {
    render(<FootBand />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }, { id: 'm-2', name: 'laptop', online: false }]))
    expect(host.querySelector('h2')!.textContent).toBe('settings')
    const machines = rows().filter((r) => r.includes('machines'))
    expect(machines).toHaveLength(1)
    expect(machines[0]).toContain('1 of 2 online')
    expect(rows().some((r) => r.includes('vps') || r.includes('laptop'))).toBe(false)
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent!.includes('machines')))
    expect(pushed).toEqual([{ kind: 'machine', projectId: '' }])
  })

  it('one machine: its name alone, "offline" only when it is', () => {
    render(<FootBand />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }]))
    expect(rows().find((r) => r.includes('vps'))).not.toMatch(/online|offline/)
    render(<FootBand />, snap([{ id: 'm-7f3a9c', name: 'vps', online: false }]))
    expect(rows().find((r) => r.includes('vps'))).toContain('offline')
  })

  it('only what a person changes up front: theme, language, then « more » and log out; each a label and its value, nothing under it', async () => {
    render(<FootBand />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }], { asksOpen: 3 }))
    await act(async () => {})
    // UsageLine is mocked out here (it reads the quotas). Requests live on the « you » page, not here.
    expect(rows()).toEqual(['machinesvps', 'conversationsnot synced', 'themelight', 'languageEnglish', 'more', 'new interface', 'log out'])
    expect(host.querySelectorAll('button.row .st svg')).toHaveLength(7)
    expect(host.querySelectorAll('button.row .meta')).toHaveLength(0)
    // « more » opens in place: the time zone, the agent keys (and how agents act, the version, when there are).
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent === 'more'))
    expect(rows()).toEqual(['machinesvps', 'conversationsnot synced', 'themelight', 'languageEnglish', 'more', 'time zoneParis', 'ChatGPT and agents', 'new interface', 'log out'])
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent === 'ChatGPT and agents'))
    expect(pushed).toEqual([{ kind: 'agent-keys' }])
  })

  it("weevils next's settings: no line to the old interface, five rows at most up front", async () => {
    render(<FootBand toNext={false} factory />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }], { asksOpen: 3 }))
    await act(async () => {})
    expect(rows()).toEqual(['conversationsnot synced', 'themelight', 'languageEnglish', 'more', 'log out'])
    expect(host.textContent).not.toMatch(/classic|interface|requests/)
  })

  it("the version: a release's number, never a build's commit, except on the author's install; up front only when an update waits", async () => {
    const cfg = (label: string, extra: object = {}) => ({ config: { userName: '', exposeDomain: '', publicHost: '', version: { label }, ...extra } }) as Partial<Snapshot>
    const open = async () => click([...host.querySelectorAll('button.row')].find((r) => r.textContent === 'more'))
    render(<FootBand toNext={false} factory />, snap([], cfg('63d2679')))
    await open()
    expect(rows()).toContain('version')
    expect(host.textContent).not.toContain('63d2679')
    act(() => root.unmount()); root = createRoot(host)
    render(<FootBand toNext={false} factory />, snap([], cfg('1.0')))
    await open()
    expect(rows()).toContain('version1.0')
    act(() => root.unmount()); root = createRoot(host)
    render(<FootBand toNext={false} factory />, snap([], cfg('63d2679', { author: true })))
    await open()
    expect(rows()).toContain('version63d2679')
    act(() => root.unmount()); root = createRoot(host)
    render(<FootBand toNext={false} factory />, snap([], { config: { userName: '', exposeDomain: '', publicHost: '', version: { label: '1.1', ready: true } } }))
    await act(async () => {})
    expect(rows().some((r) => r.startsWith('version1.1'))).toBe(true)
  })

  // Consent first (server/weevbook/consent.ts, 2026-12-04): a row only while there is something for the person.
  it('conversations: not synced (a tap brings the step), connect GitHub, the first copy calmly, then no row at all', async () => {
    const line = () => rows().find((r) => r.startsWith('conversations'))
    sync.now = { state: 'off', synced: 0, total: 0, kept: false }
    render(<FootBand toNext={false} factory />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }]))
    await act(async () => {})
    expect(line()).toBe('conversationsnot synced')
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent!.startsWith('conversations')))
    expect(setupDo).toHaveBeenCalledWith('sync', expect.anything())
    const first = { welcomed: true, syncing: true } as Snapshot['setup']
    for (const [now, setup, want] of [
      [{ state: 'off', synced: 0, total: 0, kept: true }, undefined, 'conversationsconnect GitHub'],
      // The very first copy the person asked for: a share, never « N of M ».
      [{ state: 'running', synced: 120, total: 340, kept: true }, first, 'conversations35% on GitHub'],
      [{ state: 'running', synced: 0, total: 0, kept: true }, first, 'conversationson their way…'],
      // 2026-12-07, « syncing 1683 of 1684 » for good: the backup after the first copy shows nowhere, whatever it counts.
      [{ state: 'running', synced: 1683, total: 1684, kept: true }, undefined, undefined],
      [{ state: 'done', synced: 340, total: 340, kept: true }, undefined, undefined],
      [{ state: 'done', synced: 340, total: 340, kept: true }, first, undefined],
    ] as const) {
      sync.now = now
      act(() => root.unmount())
      root = createRoot(host)
      render(<FootBand toNext={false} factory />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }], { setup }))
      await act(async () => {})
      await act(async () => {})
      expect(line()).toBe(want)
    }
    sync.now = { state: 'off', synced: 0, total: 0, kept: false }
  })

  it('the first copy reads in whole percents, 99 at most until the server says done', async () => {
    const { syncShare } = await import('./setup')
    expect(syncShare(1683, 1684)).toBe(99)
    expect(syncShare(1684, 1684)).toBe(99) // the server says done, then the row goes
    expect(syncShare(120, 340)).toBe(35)
    expect(syncShare(0, 0)).toBe(null)
  })
})

describe('time zone line', () => {
  beforeEach(() => {
    localStorage.setItem('weevils-settings-open', '1')
    vi.stubEnv('TZ', 'Europe/Paris')
    timeZone.mockClear()
  })
  afterEach(() => {
    localStorage.removeItem('weevils-settings-open')
    vi.unstubAllEnvs()
  })

  it('shows this device’s zone; a tap offers automatic or another zone, and a pick goes to the server', async () => {
    render(<FootBand toNext={false} factory />, snap([{ id: 'm-7f3a9c', name: 'vps', online: true }]))
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent === 'more'))
    await click([...host.querySelectorAll('button.row')].find((r) => r.textContent!.startsWith('time zone')))
    expect(rows()).toContain('automatic (Paris)')
    const select = host.querySelector<HTMLSelectElement>('.tz-other select')!
    expect([...select.querySelectorAll('option')].some((o) => o.value === 'America/New_York')).toBe(true)
    await act(async () => {
      select.value = 'America/New_York'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(timeZone).toHaveBeenCalledWith({ chosen: 'America/New_York' })
    expect(rows()).toContain('time zoneNew York')
  })
})

describe('open project band', () => {
  it('only its sessions: no machines, no code folders, no jobs, no ids', () => {
    render(<ProjectBand project={project} />, snap([{ id: 'm-7f3a9c', name: 'vps' }]), 'p')
    expect(host.textContent).not.toContain('m-7f3a9c')
    expect(host.textContent).not.toContain('npm ERR!')
    expect(rows().find((r) => r.includes('Render'))).toBeUndefined()
    expect(rows().find((r) => r.startsWith('shop'))).toBeUndefined()
    // Only « / » (the repo explorer) and « > » (the project's page) stay by the name.
    expect([...host.querySelectorAll('.chars button')].map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/files/), expect.stringMatching(/^open /)])
  })
})
