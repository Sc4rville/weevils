// @vitest-environment happy-dom
// The top of next's side bar (docs/next-interaction.md « The top of the side bar »): everyone's own column — their name
// as they set it, their photo or its first letter, weevboss one tap away when it is the first column — its page « Just
// for you », and on weevils' author's install what waits for the next version (own.tsx).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ReleaseNotes } from '../../shared/release-notes.ts'

let notes: ReleaseNotes = { released: null, pending: { commits: 0, notes: [] } }
vi.mock('../../src/api.ts', () => ({ api: { releaseNotes: async () => notes } }))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { OwnGroup, NextOwnPage, ReleaseBlock, sideLine } = await import('./own.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')
const M = (await import('../../src/i18n/own-column.ts')).default

const snap = (config: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  version: 1, now: 1, sessions: [], machines: [], projects: [], optimizers: [], pageBand: [],
  config: { userName: 'Alex', exposeDomain: '', publicHost: '', ...config }, ...more,
}) as unknown as Snapshot

let root: Root
let host: HTMLDivElement
const did: unknown[] = []
beforeEach(() => {
  did.length = 0
  localStorage.removeItem('weevils-collapsed')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async (s: Snapshot, el: React.ReactNode) => {
  const ctx = { snap: s, colors: {}, now: 1, push: (p: unknown) => void did.push(p), back: () => {} } as never
  await act(async () => root.render(<Ctx.Provider value={ctx}>{el}</Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const group = (s: Snapshot, top: boolean) => (
  <OwnGroup snap={s} current={null} open={(id) => void did.push(['open', id])} page={(p) => void did.push(p)} top={top} busy={false}
    newConversation={() => void did.push('new')}>
    <button className="loose">Casting to the TV</button>
  </OwnGroup>
)
const tap = (el: Element | null) => act(() => (el as HTMLElement).click())

it('anyone\'s first column is their own: their name as set, the first letter with no photo, weevboss behind it', async () => {
  const s = snap({ own: { name: 'alex' } })
  await mount(s, group(s, true))
  expect(host.querySelector('.nx-own-band .nx-project-name')!.textContent).toBe('alex')
  expect(host.querySelector('.nx-face-letter')!.textContent).toBe('A')
  expect(host.querySelector('img')).toBeNull()
  // Its conversations with no repo sit in it.
  expect(host.querySelector('.nx-own-band .loose')).not.toBeNull()
  // The photo's place opens weevboss's conversation (what weevils' logo did), and says so.
  const face = host.querySelector<HTMLButtonElement>('.nx-boss-logo')!
  expect(face.getAttribute('aria-label')).toBe('Open weevboss')
  await tap(face)
  expect(did.at(-1)).toEqual(['open', null])
  // « > » its page, « + » a conversation with no repo.
  await tap(host.querySelector('[aria-label="Open alex"]'))
  expect(did.at(-1)).toEqual({ kind: 'own' })
  // « / » their files, as on every repo's column.
  await tap(host.querySelector('[aria-label="Your files"]'))
  expect(did.at(-1)).toEqual({ kind: 'own-files' })
  await tap(host.querySelector('[aria-label="New conversation with no repo"]'))
  expect(did.at(-1)).toBe('new')
  // Its name folds it, kept on the device.
  await tap(host.querySelector('.nx-fold'))
  expect(host.querySelector('.nx-fold')!.getAttribute('aria-expanded')).toBe('false')
  expect(JSON.parse(localStorage.getItem('weevils-collapsed') ?? '{}').__own).toBe(true)
})

it('with a photo, the photo, asked from weevils itself; under weevils\' column (the author\'s), it opens their page', async () => {
  const s = snap({ author: true, own: { name: 'samvils', avatar: 1796600000000 } })
  await mount(s, group(s, false))
  const img = host.querySelector<HTMLImageElement>('img.nx-face')!
  expect(img.getAttribute('src')).toBe('/api/me/avatar?v=1796600000000')
  expect(host.querySelector('.nx-project-name')!.textContent).toBe('samvils')
  // Not the first column: weevboss is weevils' logo above; the photo opens their own page, and the row is not lit.
  await tap(host.querySelector('.nx-boss-logo'))
  expect(did.at(-1)).toEqual({ kind: 'own' })
  expect(host.querySelector('.nx-boss-row')!.classList.contains('nx-active')).toBe(false)
})

it('« Just for you » lists what is theirs: memory, their automations and pages, their look', async () => {
  const s = snap({ own: { name: 'alex' }, custom: { rev: 'r', themes: [{ id: 'my-dusk', name: 'dusk' }], style: false } }, {
    optimizers: [{ id: 'a1', title: 'Night lens', state: 'idle' }, { id: 'a2', title: 'Proposed one', state: 'proposed' }],
    pageBand: [{ slug: 'board', title: 'My board', kind: 'list', path: '/p/list/board', session: 's1' }],
  })
  await mount(s, <NextOwnPage />)
  const text = host.textContent ?? ''
  expect(text).toContain('Just for you')
  expect(text).toContain('Memory')
  expect(text).toContain('Automations · 1')
  expect(text).toContain('Night lens')
  expect(text).not.toContain('Proposed one')
  expect(text).toContain('Pages · 1')
  expect(text).toContain('1 theme of your own')
  const row = (label: string) => [...host.querySelectorAll('button.row')].find((b) => b.textContent?.includes(label))!
  await tap(row('Your files'))
  expect(did.at(-1)).toEqual({ kind: 'own-files' })
  await tap(row('Memory'))
  expect(did.at(-1)).toEqual({ kind: 'memory' })
  await tap(row('Night lens'))
  expect(did.at(-1)).toEqual({ kind: 'auto', id: 'a1' })
  await tap(row('My board'))
  expect(did.at(-1)).toEqual({ kind: 'page-studio', slug: 'board' })
})

it('weevils\' page on its author\'s install: the version out and what waits on next, in the changelog\'s words', async () => {
  notes = { released: { tag: 'v1.0.0', version: '1.0', at: Date.UTC(2026, 11, 7) }, pending: { commits: 5, notes: [{ title: 'Your own column at the top', lines: [] }, { title: 'Updates follow next', lines: [] }] } }
  await mount(snap({ author: true }), <ReleaseBlock />)
  const text = host.textContent ?? ''
  expect(text).toMatch(/Released: weevils 1\.0 · (7 Dec|Dec 7)/)
  expect(text).toContain('On next, waiting for the next version: 2 changes')
  expect([...host.querySelectorAll('.nx-release-notes li')].map((l) => l.textContent)).toEqual(['Your own column at the top', 'Updates follow next'])
  // The side bar's quiet row under « weevils ».
  expect(sideLine(notes, M.en)).toBe('1.0 released · 2 waiting on next')
  expect(sideLine({ released: null, pending: { commits: 3, notes: [] } }, M.en)).toBe('3 waiting on next')
})
