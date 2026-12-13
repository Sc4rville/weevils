// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
const calls = vi.hoisted(() => ({ setupDo: vi.fn() }))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, api: { ...real.api, setupDo: calls.setupDo } }
})
import { Prose } from './bits'
import { FOCUS_BOSS } from './follow'

// A link in weevboss's words that does something (/#do=…): its answer comes in the thread, so a tap shows it at once
// (the link breathes) and then brings what weevils said into view, lit up; tapped again, the very line already there
// (2026-12-13: seven taps on « sign it in from here », every answer out of sight, « UR LINKS DONT CLICK »).

const hosts: HTMLElement[] = []
afterEach(() => {
  for (const h of hosts.splice(0)) h.remove()
  calls.setupDo.mockReset()
})

/** A thread as next draws it: weevils' line with the link, the reply under it. */
async function thread(inThread = true) {
  const host = document.createElement('div')
  host.innerHTML = inThread
    ? '<div class="nx-scroll"><div class="nx-thread"><div data-mid="setup-1" class="msg"></div><div data-mid="msg_reply" class="msg">reply</div></div></div>'
    : '<div class="nx-mo"><p class="slot"></p></div><div class="nx-scroll"><div class="nx-thread"><div data-mid="setup-1" class="msg">said</div></div></div>'
  document.body.append(host)
  hosts.push(host)
  const slot = host.querySelector<HTMLElement>(inThread ? '[data-mid="setup-1"]' : '.slot')!
  const root = createRoot(slot)
  await act(async () => root.render(<Prose text="One thing left: [sign it in from here](/#do=claude.desk), it takes a minute." />))
  const link = slot.querySelector<HTMLAnchorElement>('a.living')!
  const list = host.querySelector<HTMLElement>('.nx-thread')!
  const add = (id: string) => {
    const el = document.createElement('div')
    el.dataset.mid = id
    el.className = 'msg'
    el.textContent = 'Open Claude’s sign-in page for desk…'
    list.append(el)
    return el
  }
  return { host, link, add, line: (id: string) => host.querySelector<HTMLElement>(`[data-mid="${id}"]`)! }
}

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

it('a tap breathes at once, then the line it made weevils write is brought into view and lit up', async () => {
  let answer!: (v: unknown) => void
  calls.setupDo.mockImplementation(() => new Promise((r) => (answer = r)))
  const t = await thread()
  await act(async () => t.link.click())
  expect(calls.setupDo).toHaveBeenCalledWith('claude.desk', expect.anything())
  expect(t.link.className).toContain('busy')
  // The line lands before the answer: lit up as it lands.
  const said = t.add('setup-2')
  await wait(500)
  expect(said.classList.contains('wv-flash')).toBe(true)
  await act(async () => answer({ ok: true, said: 'setup-2' }))
  expect(t.link.className).not.toContain('busy')
})

it('tapped again: no new line, the one already there is lit up again', async () => {
  calls.setupDo.mockResolvedValue({ ok: true, said: 'setup-1' })
  const t = await thread()
  await act(async () => t.link.click())
  await wait(400)
  expect(t.line('setup-1').classList.contains('wv-flash')).toBe(true)
  expect(t.line('msg_reply').classList.contains('wv-flash')).toBe(false)
})

it('refused or unanswered: said on the link itself, never a tap that seems to do nothing', async () => {
  calls.setupDo.mockRejectedValue(new Error('offline'))
  const t = await thread()
  await act(async () => t.link.click())
  await wait(10)
  expect(t.link.className).toContain('failed')
  expect(t.link.className).not.toContain('busy')
})

it('a link outside the thread (a machine card) opens weevboss’s thread, then lights up the line there', async () => {
  const focus = vi.fn()
  addEventListener(FOCUS_BOSS, focus)
  try {
    calls.setupDo.mockResolvedValue({ ok: true, said: 'setup-1' })
    const t = await thread(false)
    await act(async () => t.link.click())
    expect(focus).toHaveBeenCalled()
    await wait(400)
    expect(t.line('setup-1').classList.contains('wv-flash')).toBe(true)
  } finally {
    removeEventListener(FOCUS_BOSS, focus)
  }
})
