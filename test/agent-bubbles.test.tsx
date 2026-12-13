// @vitest-environment happy-dom
// Someone else writing in a thread (a connected agent with its key, a connector such as ChatGPT, another session): their
// words are a bubble like the person's, against the left edge, each author in its own colour, its name only where the
// author changes. weevboss's own words and an automation's brief keep their look.
import fs from 'node:fs'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Message } from '../shared/api'
import { Messages } from '../src/ui/bits'
import { setLang } from '../src/i18n'
vi.mock('../src/ui/app-context', () => ({
  useApp: () => ({
    snap: {
      config: { authors: [{ id: 'weevboss', name: 'weevboss', color: '' }, { id: 'chatgpt-pal', name: 'Pal (ChatGPT)', color: '' }, { id: 'scout', name: 'Scout', color: '#14b8a6' }], userName: 'Alex' },
      projects: [], machines: [], sessions: [],
      optimizers: [{ id: '811c154e93', title: 'Opportunity hunter' }],
    },
    push: vi.fn(),
  }),
}))
vi.mock('../src/ui/ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
const at = (i: number) => 1_000_000 + i * 1000
const thread: Message[] = [
  { id: 'u1', role: 'user', text: 'What are the agents up to?', at: at(1) },
  { id: 'a1', role: 'assistant', text: 'Two checked in overnight.', at: at(2) },
  { id: 'p1', role: 'orchestrator', author: 'chatgpt-pal', text: 'The pricing draft is ready.', at: at(3) },
  { id: 'p2', role: 'orchestrator', author: 'chatgpt-pal', text: 'Two questions are in the PR.', at: at(4) },
  { id: 's1', role: 'orchestrator', author: 'scout', text: 'Docs crawl at 140 of 212 pages.', at: at(5) },
  { id: 'a2', role: 'assistant', text: 'Thanks both.', at: at(6) },
  { id: 'p3', role: 'orchestrator', author: 'chatgpt-pal', text: 'Done, the PR is updated.', at: at(7) },
  { id: 'x1', role: 'orchestrator', author: 'some-bot', text: 'Nightly notes: nothing urgent.', at: at(8) },
  { id: 'w1', role: 'orchestrator', text: 'A note from weevboss itself.', at: at(9) },
  { id: 'o1', role: 'orchestrator', author: '811c154e93', text: 'Look for new leads and write the report.', at: at(10) },
]
const bubble = (id: string) => host.querySelector<HTMLElement>(`[data-mid="${id}"]`)!
const who = (id: string) => bubble(id).querySelector(':scope > .in > .who')?.textContent ?? ''
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

it("weevboss's thread: every other author's words are a bubble of their own colour, named only when the author changes", async () => {
  await act(async () => root.render(<Messages messages={thread} author="weevboss" />))
  for (const id of ['p1', 'p2', 's1', 'p3', 'x1']) expect(bubble(id).classList.contains('peer'), id).toBe(true)
  // weevboss, an automation's brief, the person and the replies keep their look.
  for (const id of ['u1', 'a1', 'a2', 'w1', 'o1']) expect(bubble(id).classList.contains('peer'), id).toBe(false)
  expect(who('p1')).toBe('Pal (ChatGPT)')
  expect(who('p2')).toBe('')
  expect(who('s1')).toBe('Scout')
  expect(who('p3')).toBe('Pal (ChatGPT)')
  expect(who('x1')).toBe('some-bot')
  // weevboss names nobody in its own thread but the others.
  expect(who('w1')).toBe('')
  // Its declared colour; a declared author with none, or one unknown to the config, gets a stable one of the palette.
  expect(bubble('s1').style.getPropertyValue('--who')).toBe('#14b8a6')
  expect(bubble('p1').style.getPropertyValue('--who')).toMatch(/^var\(--p\d+\)$/)
  expect(bubble('p3').style.getPropertyValue('--who')).toBe(bubble('p1').style.getPropertyValue('--who'))
  expect(bubble('x1').style.getPropertyValue('--who')).toMatch(/^var\(--p\d+\)$/)
  expect(bubble('w1').classList.contains('ext')).toBe(false)
})

it("a session's thread: an agent writing in is a bubble too, weevboss's brief keeps its band", async () => {
  await act(async () => root.render(<Messages session messages={[thread[8], { id: 'c1', role: 'assistant', text: 'On it.', at: at(11) }, thread[4], thread[2]]} author="claude" />))
  expect(bubble('w1').classList.contains('peer')).toBe(false)
  expect(bubble('s1').classList.contains('peer')).toBe(true)
  expect(bubble('p1').classList.contains('peer')).toBe(true)
  expect(who('s1')).toBe('Scout')
  expect(who('p1')).toBe('Pal (ChatGPT)')
})

it("next draws the bubble as the person's, mirrored on the left, with no edge line", () => {
  const css = fs.readFileSync('next/src/next.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.msg\.band\.orch\.peer\s*$/.test(m[1].trim()))
  const body = rules.map((m) => m[2]).join(';')
  expect(rules.map((m) => m[1]).join()).toContain('.nx-thread')
  expect(body).toMatch(/border-radius:\s*var\(--bubble-r\)/)
  expect(body).toMatch(/margin-right:\s*auto/)
  expect(body).toMatch(/width:\s*fit-content/)
  expect(body).toMatch(/border-inline:\s*0/)
})
