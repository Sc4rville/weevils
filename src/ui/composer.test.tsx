// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../api', () => ({ api: {} }))
import { Composer, STOP_ANSWER_MS, STOP_SEEN_MS, type Attachment, type StopOutcome } from './bits'
import { setLang } from '../i18n'
import { CAPTURE_OFFER_MS } from './capture-suggestion'

let root: Root
let host: HTMLDivElement
let send = vi.fn<(text: string) => void>()
let attach = vi.fn<(text: string, files: Attachment[]) => void>()
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  sessionStorage.clear()
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  send = vi.fn(); attach = vi.fn()
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clipboard-proposal')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  vi.useRealTimers(); vi.restoreAllMocks(); setLang(null)
})
const render = (draft?: { text: string; n: number }) => act(() => root.render(<Composer label="message" placeholder="message" horizontal captureSuggestions onSend={send} onAttach={attach} draft={draft} />))
const pasted = (file?: File) => {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files: file ? [file] : [] } })
  act(() => host.querySelector('textarea')!.dispatchEvent(event))
  return event
}
const proposal = () => host.querySelector<HTMLButtonElement>('.capture-offer')

it('attaches a pasted screenshot at once, with its thumbnail, and sends it only on submit', async () => {
  render({ text: 'look at this', n: 1 })
  let event!: Event
  await act(async () => { event = pasted(new File(['photo'], 'capture.png', { type: 'image/png' })) })
  expect(event.defaultPrevented).toBe(true)
  expect(proposal()).toBeNull(); expect(host.textContent).toContain('1 photo')
  expect(host.querySelector('.attach-thumbs img')).not.toBeNull()
  expect(attach).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled()
  await act(async () => host.querySelector('form')!.requestSubmit())
  expect(attach).toHaveBeenCalledWith('look at this', [expect.objectContaining({ name: 'capture.png', type: 'image/png' })])
  expect(send).not.toHaveBeenCalled()
})
it('takes as many photos as the person picks, in one message: no cap at 6, one row of thumbnails that scrolls', async () => {
  render({ text: 'all of them', n: 1 })
  const photos = Array.from({ length: 14 }, (_, i) => new File(['photo'], `p${i}.png`, { type: 'image/png' }))
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { value: photos.slice(0, 9), configurable: true })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  Object.defineProperty(input, 'files', { value: photos.slice(9), configurable: true })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  await vi.waitFor(() => expect(host.querySelectorAll('.attach-thumbs img')).toHaveLength(14))
  expect(host.textContent).toContain('14 photos')
  await act(async () => host.querySelector('form')!.requestSubmit())
  expect(attach).toHaveBeenCalledTimes(1)
  expect(attach.mock.calls[0][1].map((f) => f.name)).toEqual(photos.map((f) => f.name))
})

it('takes any kind of file in every box that takes attachments: a PDF picked, pasted or dropped goes as a file', async () => {
  render()
  const picker = host.querySelector<HTMLInputElement>('input[type=file]')!
  expect(picker.hasAttribute('accept')).toBe(false)
  expect(host.querySelector('[aria-label="attach a file or photo"]')).not.toBeNull()
  await act(async () => { pasted(new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })) })
  await vi.waitFor(() => expect(host.querySelector('.attach-file')?.textContent).toBe('notes.pdf'))
})

