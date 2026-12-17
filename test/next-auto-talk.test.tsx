// @vitest-environment happy-dom
// An automation's conversation is a session's screen, one code path (docs/next-interaction.md): the app's own session
// page with its one-row head. Since 905a6465 (2026-12-07) it is pushed over the automation's overview from its
// « Conversation » row, in the autonomous colour, its back naming the automation (back is the overview again).
import fs from 'node:fs'
import path from 'node:path'
import { act, useContext } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Optimizer, Snapshot } from '../shared/api.ts'

vi.mock('../src/api', () => ({ api: { auto: async () => ({ runs: [] }), autoRun: async () => null } }))
// The session page, reduced to the app's real Shell in its session layout, taking what its host holds for it
// (SessionSide: kicker and colour) as the real one does (src/ui/pages.tsx).
vi.mock('../src/ui/pages.tsx', async () => {
  const { createContext } = await import('react')
  const { Shell } = await import('../src/ui/shell.tsx')
  const SessionSide = createContext<{ side: unknown; kicker: string; slot?: string } | null>(null)
  return {
    SessionSide,
    PageView: ({ page }: { page: { id: string } }) => {
      const held = useContext(SessionSide)
      return (
        <Shell slot={held?.slot ?? 'p2'} kicker={held?.kicker ?? 'weevils'} title={`Session ${page.id}`} sessionLayout headerControls={<button>opus 5.5 · high effort</button>}>
          <p>hello</p>
        </Shell>
      )
    },
  }
})

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { NextAutoPage, NextAutoConversation, AUTO_SLOT } = await import('../next/src/auto.tsx')
const { Ctx } = await import('../src/ui/app-context')

const NOW = Date.now()
const o: Optimizer = { id: 'a1', title: 'Coastal themes', why: 'make themes', repo: 'weevils', kind: 'tests', heavy: false, state: 'queued', createdAt: NOW, sessionId: 's1', origin: 's1' }
const snap = { now: NOW, projects: [], sessions: [{ id: 's1' }], optimizers: [o], h24: [], main: [], config: {} } as unknown as Snapshot

let root: Root
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it("an automation's conversation is a session's screen pushed over its overview, its back naming the automation", async () => {
  const pushed: unknown[] = []
  const ctx = { snap, now: NOW, colors: {}, push: (p: unknown) => pushed.push(p), replace: () => {}, back: () => {}, home: () => {}, theme: 'light', setTheme: () => {}, refresh: () => {} }
  await act(async () => root.render(<Ctx.Provider value={ctx as never}><NextAutoPage id="a1" /></Ctx.Provider>))
  const toTalk = host.querySelector<HTMLButtonElement>('.nx-ao-conv')!
  expect(toTalk.textContent).toMatch(/^Conversation/)
  await act(async () => toTalk.click())
  expect(pushed).toEqual([{ kind: 'auto-conv', id: 'a1' }])

  await act(async () => root.render(<Ctx.Provider value={ctx as never}><NextAutoConversation id="a1" /></Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 30)))
  const page = host.querySelector<HTMLElement>('.nx-autoconv > .page.session-page')!
  expect(page).not.toBeNull()
  // The session's own one-row head, its back the automation's name; the autonomous colour, one feature in one frame.
  const row = host.querySelector('.page-head > .in > .session-header-row')!
  expect(row.querySelector('.back')!.getAttribute('aria-label')).toBe('back · Coastal themes')
  expect(page.style.getPropertyValue('--c')).toBe(`var(--${AUTO_SLOT})`)
  // No layer over the head: no flip button any more.
  expect(host.querySelector('.nx-flip')).toBeNull()

  // A long name never pushes the title out: the back shrinks and ends on « … ».
  const css = fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = (sel: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === sel)?.[2]
  expect(rule('.nx-autoconv .page-head > .in > .session-header-row .back')).toMatch(/max-width:\s*46%/)
  expect(rule('.nx-autoconv .page-head > .in > .session-header-row .back .meta')).toMatch(/text-overflow:\s*ellipsis/)
})

it("next: every rule shaping a session's thread and box is keyed on the session page itself, wherever it is shown", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  // Only where weevboss's strip sits above it is about the host; nothing about how a session reads is.
  const hosted = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s.includes('.nx-session-host'))
  expect(hosted.sort()).toEqual(['.nx-session-host', '.nx-session-host > .page', '.nx-session-host > .page > .page-head'])
})
