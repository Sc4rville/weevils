// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ transcribe: vi.fn(async () => ({ text: 'the whole long message' })) }))
const journal = vi.hoisted(() => {
  const rows = new Map<string, { id: string; scope: string; count: number; insertedAt?: number; heardAt?: number; startedAt: number; stoppedAt?: number; type: string; lang: string }>()
  const chunks = new Map<string, Blob>()
  return {
    rows, chunks,
    discardRecording: vi.fn(async (id: string) => {
      rows.delete(id)
      for (const key of chunks.keys()) if (key.startsWith(id + ':')) chunks.delete(key)
    }),
    saveRecording: vi.fn(async (r: { id: string }) => void rows.set(r.id, { ...(r as object) } as never)),
    saveVoiceChunk: vi.fn(async (r: { id: string }, n: number, b: Blob) => { rows.set(r.id, { ...(r as object) } as never); chunks.set(`${r.id}:${n}`, b) }),
    allVoiceRecordings: vi.fn(async () => [...rows.values()]),
    recordedChunks: vi.fn(async (r: { id: string; count: number }) => Array.from({ length: r.count }, (_, n) => chunks.get(`${r.id}:${n}`)!)),
  }
})
vi.mock('../api', () => ({ api }))
vi.mock('../voice-recordings', () => journal)
import { Composer } from './bits'
import { resetDictation } from './dictation'
import { updateIsBusy } from '../update-guard'
import { setLang } from '../i18n'

class Recorder {
  static last: Recorder
  state = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(public stream: { getTracks: () => { stop: () => void }[] }) { Recorder.last = this }
  static isTypeSupported = (t: string) => t === 'audio/webm'
  start() { this.state = 'recording' }
  /** A second of speech. */
  slice() { this.ondataavailable?.({ data: new Blob([new Uint8Array(600)], { type: 'audio/webm' }) }) }
  stop() { this.state = 'inactive'; this.slice(); this.onstop?.() }
}
const stopTrack = vi.fn()

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  sessionStorage.clear()
  journal.rows.clear(); journal.chunks.clear()
  api.transcribe.mockClear()
  resetDictation()
  vi.stubGlobal('MediaRecorder', Recorder)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) } })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  vi.unstubAllGlobals(); setLang(null)
})
const box = (key: string) => <Composer key={key} label="message" placeholder="message" multiline draftKey={key} onSend={() => {}} />
const mic = () => host.querySelector<HTMLButtonElement>('button[aria-label="dictate"]')!
const edit = () => host.querySelector<HTMLButtonElement>('.voice-edit')!
const send = () => host.querySelector<HTMLButtonElement>('.voice-row .send')!
/** Waits for the async work, letting React render between looks. */
const settle = (check: () => void) => vi.waitFor(async () => { await act(async () => {}); check() }, { timeout: 2000 })

it('keeps recording when its box goes away, and the words land in the box that stops it', async () => {
  act(() => root.render(box('session:__main')))
  await act(async () => mic().click())
  expect(edit()).toBeTruthy()
  Recorder.last.slice()
  // Another page of the app: no box at all, then another conversation's box.
  act(() => root.render(<p>For you</p>))
  expect(Recorder.last.state).toBe('recording')
  expect(stopTrack).not.toHaveBeenCalled()
  expect(updateIsBusy()).toBe(true) // the app never reloads onto a new build meanwhile
  Recorder.last.slice()
  act(() => root.render(box('session:abc')))
  expect(edit()).toBeTruthy() // the mic there shows it still records
  await act(async () => edit().click())
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  expect(api.transcribe).toHaveBeenCalledOnce()
  expect(stopTrack).toHaveBeenCalled()
  expect(document.documentElement.dataset.dictation).toBeUndefined()
  // Every slice was kept in the browser as it came.
  expect(journal.saveVoiceChunk).toHaveBeenCalledTimes(3)
})