it('leaves text paste and native selection alone, isolates text gestures, and protects composing Enter', async () => {
  render({ text: 'long draft '.repeat(80), n: 1 })
  const field = host.querySelector('textarea')!
  expect(field.getAttribute('wrap')).toBe('off'); expect(field.getAttribute('rows')).toBe('1')
  expect(pasted().defaultPrevented).toBe(false)
  field.setSelectionRange(20, 35); expect(field.selectionStart).toBe(20); expect(field.selectionEnd).toBe(35)
  const pageGesture = vi.fn(); document.addEventListener('touchmove', pageGesture)
  act(() => field.dispatchEvent(new Event('touchmove', { bubbles: true, cancelable: true })))
  expect(pageGesture).not.toHaveBeenCalled()
  document.removeEventListener('touchmove', pageGesture)
  act(() => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })))
  expect(send).not.toHaveBeenCalled()
  await act(async () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
  expect(send).toHaveBeenCalledTimes(1)
})
const pointer = (fine: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') ? !fine : fine && q.includes('fine'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
const key = async (field: HTMLTextAreaElement, init: KeyboardEventInit) => {
  const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })
  await act(async () => { field.dispatchEvent(e) })
  return e
}
it('on a computer, Enter sends from the roomy box and Shift+Enter or a composing word keeps writing', async () => {
  pointer(true)
  act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} draft={{ text: 'hello', n: 1 }} />))
  const field = host.querySelector('textarea')!
  expect((await key(field, { shiftKey: true })).defaultPrevented).toBe(false)
  expect((await key(field, { isComposing: true })).defaultPrevented).toBe(false)
  expect(send).not.toHaveBeenCalled()
  expect((await key(field, {})).defaultPrevented).toBe(true)
  expect(send).toHaveBeenCalledWith('hello')
  vi.unstubAllGlobals()
})
it('on a computer, Shift+Enter in the one-line box opens a new line in the roomy box; Enter then sends both lines', async () => {
  pointer(true)
  render({ text: 'first', n: 1 })
  await key(host.querySelector('textarea')!, { shiftKey: true })
  const roomy = host.querySelector('textarea')!
  expect(roomy.classList.contains('horizontal-editor')).toBe(false)
  expect(roomy.value).toBe('first\n')
  expect(send).not.toHaveBeenCalled()
  await key(roomy, {})
  expect(send).toHaveBeenCalledWith('first')
  vi.unstubAllGlobals()
})
it('on a phone, Return in the roomy box adds a line and only the send button sends', async () => {
  pointer(false)
  act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} draft={{ text: 'hello', n: 1 }} />))
  expect((await key(host.querySelector('textarea')!, {})).defaultPrevented).toBe(false)
  expect(send).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})
it('does not read the clipboard when persistent access is unavailable or denied', async () => {
  const read = vi.fn()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(navigator.permissions, 'query').mockResolvedValue({ state: 'denied' } as PermissionStatus)
  Object.defineProperty(navigator.clipboard, 'read', { value: read, configurable: true })
  render()
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(read).not.toHaveBeenCalled(); expect(proposal()).toBeNull()
})

it('does not poll or request access when the browser does not support persistent clipboard permissions', async () => {
  const read = vi.fn()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(navigator.permissions, 'query').mockRejectedValue(new TypeError('unsupported permission'))
  Object.defineProperty(navigator.clipboard, 'read', { value: read, configurable: true })
  render()
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(read).not.toHaveBeenCalled()
  expect(proposal()).toBeNull()
  await act(async () => { pasted(new File(['photo'], 'manual.png', { type: 'image/png' })) })
  expect(host.textContent).toContain('1 photo')
})
it('offers an authorized clipboard image at focus, then does not resurface the same expired image', async () => {
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(navigator.permissions, 'query').mockResolvedValue({ state: 'granted' } as PermissionStatus)
  const blob = new Blob(['photo'], { type: 'image/png' })
  const read = vi.fn().mockResolvedValue([{ types: ['image/png'], getType: async () => blob }])
  Object.defineProperty(navigator.clipboard, 'read', { value: read, configurable: true })
  vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(new Uint8Array([1, 2, 3]).buffer)
  render()
  expect(read).not.toHaveBeenCalled()
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(proposal()).not.toBeNull()
  expect(attach).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(CAPTURE_OFFER_MS))
  expect(proposal()).toBeNull()
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(read).toHaveBeenCalledTimes(2)
  expect(proposal()).toBeNull()
})
it('does not offer back an image the person already pasted', async () => {
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(navigator.permissions, 'query').mockResolvedValue({ state: 'granted' } as PermissionStatus)
  const file = new File(['photo'], 'manual.png', { type: 'image/png' })
  const read = vi.fn().mockResolvedValue([{ types: ['image/png'], getType: async () => file }])
  Object.defineProperty(navigator.clipboard, 'read', { value: read, configurable: true })
  vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(new Uint8Array([4, 5, 6]).buffer)
  render()
  await act(async () => { pasted(file) })
  expect(proposal()).toBeNull(); expect(host.textContent).toContain('1 photo')
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(read).toHaveBeenCalledOnce()
  expect(proposal()).toBeNull()
})

