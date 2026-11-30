// @vitest-environment happy-dom
// Every automation at a glance in next: one line each, its state (on, stuck, paused), what it does, what it has
// brought lately (from its runs alone) with its results page; working ones first, paused ones dimmed. A tap on a line
// opens that automation's own page. Nothing internal shows: no prompt, no ids.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { AutoRun, Optimizer, Snapshot } from '../shared/api.ts'

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { NextAutosPage } = await import('../next/src/autos.tsx')
const { Ctx } = await import('../src/ui/app-context')

const NOW = Date.now()
const H = 3_600_000
const D = 24 * H
const run = (ago: number, o: Partial<AutoRun> = {}): AutoRun => ({ at: NOW - ago, startedAt: NOW - ago - 600_000, ok: true, ...o })
const auto = (id: string, title: string, o: Partial<Optimizer>): Optimizer & { prompt: string } =>
  ({ id, title, why: '', repo: null, kind: 'watch', heavy: false, state: 'queued', createdAt: NOW - 30 * D, every: D, prompt: 'INTERNAL PROMPT step 4', ...o }) as never

let root: Root
let host: HTMLElement
let pushed: unknown[]
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  pushed = []
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function show(optimizers: Optimizer[]) {
  const snap = { now: NOW, projects: [], sessions: [], optimizers, h24: [], main: [], config: {} } as unknown as Snapshot
  const ctx = { snap, now: NOW, colors: {}, push: (p: unknown) => pushed.push(p), replace: () => {}, back: () => {}, home: () => {}, theme: 'light', setTheme: () => {}, refresh: () => {} }
  await act(async () => root.render(<Ctx.Provider value={ctx as never}><NextAutosPage /></Ctx.Provider>))
}
const lines = () => [...host.querySelectorAll<HTMLElement>('.nx-aos-row')]
const part = (row: HTMLElement, sel: string) => row.querySelector(sel)?.textContent?.trim()

const set = [
  auto('gh', 'GitHub polish', { why: 'Keeps your GitHub profile sharp.', runs: [
    run(1 * D, { summary: 'Stopped at the usage check: usage still not readable from automation runs (5th run in a row)' }),
    run(3 * D, { note: 'I skipped today\'s polish.' }), run(5 * D, { note: 'I didn\'t do the polish today.' })] }),
  auto('mk', 'Marketing advice', { paused: true, waiting: 'paused', why: 'A marketing director that studies your niche.', resultsPage: 'report/marketing-advice',
    runs: [run(4 * D, { note: '**Done:** today\'s marketing note is written.' })] }),
  auto('op', 'Opportunity hunter', { every: 3 * H, why: 'Public posts where weevils truly helps.', resultsPage: 'opportunities/leads',
    runs: [run(2 * H, { metrics: { new_leads: 2, total_leads: 60 } }), run(5 * H, { metrics: { new_leads: 1, total_leads: 58 } })] }),
  auto('pr', 'Proposal', { state: 'proposed' }),
]

it('one line each: working first, then stuck, then paused; name, state, what it does, what it brought, its page', async () => {
  await show(set)
  expect(lines().map((r) => part(r, '.nx-row-title'))).toEqual(['Opportunity hunter', 'GitHub polish', 'Marketing advice'])
  expect(host.querySelector('.nx-aos-tally')?.textContent).toBe('1 on · 1 stuck · 1 paused')
  const [op, gh, mk] = lines()
  expect(part(op, '.nx-aos-state')).toBe('on')
  expect(part(op, '.nx-aos-what')).toBe('Public posts where weevils truly helps.')
  expect(part(op, '.nx-aos-said')).toMatch(/^60 leads, 3 new (today|since [A-Z][a-z]{2})$/)
  expect(op.querySelector('.nx-aos-page a')?.getAttribute('href')).toContain('/p/opportunities/leads')
  expect(part(gh, '.nx-aos-state')).toBe('stuck')
  expect(part(gh, '.nx-aos-said')).toBe('Stuck 3 runs: usage still not readable from automation runs')
  expect(mk.classList.contains('nx-aos-paused')).toBe(true)
  expect(part(mk, '.nx-aos-state')).toBe('paused')
  expect(part(mk, '.nx-aos-said')).toBe('Today\'s marketing note is written.')
  expect(part(mk, '.nx-aos-ago')).toBe('4d ago')
  // Nothing internal, nothing alarming.
  expect(host.textContent).not.toMatch(/INTERNAL PROMPT|Proposal|\bop\b|\bgh\b|error|fail/i)
})

it('a tap on a line opens that automation\'s page; a tap on its results page does not', async () => {
  await show(set)
  const [op] = lines()
  await act(async () => op.querySelector<HTMLElement>('.nx-aos-page')!.click())
  expect(pushed).toEqual([])
  await act(async () => op.click())
  expect(pushed).toEqual([{ kind: 'auto', id: 'op' }])
})

it('none yet: one quiet line', async () => {
  await show([])
  expect(host.querySelector('.nx-aos-empty')?.textContent).toBe('No automations yet.')
})