it('puts the words in the kept draft when the box that stopped it is gone before they come back', async () => {
  act(() => root.render(box('session:__main')))
  await act(async () => mic().click())
  let release!: (v: { text: string }) => void
  api.transcribe.mockImplementationOnce(() => new Promise((r) => { release = r }))
  Recorder.last.slice()
  await act(async () => edit().click())
  act(() => root.render(<p>elsewhere</p>))
  await settle(() => expect(release).toBeTypeOf('function'))
  await act(async () => release({ text: 'said while away' }))
  await settle(() => expect(sessionStorage.getItem('weevils-draft:session:__main')).toBe('said while away'))
})

it('transcribes what a page that died mid-recording left behind, into the draft it belongs to, once', async () => {
  const old = Date.now() - 60_000
  journal.rows.set('dead', { id: 'dead', scope: 'dictation:weevils-draft:session:__main', type: 'audio/webm', lang: 'fr', startedAt: old, heardAt: old, count: 2 })
  journal.chunks.set('dead:0', new Blob([new Uint8Array(600)])); journal.chunks.set('dead:1', new Blob([new Uint8Array(600)]))
  // Another tab still recording: written a second ago, never touched.
  journal.rows.set('live', { id: 'live', scope: 'dictation:weevils-draft:session:__main', type: 'audio/webm', lang: 'fr', startedAt: old, heardAt: Date.now(), count: 1 })
  act(() => root.render(box('session:__main')))
  await settle(() => expect(journal.rows.get('dead')!.insertedAt).toBeTruthy())
  expect(api.transcribe).toHaveBeenCalledOnce()
  expect(host.querySelector('textarea')!.value).toBe('the whole long message')
  expect(journal.rows.get('dead')!.insertedAt).toBeTruthy()
  expect(journal.rows.get('live')!.insertedAt).toBeUndefined()
})

it('takes back at once what this very tab was recording when it reloaded', async () => {
  const now = Date.now()
  journal.rows.set('mine', { id: 'mine', scope: 'dictation:weevils-draft:session:__main', type: 'audio/webm', lang: 'fr', startedAt: now - 5000, heardAt: now, count: 1 })
  journal.chunks.set('mine:0', new Blob([new Uint8Array(900)]))
  sessionStorage.setItem('weevils-dictating', 'mine')
  act(() => root.render(box('session:__main')))
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  expect(sessionStorage.getItem('weevils-dictating')).toBeNull()
})

const sent = vi.fn()
const bossBox = () => <Composer label="message" placeholder="message" multiline draftKey="session:__main" onSend={sent} />
const cancel = () => host.querySelector<HTMLButtonElement>('button.voice-cancel')
beforeEach(() => sent.mockReset())

it('weevboss’s box sends the dictation once written: two taps, no third', async () => {
  act(() => root.render(bossBox()))
  expect(cancel()).toBeNull()
  await act(async () => mic().click())
  expect(send().getAttribute('aria-label')).toBe('stop and send')
  expect(cancel()!.getAttribute('aria-label')).toBe('cancel: nothing is sent')
  Recorder.last.slice()
  await act(async () => send().click())
  await settle(() => expect(sent).toHaveBeenCalledWith('the whole long message'))
  expect(sent).toHaveBeenCalledOnce()
  expect(host.querySelector('textarea')!.value).toBe('')
  expect(cancel()).toBeNull()
  expect(document.documentElement.dataset.dictation).toBeUndefined()
})

it('its cancel while recording throws the recording away: nothing written, nothing sent, never taken back', async () => {
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  Recorder.last.slice()
  await act(async () => cancel()!.click())
  await settle(() => expect(document.documentElement.dataset.dictation).toBeUndefined())
  expect(stopTrack).toHaveBeenCalled()
  expect(api.transcribe).not.toHaveBeenCalled()
  expect(sent).not.toHaveBeenCalled()
  expect(host.querySelector('textarea')!.value).toBe('')
  // Closed in the journal: the next box with a mic does not transcribe it into a draft.
  expect(journal.rows.size).toBe(0)
  expect(journal.chunks.size).toBe(0)
  act(() => root.render(<p>elsewhere</p>))
  act(() => root.render(bossBox()))
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  expect(api.transcribe).not.toHaveBeenCalled()
})