it('empties the box in the send event itself, sends once despite a duplicate submit, and never waits for the server', async () => {
  let acknowledge!: () => void
  send.mockImplementation(() => new Promise<void>((resolve) => { acknowledge = resolve }))
  render({ text: 'one message', n: 1 })
  act(() => {
    host.querySelector('form')!.requestSubmit()
    // Before any render or server answer: the field is already empty.
    expect(host.querySelector('textarea')!.value).toBe('')
    host.querySelector('form')!.requestSubmit()
  })
  await act(async () => {})
  expect(send).toHaveBeenCalledTimes(1)
  expect(sessionStorage.getItem('weevils-draft:message')).toBeNull()
  expect(host.querySelector('form')!.getAttribute('aria-busy')).toBe('true')
  await act(async () => acknowledge())
  expect(host.querySelector('textarea')!.value).toBe('')
  expect(host.querySelector('form')!.getAttribute('aria-busy')).toBe('false')
})

it('gives the text back, before a dictation that arrived meanwhile, only when the send truly fails', async () => {
  let reject!: (e: Error) => void
  send.mockImplementation(() => new Promise<void>((_, fail) => { reject = fail }))
  render({ text: 'keep this', n: 1 })
  act(() => host.querySelector('form')!.requestSubmit())
  expect(host.querySelector('textarea')!.value).toBe('')
  render({ text: 'and this too', n: 2 })
  await act(async () => {})
  await act(async () => reject(new Error('offline')))
  expect(host.querySelector('textarea')!.value).toBe('keep this and this too')
  expect(sessionStorage.getItem('weevils-draft:message')).toBe('keep this and this too')
  expect(host.querySelector('button.send')!.hasAttribute('disabled')).toBe(false)
})

it('sends messages in order: a second one waits for the first, the box stays free', async () => {
  const done: (() => void)[] = []
  send.mockImplementation(() => new Promise<void>((resolve) => { done.push(resolve) }))
  render({ text: 'first', n: 1 })
  act(() => host.querySelector('form')!.requestSubmit())
  render({ text: 'second', n: 2 })
  act(() => host.querySelector('form')!.requestSubmit())
  await act(async () => {})
  expect(send.mock.calls.map((c) => c[0])).toEqual(['first'])
  await act(async () => done[0]())
  expect(send.mock.calls.map((c) => c[0])).toEqual(['first', 'second'])
})

it('sends the final IME value present in the field, even before React onChange', async () => {
  render({ text: 'unfinished', n: 1 })
  host.querySelector('textarea')!.value = 'final composition'
  await act(async () => host.querySelector('form')!.requestSubmit())
  expect(send).toHaveBeenCalledWith('final composition')
})

