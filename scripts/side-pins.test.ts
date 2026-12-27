// The side bar's pins (2026-11-26): a pinned drawer wears a small pin between its icon and its name, unpinned it is
// gone; every drawer (projects, misc, autonomous, pages, settings) is pinned, taken out or left to its own rule from
// Your factory. Your factory's Sessions: every session, the most recent first, a run of one repo stepping its tone.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Project, Snapshot } from '../shared/api.ts'
import { DRAWERS, drawerShown } from '../shared/drawers.ts'
import { drawerOn, drawerPinned, flipProject, looseSessions, pinnedProject, runTone, sessionRuns } from '../next/src/factory.tsx'
import { automationRun, LOOSE_GRACE, LOOSE_WAITING, looseInSideBar } from '../shared/loose.ts'

const p = (id: string, repos = [id]): Project => ({ id, name: id, kind: 'repo', repos, where: {}, lastActivityAt: 0 })
const snap = (over: Partial<Snapshot>) => ({ pinnedRepos: [], hiddenProjects: [], sessions: [], projects: [], optimizers: [], sideDrawers: {}, ...over }) as unknown as Snapshot
const ses = (id: string, projectId: string, at: number, status = 'done') => ({ id, projectId, lastActivityAt: at, status, archived: false })
afterEach(() => { for (const d of DRAWERS) flipProject(`drawer:${d}`, null); flipProject('shop', null); flipProject('session:a', null) })

