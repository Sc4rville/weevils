// @vitest-environment happy-dom
// Settings → Version (docs/updates.md): the version that runs here, « Update now » only when a checked version waits
// (ask mode), the three ways new versions come, « Go back » on a second tap, a return by itself said in one calm line.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { UpdateInfo } from '../../shared/updates.ts'

const db = vi.hoisted(() => ({ info: null as unknown as UpdateInfo, calls: [] as string[] }))

vi.mock('../api', () => ({
  api: {
    updates: async () => ({ ...db.info }),
    setUpdateMode: async (mode: string) => { db.calls.push(`mode ${mode}`); db.info = { ...db.info, mode: mode as UpdateInfo['mode'] }; return { ...db.info } },
    updateRequest: async (what: string) => { db.calls.push(what); db.info = { ...db.info, request: what as 'now' | 'previous' }; return { ...db.info } },
    release: async () => { throw new Error('404') },
    send: async (id: string, text: string) => { db.calls.push(`send ${id} ${text}`); return { id: 'm1' } },
    reapply: async () => { db.calls.push('reapply'); db.info = { ...db.info, reapply: { state: 'working', session: 's-reapply' } }; return { ...db.info } },
  },
}))

const { VersionPage } = await import('./version')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLElement
function render() {
  const ctx = {
    snap: { config: { userName: '', exposeDomain: '', publicHost: '' } } as unknown as Snapshot,
    now: Date.now(), offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {},
    expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {},
  }
  act(() => root.render(<Ctx.Provider value={ctx}><VersionPage /></Ctx.Provider>))
}
const flush = () => act(() => new Promise((r) => setTimeout(r, 30)))
const click = (el: Element | undefined) => act(async () => void (el as HTMLElement).click())
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
const text = () => host.textContent ?? ''

const base: UpdateInfo = {
  channel: 'stable', mode: 'auto',
  current: { sha: 'c'.repeat(40), version: 'v0.4.0', at: Date.UTC(2026, 11, 5) },
  previous: { sha: 'b'.repeat(40), version: 'v0.3.0', at: Date.UTC(2026, 11, 2) },
  ready: null,
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('weevils-language', 'en')
  db.info = { ...base }
  db.calls = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Settings → Version', () => {
  it('shows the release that runs here, the mode chosen, and no « Update now » when nothing waits', async () => {
    render()
    await flush()
    expect(text()).toContain('weevils 0.4')
    expect(button('Update now')).toBeUndefined()
    expect(host.querySelector('[role=radio][aria-checked=true]')?.textContent).toBe('By themselves')
    expect(text()).not.toMatch(/error|failed|warning/i)
  })
  it('ask mode: a checked version waits, one tap installs it', async () => {
    db.info = { ...base, mode: 'ask', ready: { sha: 'd'.repeat(40), version: 'v0.5.0' } }
    render()
    await flush()
    expect(text()).toContain('weevils 0.5 is ready')
    await click(button('Update now'))
    await flush()
    expect(db.calls).toEqual(['now'])
    expect(text()).toContain('Updating…')
  })
  it('changing how versions come is one tap', async () => {
    render()
    await flush()
    await click(button('Ask me'))
    await flush()
    expect(db.calls).toEqual(['mode ask'])
    expect(host.querySelector('[role=radio][aria-checked=true]')?.textContent).toBe('Ask me')
  })
  it('« Go back » asks once more in place, then goes back', async () => {
    render()
    await flush()
    await click(button('Go back to weevils 0.3'))
    expect(db.calls).toEqual([])
    await click(button('Go back'))
    await flush()
    expect(db.calls).toEqual(['previous'])
    expect(text()).toContain('Going back to the version before')
  })
  it('a version that went back by itself reads as one calm sentence; changes set aside: one line, one tap brings them back', async () => {
    db.info = { ...base, last: { outcome: 'rolled-back', at: Date.now() - 3600_000, to: { sha: 'e'.repeat(40), version: 'v0.5.0' } }, kept: { branch: 'weevils-kept/2026-12-07-1000', title: 'my colours', at: Date.now() }, reapply: { state: 'ready' } }
    render()
    await flush()
    expect(text()).toContain('weevils 0.5 didn’t start well here, so weevils went back to the version before by itself')
    expect(host.querySelector('[role=alert]')).toBeNull()
    expect(text()).toContain('Your own changes are set aside on weevils-kept/2026-12-07-1000.')
    // A tap that does something right there: the do colour (D-15).
    expect(button('Reapply my changes')?.className).toBe('living lk-do')
    await click(button('Reapply my changes'))
    await flush()
    expect(db.calls).toEqual(['reapply'])
    expect(text()).toContain('Your agent is bringing them back now')
    expect(button('Reapply my changes')).toBeUndefined()
  })
  it('changes set aside on a working copy: the line, no tap (the branch would not be taken); a try that failed says so', async () => {
    db.info = { ...base, kept: { branch: 'weevils-reapply/2026-12-07-1100', title: 'my colours', at: Date.now() }, blocked: 'worktree', reapply: { state: 'blocked' } }
    render()
    await flush()
    expect(text()).toContain('Your own changes are set aside on weevils-reapply/2026-12-07-1100.')
    expect(button('Reapply my changes')).toBeUndefined()
    act(() => root.unmount())
    root = createRoot(host)
    db.info = { ...base, kept: { branch: 'weevils-reapply/2026-12-07-1100', title: 'my colours', at: Date.now() }, reapply: { state: 'ready' }, last: { outcome: 'reapply-failed', at: Date.now() - 60_000 } }
    render()
    await flush()
    expect(text()).toContain('The last try to bring them back did not start')
    expect(button('Reapply my changes')).toBeDefined()
  })
  it('changes brought back: said once, calmly', async () => {
    db.info = { ...base, last: { outcome: 'reapplied', at: Date.now() - 60_000 } }
    render()
    await flush()
    expect(text()).toContain('Your own changes are back on this version.')
  })
  it('an edge commit reads by its date and short id; a working copy says why it waits', async () => {
    db.info = { ...base, channel: 'edge', current: { sha: 'abcdef1234567890abcdef1234567890abcdef12', at: Date.UTC(2026, 11, 7, 12) }, previous: null, blocked: 'worktree' }
    render()
    await flush()
    expect(text()).toContain('abcdef1')
    expect(text()).toContain('Updates wait here: this weevils is a working copy')
    expect(text()).toContain('No version before yet')
  })
})

