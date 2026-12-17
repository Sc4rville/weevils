// @vitest-environment happy-dom
// For you on a computer (fy-side.tsx): which conversation a post has behind it, which post is being read, where a
// word written beside it goes (the first through the post, the next straight to the conversation), and that a tap on
// a post's head brings its conversation and box instead of the sheet, while a narrow pane keeps the sheet.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouFeed, ForYouItem } from '../../shared/foryou.ts'

const srv = vi.hoisted(() => ({ feed: null as unknown, calls: [] as string[] }))
vi.mock('../../src/api.ts', () => {
  const run = async (what: string) => (srv.calls.push(what), { ok: true as const, id: 'x' })
  return {
    api: {
      foryou: async () => srv.feed,
      foryouOlder: async () => ({ items: [], more: false }),
      foryouSeen: (ids: string[]) => run(`seen ${ids.join(',')}`),
      foryouReply: (id: string, text: string) => run(`reply ${id} ${text}`),
      foryouAct: (id: string, action: string) => run(`act ${id} ${action}`),
      send: (id: string, text: string) => run(`send ${id} ${text}`),
      attach: (id: string, text: string, files: unknown[]) => run(`attach ${id} ${text} ${files.length}`),
      main: (text: string) => run(`main ${text}`),
      mainAttach: (text: string, files: unknown[]) => run(`mainAttach ${text} ${files.length}`),
      session: async (id: string) => ({
        session: { id, title: 'Jump physics', status: 'idle', tool: 'claude', projectId: 'myshop', lastActivityAt: 0 },
        messages: [
          { id: 'u1', role: 'user', text: 'make the jump feel right', at: 1 },
          { id: 'a1', role: 'assistant', text: 'Done: **the jump** now feels right.', at: 2 },
        ],
      }),
    },
  }
})

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { ForYouPage } = await import('../../src/ui/foryou.tsx')
const { resetForYou } = await import('../../src/ui/foryou-store.ts')
const { Ctx } = await import('../../src/ui/app-context.tsx')
const { setLang } = await import('../../src/i18n/index.ts')
const { ForYouBeside, conversationOf, postAt, readingLine, sendBeside } = await import('./fy-side.tsx')

const NOW = Date.now()
const post = (p: Partial<ForYouItem> & { id: string }): ForYouItem => ({ kind: 'session', tone: 'result', at: NOW - 60_000, who: 'session', text: 'The jump now feels right.', ...p }) as ForYouItem
const FROM_SESSION = post({ id: 's:s1', projectId: 'myshop', sessionId: 's1', title: 'Jump physics', reply: 'session', open: { page: 'session', id: 's1' } })
const FROM_BOSS = post({ id: 'b:1', kind: 'boss', who: 'weevboss', title: 'Three things are ready', text: 'Three things are ready.', reply: 'boss', open: { page: 'boss' } })
const MAIL = post({ id: 'm:1', kind: 'mail', who: 'juno', title: 'Lunch', text: 'Lunch tomorrow?', reply: 'mail' })

describe('the conversation behind a post', () => {
  it('is the session it came from, weevboss when the reply goes to weevboss, nothing for a mail', () => {
    expect(conversationOf(FROM_SESSION, [])).toEqual({ kind: 'session', id: 's1', box: true })
    expect(conversationOf(FROM_BOSS, [])).toEqual({ kind: 'boss', box: true })
    expect(conversationOf(MAIL, [])).toBeNull()
    // A talk is its own conversation, in its card: nothing runs beside it, whatever it says of a session.
    expect(conversationOf(post({ id: 'talk:t1', kind: 'talk', who: 'weevboss', sessionId: 's1', reply: 'session' }), [{ id: 's1' }])).toBeNull()
    expect(conversationOf(post({ id: 'x', kind: 'insight', who: 'weevils' }), [])).toBeNull()
  })
  it('a session whose channel is down shows its words, with no box to write in', () => {
    const quiet = { ...FROM_SESSION, reply: undefined }
    expect(conversationOf(quiet, [{ id: 's1' }])).toEqual({ kind: 'session', id: 's1', box: false })
    expect(conversationOf(quiet, [])).toBeNull()
  })
})

describe('the post being read', () => {
  it('starts with the first post, reads in the upper third, and reaches the last post at the end', () => {
    expect(readingLine(0, 5000, 1000)).toBe(24)
    expect(readingLine(2000, 5000, 1000)).toBe(300)
    expect(readingLine(4000, 5000, 1000)).toBe(976)
    expect(readingLine(0, 800, 1000)).toBe(24)
  })
  it('is the post under the line, or the last one above it', () => {
    const posts = [{ id: 'a', top: -400 }, { id: 'b', top: 120 }, { id: 'c', top: 700 }]
    expect(postAt(posts, 300)).toBe('b')
    expect(postAt(posts, 100)).toBe('a')
    expect(postAt([{ id: 'a', top: 50 }], 10)).toBe('a')
    expect(postAt([], 10)).toBeNull()
  })
})