it('its cancel while the words are written keeps them in the box, unsent', async () => {
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  let release!: (v: { text: string }) => void
  api.transcribe.mockImplementationOnce(() => new Promise((r) => { release = r }))
  Recorder.last.slice()
  await act(async () => send().click())
  await settle(() => expect(release).toBeTypeOf('function'))
  expect(host.querySelector('textarea')!.placeholder).toBe('transcribing, then sending…')
  expect(cancel()!.getAttribute('aria-label')).toBe('don’t send: keep it in the box')
  await act(async () => cancel()!.click())
  expect(cancel()).toBeNull()
  await act(async () => release({ text: 'let me check this first' }))
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('let me check this first'))
  expect(sent).not.toHaveBeenCalled()
})

it('an empty transcript sends nothing and says so quietly', async () => {
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  api.transcribe.mockResolvedValueOnce({ text: '  ' })
  Recorder.last.slice()
  await act(async () => send().click())
  await settle(() => expect(host.textContent).toContain('nothing heard: nothing was sent'))
  expect(sent).not.toHaveBeenCalled()
  expect(host.querySelector('textarea')!.value).toBe('')
})

it('a failed transcript sends nothing and says so', async () => {
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  api.transcribe.mockRejectedValueOnce(new Error('connection lost'))
  Recorder.last.slice()
  await act(async () => send().click())
  await settle(() => expect(host.textContent).toContain('not sent: connection lost'))
  expect(sent).not.toHaveBeenCalled()
})

it('the check leaves the transcript in the session draft', async () => {
  act(() => root.render(<Composer label="message" placeholder="message" multiline draftKey="session:abc" onSend={sent} />))
  await act(async () => mic().click())
  expect(cancel()).toBeTruthy()
  expect(edit().getAttribute('aria-label')).toBe('stop and edit')
  Recorder.last.slice()
  await act(async () => edit().click())
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  expect(sent).not.toHaveBeenCalled()
})

// The mic shows the real level of what the recording hears: read from the recording's own stream, never a second mic.
it('while recording, the mic shows four bars fed by the recording’s own stream, and lets the audio go at the stop', async () => {
  const sources: unknown[] = []
  const close = vi.fn(async () => {})
  class Ctx {
    state = 'running'
    sampleRate = 48000
    destination = {}
    resume = vi.fn(async () => {})
    close = close
    createAnalyser() {
      return { fftSize: 0, minDecibels: 0, maxDecibels: 0, smoothingTimeConstant: 0, frequencyBinCount: 256, connect() {}, getByteFrequencyData: (b: Uint8Array) => b.fill(200) }
    }
    createGain() { return { gain: { value: 1 }, connect() {} } }
    createMediaStreamSource(stream: unknown) { sources.push(stream); return { connect() {} } }
  }
  vi.stubGlobal('AudioContext', Ctx)
  const { readLevels } = await import('./dictation')
  act(() => root.render(box('session:abc')))
  expect(readLevels([0, 0, 0, 0])).toBe(false)
  await act(async () => mic().click())
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce()
  expect(sources).toEqual([Recorder.last.stream])
  await settle(() => expect(host.querySelectorAll('.mic-level > span')).toHaveLength(4))
  expect(host.querySelector('.mic-wave')).toBeTruthy()
  const levels = [0, 0, 0, 0]
  expect(readLevels(levels)).toBe(true)
  expect(levels.every((v) => v > 0.7 && v < 0.8)).toBe(true)
  Recorder.last.slice()
  await act(async () => edit().click())
  expect(close).toHaveBeenCalledOnce()
  expect(readLevels(levels)).toBe(false)
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  expect(host.querySelector('.mic-level')).toBeNull()
})

