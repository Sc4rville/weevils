// @vitest-environment happy-dom
// A session's question answered from For you (foryou-answer.tsx): its answers as one card (choice-card.tsx). Answers
// that combine (an AskUserQuestion with multiSelect) are ticked and sent together: each toggled on the agent's screen,
// then its « Submit »; never one tap that sends one answer at once.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'

const srv = vi.hoisted(() => ({ keys: [] as string[] }))
vi.mock('../api', () => ({
  api: {
    foryou: async () => ({ rev: 1, items: [], pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } }),
    foryouSeen: async () => ({ ok: true }),
    key: async (id: string, key: string) => { srv.keys.push(`${id} ${key}`); return { ok: true } },
  },
}))

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { ForYouItemView } = await import('./foryou')
const { resetForYou } = await import('./foryou-store')
const { Ctx } = await import('./app-context')
const { setLang } = await import('../i18n')

const NOW = Date.now()
const POST: ForYouItem = { id: 's:s1', kind: 'session', tone: 'question', who: 'session', at: NOW - 60_000, projectId: 'shop', sessionId: 's1', title: 'Launch prep', text: 'Which pages should ship tonight?', reply: 'session', open: { page: 'session', id: 's1' } } as ForYouItem
const session = (multi: boolean) => ({
  id: 's1', projectId: 'shop', title: 'Launch prep', status: 'needs_user', machineId: 'm', tool: 'claude', attention: 'Which pages should ship tonight?',
  choices: [{ id: 't:0', label: 'Home' }, { id: 't:1', label: '✓ Pricing' }, { id: 't:2', label: 'Blog' }, ...(multi ? [{ id: 't:3', label: 'Send my answers' }] : [])],
  ...(multi ? { multiChoice: { submit: 't:3' } } : {}),
})
const snap = (multi: boolean): Snapshot => ({
  version: 1, now: NOW, machines: [{ id: 'm', name: 'm' }], projects: [{ id: 'shop', name: 'shop', kind: 'repo', repos: ['shop'], where: {}, lastActivityAt: 0 }], sessions: [session(multi)], h24: [], conversations: [],
  conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 }, main: [], mainWorking: false, mainHasScreen: false, mainQueued: 0,
  devil: { enabled: false, working: false }, pinnedRepos: [], config: { userName: '', exposeDomain: '', publicHost: 'app.example', authors: [] }, foryou: { rev: 1, unseen: 0 },
}) as unknown as Snapshot

let root: Root
let host: HTMLElement
function render(multi: boolean) {
  const ctx = { snap: snap(multi), now: NOW, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><ForYouItemView item={POST} /></Ctx.Provider>))
}
const tap = async (el: Element) => { await act(async () => { (el as HTMLElement).click() }) }
const rows = () => [...host.querySelectorAll<HTMLButtonElement>('.fy-dec-opt')]

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  resetForYou()
  srv.keys = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('answers that combine are ticked, then sent together: each toggled, then the agent\'s own Submit', async () => {
  render(true)
  expect(rows().map((r) => [r.textContent, r.getAttribute('role')])).toEqual([['Home', 'checkbox'], ['Pricing', 'checkbox'], ['Blog', 'checkbox']])
  // Pricing is ticked on the agent's screen already: shown ticked, and left as it is.
  expect(rows().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
  await tap(rows()[0])
  await tap(rows()[1])
  await tap(rows()[2])
  expect(srv.keys).toEqual([])
  await tap([...host.querySelectorAll('.fy-dec-send')][0])
  expect(srv.keys).toEqual(['s1 choice:t:0', 's1 choice:t:1', 's1 choice:t:2', 's1 choice:t:3'])
  expect([...host.querySelectorAll('.fy-dec-said li')].map((li) => li.textContent)).toEqual(['✓ Home', '✓ Blog'])
})

it('a single answer is picked, and Send sends that one', async () => {
  render(false)
  expect(rows().map((r) => r.getAttribute('role'))).toEqual(['radio', 'radio', 'radio'])
  await tap(rows()[1])
  await tap(host.querySelector('.fy-dec-send')!)
  expect(srv.keys).toEqual(['s1 choice:t:1'])
})
