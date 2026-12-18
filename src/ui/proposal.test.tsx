// @vitest-environment happy-dom
// A proposal page drawn by the app (src/ui/proposal.tsx): every option one line with a box; ticking shows the one action,
// kept across a reload; sending posts exactly the ticked items and the page then says where each one stands; « Explain »
// unfolds in place, asks the intelligence once when nothing is written, and a follow-up shows at once; a link written
// before the page became a proposal still opens it as one.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLang } from '../i18n'
import type { SideTalkView, Snapshot } from '../../shared/api.ts'
import type { ProposalItemView, ProposalView } from '../../shared/proposal'

const calls = vi.hoisted(() => [] as string[])
const fx = vi.hoisted(() => ({ view: null as unknown, afterSend: null as unknown }))
vi.mock('../api', () => ({
  ApiError: class extends Error {},
  api: {
    proposal: async (slug: string) => {
      calls.push(`read ${slug}`)
      if (!fx.view) throw Object.assign(new Error('gone'), { status: 404 })
      return fx.view
    },
    proposalSend: async (slug: string, items: string[]) => {
      calls.push(`send ${slug} ${items.join(',')}`)
      fx.view = fx.afterSend
      return fx.afterSend
    },
    proposalExplain: async (slug: string, item: string, text?: string) => {
      calls.push(`explain ${slug} ${item}${text ? ` « ${text} »` : ''}`)
      return { talk: 't1' }
    },
  },
}))

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { ProposalPage, PageInApp } = await import('./proposal')
const { Ctx } = await import('./app-context')

const NOW = Date.now()
const item = (id: string, o: Partial<ProposalItemView> = {}): ProposalItemView => ({ id, title: `Title ${id}`, what: `What ${id} gives.`, state: 'proposed', ...o })
const page = (items: ProposalItemView[], o: Partial<ProposalView> = {}): ProposalView => ({
  slug: 'pitch',
  path: '/p/proposal/pitch',
  title: 'The pitch',
  why: 'Three ways to make the app calmer.',
  items,
  from: { label: 'Calm app', session: 'sess-1', live: true },
  createdAt: NOW - 3600_000,
  updatedAt: NOW - 3600_000,
  ...o,
})

const snap = (talks: SideTalkView[] = []): Snapshot => ({
  version: 1,
  now: Date.now(),
  machines: [{ id: 'm', name: 'm' }],
  projects: [],
  sessions: [],
  h24: [],
  conversations: [],
  conversationCounts: { total: 0, pending: 0, byProject: {} },
  classifier: { running: false, queued: 0 },
  main: [],
  mainWorking: false,
  mainHasScreen: false,
  mainQueued: 0,
  devil: { enabled: false, working: false },
  pinnedRepos: [],
  optimizers: [],
  sideTalks: talks,
  config: { userName: '', exposeDomain: '', publicHost: '' },
} as Snapshot)

let root: Root
let host: HTMLElement
let pushed: unknown[]

function render(s: Snapshot, node: React.ReactNode) {
  const ctx = {
    snap: s, now: NOW, offline: false, colors: {}, push: (p: unknown) => pushed.push(p), replace: () => {}, back: () => {}, home: () => {},
    expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {},
  }
  act(() => root.render(<Ctx.Provider value={ctx}>{node}</Ctx.Provider>))
}
const flush = () => act(() => new Promise((r) => setTimeout(r, 30)))
const click = (el: Element | null | undefined) => act(async () => void (el as HTMLElement).click())
const boxes = () => [...host.querySelectorAll<HTMLElement>('.pp-pick')]
const row = (id: string) => host.querySelectorAll('.pp-card')[(fx.view as ProposalView).items.findIndex((i) => i.id === id)] as HTMLElement
const foot = () => host.querySelector('.pp-foot')?.textContent ?? ''

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('weevils-lang', 'en')
  calls.length = 0
  fx.view = null
  fx.afterSend = null
  pushed = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  setLang(null)
})