it.each(['edit', 'send', 'cancel'])('keeps the existing draft through %s and never submits it alone', async (action) => {
  sessionStorage.setItem('weevils-draft:session:abc', 'Already typed')
  act(() => root.render(<Composer label="message" placeholder="message" draftKey="session:abc" onSend={sent} onAttach={vi.fn()} onStop={vi.fn()} />))
  expect(host.querySelector('.voice-row')).toBeNull()
  await act(async () => mic().click())
  expect(host.querySelector('.stop-turn')).toBeNull()
  expect(host.querySelector('[role=timer]')!.textContent).toBe('0:00')
  expect(host.querySelectorAll('button')).toHaveLength(3)
  Recorder.last.slice()
  act(() => host.querySelector('form')!.requestSubmit())
  expect(sent).not.toHaveBeenCalled()
  const finish = action === 'send' ? send() : action === 'edit' ? edit() : cancel()!
  await act(async () => finish.click())
  await settle(() => expect(host.querySelector('.voice-row')).toBeNull())
  const combined = 'Already typed the whole long message'
  if (action === 'send') {
    expect(sent).toHaveBeenCalledExactlyOnceWith(combined)
  } else expect(sent).not.toHaveBeenCalled()
  expect(host.querySelector<HTMLInputElement>('input:not([type=file])')!.value).toBe(action === 'send' ? '' : action === 'edit' ? combined : 'Already typed')
  expect(api.transcribe).toHaveBeenCalledTimes(action === 'cancel' ? 0 : 1)
  expect(host.querySelector('.stop-turn')).toBeTruthy()
})

it('cancels a pending permission request and releases the late stream', async () => {
  let allow!: (stream: MediaStream) => void
  const stop = vi.fn()
  vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(new Promise(r => { allow = r }))
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  expect(edit()).toBeNull()
  await act(async () => cancel()!.click())
  await act(async () => allow({ getTracks: () => [{ stop }] } as unknown as MediaStream))
  expect(stop).toHaveBeenCalledOnce()
  expect(updateIsBusy()).toBe(false)
  expect(api.transcribe).not.toHaveBeenCalled()
})

it('handles shortcuts only inside the active composer and ignores input method composition', async () => {
  act(() => root.render(bossBox()))
  const key = async (key: string, opts: KeyboardEventInit = {}) => act(async () => {
    host.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...opts }))
  })
  await key('M', { ctrlKey: true, shiftKey: true })
  Recorder.last.slice()
  await key('Enter', { isComposing: true })
  expect(Recorder.last.state).toBe('recording')
  await key('Enter')
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  await act(async () => mic().click())
  await key('Escape')
  expect(sent).not.toHaveBeenCalled()
  await act(async () => mic().click())
  Recorder.last.slice()
  await key('Enter', { metaKey: true })
  await settle(() => expect(sent).toHaveBeenCalledExactlyOnceWith('the whole long message the whole long message'))
})

it('sends the existing attachment and keeps a line break before dictated text', async () => {
  const attach = vi.fn()
  act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={sent} onAttach={attach} draft={{ text: 'Notes\n', n: 1 }} />))
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files: [new File(['content'], 'notes.txt', { type: 'text/plain' })] } })
  await act(async () => { host.querySelector('textarea')!.dispatchEvent(event) })
  await settle(() => expect(host.querySelector('.attach-file')).toBeTruthy())
  await act(async () => mic().click())
  Recorder.last.slice()
  await act(async () => send().click())
  await settle(() => expect(attach).toHaveBeenCalledExactlyOnceWith('Notes\nthe whole long message', [expect.objectContaining({ name: 'notes.txt' })]))
  expect(sent).not.toHaveBeenCalled()
})

it('only the arrow sends, even if a recording ends unexpectedly', async () => {
  act(() => root.render(bossBox()))
  await act(async () => mic().click())
  Recorder.last.slice()
  await act(async () => Recorder.last.stop())
  await settle(() => expect(host.querySelector('textarea')!.value).toBe('the whole long message'))
  expect(sent).not.toHaveBeenCalled()
})