describe('a word written beside a post', () => {
  beforeEach(() => { srv.calls = []; sessionStorage.clear() })
  const fy = { reply: (id: string, text: string) => (srv.calls.push(`reply ${id} ${text}`), Promise.resolve()), markSeen: (ids: string[]) => void srv.calls.push(`seen ${ids.join(',')}`) }
  const about = (title: string) => `(under "${title}")`

  it('goes through the post the first time (its session gets it quoted), then straight to the session', async () => {
    const conv = conversationOf(FROM_SESSION, [])!
    await sendBeside(FROM_SESSION, conv, 'and the double jump?', [], { fy, filesAbout: about })
    await sendBeside(FROM_SESSION, conv, 'thanks', [], { fy, filesAbout: about })
    expect(srv.calls).toEqual(['reply s:s1 and the double jump?', 'send s1 thanks'])
  })
  it('to weevboss: the post as context the first time, then weevboss\'s own thread', async () => {
    const conv = conversationOf(FROM_BOSS, [])!
    await sendBeside(FROM_BOSS, conv, 'which ones?', [], { fy, filesAbout: about })
    await sendBeside(FROM_BOSS, conv, 'merge them', [], { fy, filesAbout: about })
    expect(srv.calls).toEqual(['reply b:1 which ones?', 'main merge them'])
  })
  it('with files: the post quoted with them for a session, then the files alone', async () => {
    const conv = conversationOf(FROM_SESSION, [])!
    const file = { name: 'a.png', type: 'image/png', data: 'AA' }
    await sendBeside(FROM_SESSION, conv, 'this one', [file], { fy, filesAbout: about })
    await sendBeside(FROM_SESSION, conv, 'and this', [file], { fy, filesAbout: about })
    expect(srv.calls).toEqual(['attach s1 > The jump now feels right\n\nthis one 1', 'seen s:s1', 'attach s1 and this 1'])
  })
})

describe('For you with its side', () => {
  let root: Root
  let host: HTMLElement
  const snap = (): Snapshot => ({
    version: 1, now: NOW, machines: [{ id: 'm', name: 'm' }],
    projects: [{ id: 'myshop', name: 'myshop', kind: 'repo', repos: ['myshop'], where: {}, lastActivityAt: 0 }],
    sessions: [{ id: 's1', title: 'Jump physics', status: 'idle', tool: 'claude', projectId: 'myshop', lastActivityAt: NOW, background: 0, messageCount: 2, queued: 0 }],
    h24: [], conversations: [], conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 },
    main: [], mainWorking: false, mainHasScreen: false, mainQueued: 0, devil: { enabled: false, working: false }, pinnedRepos: [],
    config: { userName: '', exposeDomain: '', publicHost: 'app.example', authors: [] }, foryou: { rev: 1, unseen: 0 },
  }) as unknown as Snapshot
  const feed = (items: ForYouItem[]): ForYouFeed => ({ rev: 1, items, pulse: { working: 0, delivered: 0, waiting: 0, auto: 0 } }) as unknown as ForYouFeed
  const flush = () => act(() => new Promise((r) => setTimeout(r, 40)))
  const render = (on: boolean) => {
    const ctx = { snap: snap(), now: NOW, offline: false, colors: { myshop: 'p4' }, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} }
    act(() => root.render(<Ctx.Provider value={ctx as never}><ForYouBeside pane={host} on={on}><ForYouPage /></ForYouBeside></Ctx.Provider>))
  }
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    setLang('en')
    srv.calls = []
    sessionStorage.clear()
    localStorage.clear()
    resetForYou()
    srv.feed = feed([FROM_BOSS, FROM_SESSION])
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    setLang(null)
  })

  it('a phone waiting for its feed settles into the resting scene only after an empty answer', async () => {
    let finish!: (value: ForYouFeed) => void
    srv.feed = new Promise<ForYouFeed>((resolve) => { finish = resolve })
    render(false)
    await flush()
    expect(host.querySelector('.weevil-loading [role=status]')?.textContent).toBe('Checking for new posts…')
    expect(host.querySelector('.fy-end')).toBeNull()
    await act(async () => finish(feed([])))
    await flush()
    expect(host.querySelector('.weevil-loading')).toBeNull()
    expect(host.querySelector('.fy-end .resting')).not.toBeNull()
  })

  it('a tap on a post brings its conversation as plain words beside the stream, and the box sends there', async () => {
    render(true)
    await flush()
    await act(async () => void host.querySelector<HTMLElement>('[data-fy="s:s1"] .fy-post-head')!.click())
    await flush()
    await flush()
    expect(host.querySelector('.fy-sheet')).toBeNull()
    const side = host.querySelector<HTMLElement>('.fy-side[data-conv="s:s1"]')!
    expect(side.querySelector('.fy-side-title')!.textContent).toBe('Jump physics')
    expect(side.querySelector('.fy-side-flow')!.textContent).toContain('make the jump feel right')
    expect(side.querySelector('.fy-side-flow strong')!.textContent).toBe('the jump')
    expect(side.querySelector('.bubble, .msg')).toBeNull()
    // A name only where the voice changes, never the session's own agent over its replies (convo/speakers.ts).
    expect([...side.querySelectorAll('.fy-side-who')].map((w) => w.textContent)).toEqual(['you'])
    const field = side.querySelector('textarea')!
    expect(field.placeholder).toBe('Reply to Jump physics')
    for (const words of ['and the double jump?', 'thanks']) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words)
        field.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => side.querySelector('form')!.requestSubmit())
      await flush()
    }
    expect(srv.calls.filter((c) => !c.startsWith('seen'))).toEqual(['reply s:s1 and the double jump?', 'send s1 thanks'])
    // Shown at once, before the session has them.
    expect(side.querySelector('.fy-side-flow')!.textContent).toContain('thanks')
  })

  it('a narrow pane (a phone) keeps the post\'s sheet, with no side', async () => {
    render(false)
    await flush()
    await act(async () => void host.querySelector<HTMLElement>('[data-fy="s:s1"] .fy-post-head')!.click())
    await flush()
    expect(host.querySelector('.fy-sheet')).not.toBeNull()
    expect(host.querySelector('.fy-side')).toBeNull()
  })
})