it('keeps one draft per conversation: switching and reloading never moves text between sessions', () => {
  sessionStorage.clear()
  const as = (id: string) => act(() => root.render(<Composer draftKey={`session:${id}`} label="message" placeholder="message" horizontal onSend={send} />))
  const type = (v: string) => act(() => {
    const f = host.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(f, v)
    f.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const shown = () => host.querySelector('textarea')!.value
  as('A'); type('draft for A')
  as('B'); expect(shown()).toBe('')
  type('draft for B')
  as('A'); expect(shown()).toBe('draft for A')
  expect(sessionStorage.getItem('weevils-draft:session:A')).toBe('draft for A')
  expect(sessionStorage.getItem('weevils-draft:session:B')).toBe('draft for B')
  // reload: fresh mount reads each session's own draft
  act(() => root.unmount()); root = createRoot(host)
  as('B'); expect(shown()).toBe('draft for B')
  as('A'); expect(shown()).toBe('draft for A')
})

it('a stop sign shows only while the agent works, right before the send arrow, and stops once per tap', async () => {
  const stop = vi.fn(async () => {})
  const box = (onStop?: () => Promise<void>) => act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} onStop={onStop} />))
  box()
  expect(host.querySelector('.stop-turn')).toBeNull()
  box(stop)
  const sign = host.querySelector<HTMLButtonElement>('.stop-turn')!
  expect(sign.getAttribute('aria-label')).toBe('Stop')
  // Inline, in the row of buttons, never a row of its own: the mic (when there is one) and the send arrow follow it.
  expect(sign.parentElement).toBe(host.querySelector('.send')!.parentElement)
  expect([...sign.parentElement!.children].indexOf(sign)).toBeLessThan([...sign.parentElement!.children].indexOf(host.querySelector('.send')!))
  await act(async () => { sign.click() })
  await act(async () => { sign.click() })
  expect(stop).toHaveBeenCalledOnce()
  // Pressed, it answers on the sign itself at once: « Stopping… », pulsing, and takes no second tap.
  expect(sign.classList.contains('stopping')).toBe(true)
  expect(sign.getAttribute('aria-label')).toBe('Stopping…')
  expect(sign.getAttribute('aria-disabled')).toBe('true')
  // The agent seen stopped: the sign leaves.
  box()
  expect(host.querySelector('.stop-turn')).toBeNull()
})

// Reported 2026-12-02 after the stop sign went live: « ne réagit pas, aucune UX ». A tap must never end in silence.
describe('the stop sign says what happened to the tap', () => {
  const box = (onStop?: () => Promise<void | StopOutcome>) => act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} onStop={onStop} />))
  const sign = () => host.querySelector<HTMLButtonElement>('.stop-turn')!
  const line = () => host.querySelector('.attach-line')?.textContent ?? ''
  const tap = () => act(async () => { sign().click() })

  it('the agent had finished before the tap reached it: one line says so, the sign takes a tap again', async () => {
    box(async () => ({ already: true }))
    await tap()
    expect(line()).toBe('It had already finished before the stop.')
    expect(sign().classList.contains('stopping')).toBe(false)
  })

  it('a stop that fails says why and takes a tap again', async () => {
    const stop = vi.fn(async () => { throw new Error('can’t reach this session') })
    box(stop)
    await tap()
    expect(line()).toBe('Not stopped yet (can’t reach this session): tap the square again.')
    expect(sign().classList.contains('stopping')).toBe(false)
    await tap()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('a stop with no answer says so after 10 s, never a sign stuck on « Stopping… »', async () => {
    vi.useFakeTimers()
    box(() => new Promise(() => {}))
    await tap()
    expect(sign().classList.contains('stopping')).toBe(true)
    await act(async () => { vi.advanceTimersByTime(STOP_ANSWER_MS) })
    expect(line()).toBe('weevils is not answering, try again.')
    expect(sign().classList.contains('stopping')).toBe(false)
  })

  it('the agent still working 8 s after a stop it took: one line says so, the sign takes a tap again', async () => {
    vi.useFakeTimers()
    box(async () => ({}))
    await tap()
    await act(async () => { vi.advanceTimersByTime(STOP_SEEN_MS - 100) })
    expect(sign().classList.contains('stopping')).toBe(true)
    expect(line()).toBe('')
    await act(async () => { vi.advanceTimersByTime(200) })
    expect(line()).toBe('Still running: tap the square again.')
    expect(sign().classList.contains('stopping')).toBe(false)
  })

  it('the agent seen stopped in time: the sign leaves, no line', async () => {
    vi.useFakeTimers()
    box(async () => ({}))
    await tap()
    box()
    await act(async () => { vi.advanceTimersByTime(STOP_SEEN_MS + STOP_ANSWER_MS) })
    expect(host.querySelector('.stop-turn')).toBeNull()
    expect(line()).toBe('')
  })
})