describe('proposal page', () => {
  it('reads at once: the why, then one card per option, the recommended one said, and what happens with no pick', async () => {
    fx.view = page([item('a', { cost: 'An hour', recommended: true }), item('b'), item('c')])
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    expect(host.querySelector('.pp-why')!.textContent).toBe('Three ways to make the app calmer.')
    expect(host.querySelector('.pp-from')!.textContent).toBe('From « Calm app » · 3 options')
    expect(boxes().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false'])
    expect(row('a').querySelector('.pp-title')!.textContent).toBe('Title a')
    expect(row('a').querySelector('.pp-cost')!.textContent).toBe('An hour')
    expect(row('a').querySelector('.pp-rec')!.textContent).toBe('Recommended')
    expect(row('b').querySelector('.pp-rec')).toBeNull()
    // No box to tick, no « ? »: a card, picked by a tap.
    expect(host.querySelector('[role="checkbox"], .pp-box')).toBeNull()
    expect(foot()).toBe('If you pick nothing, it goes ahead with “Title a”.')
    expect(host.querySelector('.pp-build')).toBeNull()
    // The session that wrote it opens with a tap.
    await click(host.querySelector('.pp-from button'))
    expect(pushed).toEqual([{ kind: 'session', id: 'sess-1' }])
  })

  it('ticks, keeps the ticks across a reload, sends exactly them, then shows where each one stands', async () => {
    fx.view = page([item('a'), item('b'), item('c')])
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    await click(boxes()[0])
    await click(boxes()[2])
    expect(boxes().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true'])
    expect(host.querySelector('.pp-build')!.textContent).toBe('Build these 2')
    await click(boxes()[2])
    expect(host.querySelector('.pp-build')!.textContent).toBe('Build this one')
    await click(boxes()[2])

    // A reload (or a trip back) keeps what was ticked and not sent.
    act(() => root.unmount())
    root = createRoot(host)
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    expect(boxes().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true'])

    fx.afterSend = page([item('a', { state: 'chosen', ask: 'r1' }), item('b', { state: 'declined' }), item('c', { state: 'chosen', ask: 'r2' })], { sent: { at: NOW, count: 2, to: 'session' } })
    await click(host.querySelector('.pp-build'))
    expect(calls).toContain('send pitch a,c')
    expect(host.querySelector('.pp-build')).toBeNull()
    expect(foot()).toMatch(/^Sent to « Calm app » · /)
    expect(row('a').querySelector('.pp-state')!.textContent).toBe('Chosen · not started yet')
    expect(row('b').querySelector('.pp-state')!.textContent).toBe('Not now')
    // Chosen: shown ticked, no longer a box to untick; not now: can still be ticked later.
    expect(boxes().map((b) => [b.getAttribute('aria-pressed'), b.getAttribute('aria-disabled')])).toEqual([['true', 'true'], ['false', 'false'], ['true', 'true']])
    expect(localStorage.getItem('weevils-proposal-ticks:pitch')).toBeNull()
    await click(boxes()[1])
    expect(host.querySelector('.pp-build')!.textContent).toBe('Build this one')
  })

  it('says the truth of each item: building (live), needs you, done and verified; its session opens', async () => {
    fx.view = page([
      item('a', { state: 'building', live: true, session: 's-a', note: 'Wiring the check' }),
      item('b', { state: 'building', attention: 'question', session: 's-b', note: 'Which machines?' }),
      item('c', { state: 'done', commit: 'abc1234', session: 's-c', note: 'The check passes again' }),
      item('d', { state: 'chosen', ask: 'r9' }),
    ], { sent: { at: NOW, count: 4, to: 'boss' }, from: { label: 'Gone session', live: false } })
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    expect(row('a').querySelector('.pp-state')!.textContent).toBe('Building · Wiring the check')
    expect(row('a').querySelector('.pp-pulse.on')).not.toBeNull()
    expect(row('b').querySelector('.pp-state')!.textContent).toBe('Needs you · Which machines?')
    expect(row('c').querySelector('.pp-state')!.textContent).toBe('Done · verified (abc1234) · The check passes again')
    expect(row('d').querySelector('.pp-state')!.textContent).toBe('Chosen · with weevboss')
    expect(foot()).toMatch(/^Sent to weevboss · /)
    await click(row('b').querySelector('button.pp-state'))
    expect(pushed).toEqual([{ kind: 'session', id: 's-b' }])
  })

  it('« Explain » unfolds in place: what was written at once, no call; with nothing written, asks once', async () => {
    fx.view = page([item('a', { details: 'Written by the author.' }), item('b')])
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    const explain = (id: string) => row(id).querySelector<HTMLElement>('.pp-explain')!
    await click(explain('a'))
    expect(explain('a').getAttribute('aria-expanded')).toBe('true')
    expect(row('a').querySelector('.pp-fold')!.textContent).toContain('Written by the author.')
    expect(calls.filter((c) => c.startsWith('explain'))).toEqual([])

    await click(explain('b'))
    expect(calls.filter((c) => c.startsWith('explain'))).toEqual(['explain pitch b'])
    expect(row('b').querySelector('.pp-thinking')!.textContent).toBe('Looking into it…')
    await click(explain('b'))
    await click(explain('b'))
    expect(calls.filter((c) => c.startsWith('explain'))).toEqual(['explain pitch b'])

    // The answer arrives with the snapshot: the hidden first message (the page around the option) is never shown.
    fx.view = page([item('a', { details: 'Written by the author.' }), item('b', { talk: 't1' })])
    const talk = { id: 't1', page: 'pitch/b', at: NOW, open: true, working: false, topic: '',
      turns: [{ who: 'you', text: 'CONTEXT OF THE PAGE', at: NOW }, { who: 'boss', text: 'It makes restarts safe.', at: NOW + 1 }] } as unknown as SideTalkView
    render(snap([talk]), <ProposalPage slug="pitch" title="The pitch" />)
    await act(() => new Promise((r) => setTimeout(r, 1100)))
    const fold = row('b').querySelector('.pp-fold')!.textContent!
    expect(fold).toContain('It makes restarts safe.')
    expect(fold).not.toContain('CONTEXT OF THE PAGE')
    expect(row('b').querySelector('.pp-thinking')).toBeNull()

    // A follow-up shows at once, under the answer, then goes to the same talk.
    const field = row('b').querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type])')!
    act(() => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, 'Is it risky?')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => row('b').querySelector('form')!.requestSubmit())
    expect(calls).toContain('explain pitch b « Is it risky? »')
    expect([...row('b').querySelectorAll('.pp-q')].map((q) => q.textContent)).toEqual(['Is it risky?'])
    expect(row('b').querySelector('.pp-thinking')).not.toBeNull()
  })

  it('a page that is gone says so', async () => {
    render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
    await flush()
    expect(host.querySelector('.pp-why')!.textContent).toBe('This page is gone.')
  })

  it('opens a link written before the page became a proposal as a proposal', async () => {
    fx.view = page([item('a')])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ pages: [{ slug: 'pitch', kind: 'proposal' }] }), { status: 200 }))
    render(snap(), <PageInApp path="/p/report/pitch" title="The pitch" pageKind="report" />)
    await flush()
    await flush()
    expect(host.querySelector('.pp-why')!.textContent).toBe('Three ways to make the app calmer.')
    expect(host.querySelector('iframe')).toBeNull()
  })
})

it.each(['en', 'fr'] as const)('shows who can act and suppresses an old failed status in %s', async lang => {
  setLang(lang)
  const impact = lang === 'fr' ? 'Les exports sont indisponibles.' : 'Exports are unavailable.'
  fx.view = page([
    item('attempt', { state: 'building', attention: 'failed', note: 'Internal error' }),
    item('impact', { state: 'review', attention: 'failed', note: impact }),
    item('closed', { state: 'closed' }),
    item('partial', { state: 'partial', note: lang === 'fr' ? 'Seul le PDF est disponible.' : 'Only PDF is available.' }),
  ])
  render(snap(), <ProposalPage slug="pitch" title="The pitch" />)
  await flush()
  expect(row('impact').textContent).toContain('weevboss · ' + impact)
  expect(row('partial').textContent).toContain(lang === 'fr' ? 'Résultat partiel' : 'Partial result')
  expect(row('closed').textContent).toContain(lang === 'fr' ? 'Clôturée sans résultat confirmé' : 'Closed without a confirmed result')
  expect(host.textContent).not.toMatch(/On hold|En suspens|Internal error|Needs you/i)
})