describe('Settings → Version: stuck, said calmly, fixed in one tap', () => {
  it('agents always busy: since when, why, and « Update now »', async () => {
    db.info = { ...base, stuck: { why: 'busy', since: Date.UTC(2026, 11, 3) } }
    render()
    await flush()
    expect(text()).toMatch(/No new version since (3 December|December 3)/)
    expect(text()).toContain('waited over two days for a moment when no agent works')
    await click(button('Update now'))
    expect(db.calls).toEqual(['now'])
  })
  it('its update check stopped running: « Try again now » runs it', async () => {
    db.info = { ...base, stuck: { why: 'no-check', since: Date.UTC(2026, 11, 1) } }
    render()
    await flush()
    expect(text()).toContain('no longer runs by itself')
    await click(button('Try again now'))
    expect(db.calls).toEqual(['now'])
  })
  it('their own changes in the way: update and keep them, or update without them, one tap each', async () => {
    db.info = { ...base, stuck: { why: 'own-changes', since: Date.UTC(2026, 11, 1) } }
    render()
    await flush()
    expect(text()).toContain('updates are paused because of them')
    expect(text()).not.toContain('Ask weevboss')
    await click(button('Update and keep my changes'))
    expect(db.calls).toEqual(['keep'])
  })
  it('« Update without my changes » asks the updater to set them aside, then update', async () => {
    db.info = { ...base, stuck: { why: 'own-changes', since: Date.UTC(2026, 11, 1) } }
    render()
    await flush()
    await click(button('Update without my changes'))
    expect(db.calls).toEqual(['drop'])
  })
  it('weevils lost its own folder: weevboss is asked', async () => {
    db.info = { ...base, stuck: { why: 'nodir', since: Date.UTC(2026, 11, 1) } }
    render()
    await flush()
    await click(button('Ask weevboss'))
    expect(db.calls[0]).toMatch(/^send __main weevils isn’t updating here \(reason: nodir\)/)
  })
})