// The box alive (convo/composer.css): what moves reflects what happens, and the box takes the focus only when nothing
// else holds the person.
describe('the box alive', () => {
  const inSight = () => vi.spyOn(HTMLFormElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 500, width: 400, height: 60, top: 500, bottom: 560, left: 0, right: 400, toJSON() {} } as DOMRect)
  const roomy = (props: Partial<Parameters<typeof Composer>[0]> = {}) => act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} {...props} />))
  const field = () => host.querySelector('textarea')!
  afterEach(() => vi.unstubAllGlobals())

  it('on a computer, the box in sight takes the focus as it shows, without moving the page', async () => {
    pointer(true); inSight()
    const focus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus')
    roomy()
    await act(async () => {})
    expect(document.activeElement).toBe(field())
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('never takes the focus from another field, nor when several boxes show at once, nor on a phone', async () => {
    pointer(true); inSight()
    const other = document.createElement('input'); document.body.append(other); other.focus()
    roomy()
    await act(async () => {})
    expect(document.activeElement).toBe(other)
    other.remove()
    act(() => root.render(<><Composer label="a" placeholder="a" multiline onSend={send} /><Composer label="b" placeholder="b" multiline onSend={send} /></>))
    await act(async () => {})
    expect(host.contains(document.activeElement)).toBe(false)
    act(() => root.render(<></>))
    pointer(false)
    roomy()
    await act(async () => {})
    expect(document.activeElement).not.toBe(field())
  })

  it('on a computer, the caret is back in the box after the arrow is clicked', async () => {
    pointer(true)
    roomy({ draft: { text: 'hello', n: 1 } })
    const arrow = host.querySelector<HTMLButtonElement>('.send')!
    arrow.focus()
    await act(async () => arrow.click())
    expect(send).toHaveBeenCalledWith('hello')
    expect(document.activeElement).toBe(field())
  })

  it('on a phone, an empty box shows a resting caret after its field, gone as soon as there is text', () => {
    pointer(false)
    roomy()
    const bar = host.querySelector('.rest-caret')!
    expect(bar).not.toBeNull()
    expect(bar.previousElementSibling).toBe(field())
    expect(bar.getAttribute('aria-hidden')).toBe('true')
    roomy({ draft: { text: 'hi', n: 1 } })
    expect(host.querySelector('.rest-caret')).toBeNull()
    act(() => root.render(<></>))
    pointer(true)
    roomy()
    expect(host.querySelector('.rest-caret')).toBeNull()
  })

  it('the arrow fires once as the message leaves, in the frame the box empties; never with less motion', async () => {
    const animate = vi.fn()
    Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true })
    roomy({ draft: { text: 'go', n: 1 } })
    act(() => host.querySelector('form')!.requestSubmit())
    expect(field().value).toBe('')
    expect(animate).toHaveBeenCalledOnce()
    expect(animate.mock.contexts[0]).toBe(host.querySelector('.send svg'))
    expect(JSON.stringify(animate.mock.calls[0][0])).toContain('translateY(-5px)')
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    roomy({ draft: { text: 'again', n: 2 } })
    act(() => host.querySelector('form')!.requestSubmit())
    expect(animate).toHaveBeenCalledOnce()
    delete (Element.prototype as { animate?: unknown }).animate
  })

  it('files joining come in a beat apart (three beats at most) and those already there keep theirs', async () => {
    const paste = (...files: File[]) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { files } })
      act(() => host.querySelector('textarea')!.dispatchEvent(event))
    }
    render()
    const pdf = (n: number) => new File(['%PDF'], `f${n}.pdf`, { type: 'application/pdf' })
    await act(async () => { paste(pdf(1), pdf(2), pdf(3), pdf(4)) })
    await vi.waitFor(() => expect(host.querySelectorAll('.attach-file')).toHaveLength(4))
    const lags = () => [...host.querySelectorAll<HTMLElement>('.attach-file')].map((f) => f.style.animationDelay)
    expect(lags()).toEqual(['', '40ms', '80ms', '80ms'])
    const first = host.querySelector('.attach-file')
    await act(async () => { paste(pdf(5)) })
    await vi.waitFor(() => expect(host.querySelectorAll('.attach-file')).toHaveLength(5))
    expect(host.querySelector('.attach-file')).toBe(first)
    expect(lags()).toEqual(['', '40ms', '80ms', '80ms', ''])
  })
})