describe('the pin', () => {
  it('is on a pinned project, gone once it is unpinned or switched off', () => {
    expect(pinnedProject(snap({ pinnedRepos: ['shop-web'] }), p('shop', ['shop-web']))).toBe(true)
    expect(pinnedProject(snap({}), p('shop', ['shop-web']))).toBe(false)
    expect(pinnedProject(snap({ pinnedRepos: ['shop-web'], hiddenProjects: ['shop'] }), p('shop', ['shop-web']))).toBe(false)
    flipProject('shop', false)
    expect(pinnedProject(snap({ pinnedRepos: ['shop-web'] }), p('shop', ['shop-web']))).toBe(false)
  })
  it('sits in the icon of every drawer that can be pinned, never on weevils', () => {
    const main = fs.readFileSync(path.join(import.meta.dirname, '../next/src/main.tsx'), 'utf8')
    const pages = fs.readFileSync(path.join(import.meta.dirname, '../next/src/pages.tsx'), 'utf8')
    expect(main.match(/<PinMark /g)).toHaveLength(2) // a repo, autonomous (a conversation with no repo is never pinned)
    expect(pages).toMatch(/<Icon name="page" \/>\{pinned && <PinMark name="pages" onUnpin=\{onUnpin\} \/>\}/)
    // A tap on the pin unpins: every pin of the side bar carries what takes its drawer out.
    expect(main.match(/<PinMark [^\n>]*onUnpin=/g)).toHaveLength(2)
    const pin = fs.readFileSync(path.join(import.meta.dirname, '../next/src/pin.tsx'), 'utf8')
    expect(pin).toMatch(/e\.stopPropagation\(\)/)
    const css = fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8')
    expect(css).toMatch(/\.nx-pin\.nx-pin-tap \{ pointer-events: auto/)
    expect(css).toMatch(/\.nx-pin\.nx-pin-tap::before \{ content: ''; position: absolute; inset: -16px -9px; \}/)
    expect(main).not.toMatch(/WeevbossLogo[^\n]*PinMark/)
  })
})

describe('every drawer, chosen in Your factory', () => {
  const facts = { autonomous: false }
  it('left alone, each keeps its own rule; no catch-all drawer any more', () => {
    expect(DRAWERS).not.toContain('misc')
    expect(drawerShown(undefined, 'autonomous', facts)).toBe(false)
    expect(drawerShown(undefined, 'pages', facts)).toBe(true)
  })
  it('settings is no drawer: always in the side bar like weevils, no pin on it, no switch for it, whatever was kept', () => {
    expect(DRAWERS).not.toContain('settings')
    const main = fs.readFileSync(path.join(import.meta.dirname, '../next/src/main.tsx'), 'utf8')
    // Drawn with no condition before it and no pin in its mark.
    expect(main).toMatch(/\n\s*<div className="nx-settings"><FootBand toNext=\{false\} factory mark=\{<span className="nx-repo-mark"><Icon name="settings" \/><\/span>\} \/><\/div>/)
    expect(main).not.toMatch(/'settings'\)/)
  })
  it('pinned, always there; out, never', () => {
    for (const d of DRAWERS) expect(drawerShown(true, d, facts)).toBe(true)
    for (const d of DRAWERS) expect(drawerShown(false, d, { autonomous: true })).toBe(false)
  })
  it('no requests band in the side bar, and no switch for one: the requests page opens from the « you » page', () => {
    // Every category of Your factory is a drawer since 90cbfdc3 (2026-12-07); requests never was one again.
    expect(DRAWERS).not.toContain('requests')
    const main = fs.readFileSync(path.join(import.meta.dirname, '../next/src/main.tsx'), 'utf8')
    expect(main).not.toMatch(/RequestsBand|requests-band/)
    expect(fs.existsSync(path.join(import.meta.dirname, '../next/src/requests-band.tsx'))).toBe(false)
    expect(fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8')).not.toMatch(/\.nx-requests/)
    // Since 2026-12-17 settings keep only what a person changes; the way in is the « you » page's line.
    expect(fs.readFileSync(path.join(import.meta.dirname, '../next/src/own.tsx'), 'utf8')).toMatch(/go\(\{ kind: 'requests' \}\)/)
    expect(fs.readFileSync(path.join(import.meta.dirname, '../src/ui/bands.tsx'), 'utf8')).not.toMatch(/kind: 'requests'/)
  })
  it('a switch flipped shows at once, with its pin', () => {
    const s = snap({})
    expect(drawerPinned(s, 'pages')).toBe(false)
    flipProject('drawer:pages', true)
    expect(drawerPinned(s, 'pages')).toBe(true)
    flipProject('drawer:pages', false)
    expect(drawerOn(s, 'pages')).toBe(false)
  })
})

describe('a conversation started with no repo', () => {
  const NOW = 1_800_000_000_000
  const c = (o: Record<string, unknown>) => ({ id: 'a', projectId: 'divers', status: 'done', live: false, cwd: '/home/me', origin: 'weevils', messageCount: 6, queued: 0, lastActivityAt: NOW - 3600_000, ...o }) as never
  it('is never a band nor a project, never a drawer of its own: rows of the person\'s own column while they work', () => {
    const s = snap({ sessions: [ses('a', 'divers', 5, 'idle'), ses('b', 'divers', 4), ses('c', 'shop', 3)] as never, pageBand: [{ slug: 'x', session: 'b' }] as never })
    expect(looseSessions(s).map((x) => x.id)).toEqual(['a'])
    const main = fs.readFileSync(path.join(import.meta.dirname, '../next/src/main.tsx'), 'utf8')
    expect(main).toMatch(/p\.id !== AUTO_DIR && p\.id !== MISC && shownNow\(snap, p\)/)
    expect(main).not.toMatch(/LooseBand|LooseStrip|nx-loose-strip|pinSession|sessionPinned/)
    // The person's own column holds them (own.tsx OwnGroup), on every install; never weevils' column (the author's).
    expect(main).toMatch(/<OwnGroup[\s\S]*?<LooseRows snap=\{snap\} current=\{current\} open=\{open\}[^>]*\/>\s*<\/OwnGroup>/)
    expect(main).not.toMatch(/extra=\{looseShownNow/)
    const factory = fs.readFileSync(path.join(import.meta.dirname, '../next/src/factory.tsx'), 'utf8')
    expect(factory).not.toMatch(/looseBand|pinSession|sessionPinned/)
  })
  it('shows while it works, a short while once over, then only in Sessions: nothing piles up', () => {
    const old = NOW - LOOSE_GRACE - 1
    expect(looseInSideBar(c({ status: 'working', live: true, lastActivityAt: NOW - 86400_000 }), NOW)).toBe(true)
    expect(looseInSideBar(c({ queued: 1, lastActivityAt: old }), NOW)).toBe(true)
    // Blocked on a dialog (a permission): there until answered.
    expect(looseInSideBar(c({ status: 'needs_user', live: true, lastActivityAt: NOW - 86400_000 }), NOW)).toBe(true)
    // Just over: a short while, then gone.
    expect(looseInSideBar(c({ lastActivityAt: NOW - 60_000 }), NOW)).toBe(true)
    expect(looseInSideBar(c({ lastActivityAt: old }), NOW)).toBe(false)
    expect(looseInSideBar(c({ lastActivityAt: old, status: 'idle', live: true }), NOW)).toBe(false)
    // Started in a terminal or headless: watched there, here only while it works.
    expect(looseInSideBar(c({ lastActivityAt: NOW - 60_000, origin: 'terminal' }), NOW)).toBe(false)
    expect(looseInSideBar(c({ lastActivityAt: NOW - 60_000, origin: 'headless' }), NOW)).toBe(false)
    expect(looseInSideBar(c({ status: 'working', origin: 'terminal' }), NOW)).toBe(true)
    // Over with a question left for the person, or cut off: a little longer, never for good.
    expect(looseInSideBar(c({ lastActivityAt: old, openQuestions: [{ key: 'a:m:0', text: 'Pick one?' }] }), NOW)).toBe(true)
    expect(looseInSideBar(c({ lastActivityAt: old, status: 'needs_user' }), NOW)).toBe(true)
    expect(looseInSideBar(c({ lastActivityAt: NOW - LOOSE_WAITING - 1, openQuestions: [{ key: 'a:m:0', text: 'Pick one?' }] }), NOW)).toBe(false)
    expect(looseInSideBar(c({ lastActivityAt: NOW - LOOSE_WAITING - 1, status: 'interrupted' }), NOW)).toBe(false)
    // The one open on screen stays while it is.
    expect(looseInSideBar(c({ lastActivityAt: old }), NOW, 'a')).toBe(true)
  })
  it('an automation\'s run is its automation\'s row, never one of these; a run taken over is the person\'s', () => {
    const run = automationRun([{ id: 'x', sessionId: 'live', handedOver: ['mine'], runs: [{ sessionId: 'r1' }, { sessionId: 'r2', handedOver: true }] }] as never)
    expect(run(c({ id: 'live' }))).toBe(true)
    expect(run(c({ id: 'r1' }))).toBe(true)
    expect(run(c({ id: 'gone', cwd: '/home/me/projects/.auto/.811c154e93' }))).toBe(true)
    expect(run(c({ id: 'r2' }))).toBe(false)
    expect(run(c({ id: 'mine', cwd: '/home/me/projects/.auto/.811c154e93' }))).toBe(false)
    expect(run(c({ id: 'plain' }))).toBe(false)
    const main = fs.readFileSync(path.join(import.meta.dirname, '../next/src/main.tsx'), 'utf8')
    expect(main).toMatch(/!run\(s\) && looseInSideBar\(s, snap\.now, current\)/)
  })
  it('shows a live side quest from the first star, even before its first reply', () => {
    for (const messageCount of [0, 1]) {
      expect(looseInSideBar(c({ messageCount, status: 'working' }), NOW)).toBe(true)
      expect(looseInSideBar(c({ messageCount, status: 'idle' }), NOW)).toBe(false)
    }
  })
  it('never a test run, an automation run, an offline worker or an archived conversation', () => {
    expect(looseInSideBar(c({ cwd: '/tmp/warmtest', status: 'working' }), NOW)).toBe(false)
    expect(looseInSideBar(c({ origin: 'automation-run', status: 'working' }), NOW)).toBe(false)
    expect(looseInSideBar(c({ offline: true, status: 'working' }), NOW)).toBe(false)
    expect(looseInSideBar(c({ archived: true, status: 'working' }), NOW)).toBe(false)
  })
})

describe('Sessions', () => {
  it('lists every session, the most recent first, each run of one repo stepping from 0', () => {
    const runs = sessionRuns([ses('a', 'shop', 1), ses('b', 'shop', 5), ses('c', 'pli', 4), ses('d', 'shop', 3), ses('e', 'shop', 2)] as never)
    expect(runs.map((r) => `${r.s.id}${r.run}`)).toEqual(['b0', 'c0', 'd0', 'e1', 'a2'])
  })
  it('every band of a long run differs from the one above it', () => {
    const tones = Array.from({ length: 20 }, (_, i) => runTone(i))
    for (let i = 1; i < tones.length; i++) expect(Math.abs(tones[i] - tones[i - 1])).toBe(1)
  })
  it('separates a run by tone alone, never a line', () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8')
    const rule = css.split('\n').find((l) => l.startsWith('.nx-fx-band.nx-fx-session {'))!
    expect(rule).toMatch(/var\(--run, 0\)/)
    expect(rule).not.toMatch(/border|box-shadow/)
  })
})
