// Dictation in a box to write in (src/ui/bits.tsx's Composer), one per page, owned by the page and not by the box: a
// tap on the mic starts it, and it keeps recording while the person goes to another page of the app (the box it
// started in unmounts, or shows another conversation) or to another window, until stopped in any box.
// The text lands in the box that stopped it (the one in front of the person), or in that box's kept draft when it is
// gone by the time the words come back. Each second of audio is kept in the browser (src/voice-recordings.ts) as it is
// recorded: a page that dies mid-recording (closed, crashed) leaves its audio there, and the next box with a mic that
// shows transcribes it into the draft it belongs to. Only an explicit send includes the transcript and draft.
// Cancel discards the recording, or cancels pending delivery while the words are being written.
// A recovered recording is never sent. While it records or transcribes,
// the app never reloads itself onto a new build (src/update-guard.ts reads `data-dictation` on the page). Before
// 2026-11-27 the recorder lived in the box: a new build landed while someone dictated from another window, the page
// reloaded when they came back, and the whole message was gone; a tap to another page lost it too.
import { useSyncExternalStore } from 'react'
import { api } from '../api'
import { getLang, tr } from '../i18n'
import M from '../i18n/bits'
import { allVoiceRecordings, discardRecording, recordedChunks, saveRecording, saveVoiceChunk, type VoiceRecording } from '../voice-recordings'

export type DictationState = 'off' | 'starting' | 'on' | 'wait'

const MIME = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
/** A recording in this journal belongs to a box's draft (`dictation:weevils-draft:…`): the classic logo keeps its own scopes. */
const SCOPE = 'dictation:'
/** Too short or empty: not a failure, nothing is said. */
const MIN_BYTES = 800

let state: DictationState = 'off'
const listeners = new Set<() => void>()
function set(next: DictationState) {
  state = next
  if (typeof document !== 'undefined') {
    if (next === 'off') delete document.documentElement.dataset.dictation
    else document.documentElement.dataset.dictation = next
  }
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const dictationState = () => state
export const useDictation = () => useSyncExternalStore(subscribe, dictationState, dictationState)

/** The boxes on screen, by the key their draft is kept under (`weevils-draft:…`): where the words go back. */
type Box = { put: (text: string, send: boolean) => void }
const boxes = new Map<string, Box[]>()
export function mountBox(key: string, box: Box): () => void {
  boxes.set(key, [...(boxes.get(key) ?? []), box])
  void recoverOnce()
  return () => {
    const left = (boxes.get(key) ?? []).filter((b) => b !== box)
    if (left.length) boxes.set(key, left)
    else boxes.delete(key)
  }
}
// Keep a deliberate line break or space at the end of the draft, adding a space only between words.
export const appendTranscript = (draft: string, heard: string) => draft + (/\S$/.test(draft) ? ' ' : '') + heard
/** A box showing this draft takes the words; none: they join the kept draft, read when the box shows again. */
function deliver(key: string, heard: string, send = false) {
  const box = boxes.get(key)?.at(-1)
  if (box) return box.put(heard, send)
  try { sessionStorage.setItem(key, appendTranscript(sessionStorage.getItem(key) ?? '', heard)) } catch { /* no storage: lost to the draft, kept in the journal */ }
}

const blobToB64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(new Error(tr(M).audioRead))
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.readAsDataURL(b)
  })

async function transcribe(item: VoiceRecording, parts: Blob[]): Promise<string> {
  const blob = new Blob(parts, { type: item.type })
  if (blob.size < MIN_BYTES) return ''
  return (await api.transcribe(blob.type, await blobToB64(blob), item.lang)).text.trim()
}

type Stop = { key: string; fail: (m: string) => void; send: boolean }
type Run = { r: MediaRecorder; startedAt: number; stop?: Stop; discard?: boolean }
let opening: { ctx?: AudioContext } | null = null
let current: Run | null = null
export const elapsedSeconds = () => current ? Math.max(0, Math.floor((Date.now() - current.startedAt) / 1000)) : 0
/** The recording whose words are being written, stopped from a box that sends them (its cancel keeps them unsent). */
let finishing: Run | null = null
const notify = () => { for (const l of listeners) l() }
const sends = () => !!finishing?.stop?.send
/** True while the words being written will be sent by themselves: the box offers to keep them unsent. */
export const useDictationSends = () => useSyncExternalStore(subscribe, sends, sends)

// ---- The recording's level, for the mic's bars (src/ui/bits.tsx's MicLevel): read from the recording's own stream
// through an analyser, never from a second microphone. Where the browser has no Web Audio, or it fails, there is no
// level and the mic keeps its slow pulse.
type Meter = { ctx: AudioContext; an: AnalyserNode; bins: Uint8Array<ArrayBuffer> }
let meter: Meter | null = null
const metered = () => !!meter
/** True while the recording's level can be read (readLevels). */
export const useDictationLevel = () => useSyncExternalStore(subscribe, metered, metered)
/** The voice's bands the bars stand for, in Hz: its low tone, the vowels, their bright part, the consonants. */
const BANDS = [[80, 300], [300, 900], [900, 2200], [2200, 5000]] as const
/** Writes each band's level now (0 silence, 1 loud) into `out`; false when there is no level to read. */
export function readLevels(out: number[]): boolean {
  if (!meter) return false
  const { ctx, an, bins } = meter
  an.getByteFrequencyData(bins)
  const hz = ctx.sampleRate / an.fftSize
  BANDS.forEach(([lo, hi], i) => {
    const from = Math.max(1, Math.floor(lo / hz)), to = Math.min(bins.length - 1, Math.ceil(hi / hz))
    let sum = 0
    for (let k = from; k <= to; k++) sum += bins[k]
    out[i] = to >= from ? Math.min(1, sum / ((to - from + 1) * 255)) : 0
  })
  return true
}
/** Made inside the tap that starts the recording: a phone lets sound run only from a gesture. */
function audioContext(): AudioContext | undefined {
  const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  try { return AC ? new AC() : undefined } catch { return undefined }
}
function openMeter(ctx: AudioContext | undefined, stream: MediaStream) {
  if (!ctx) return
  try {
    const an = ctx.createAnalyser()
    // The level of speech: from a quiet room (-85 dB) to a voice close to the phone (-25 dB), a little smoothed.
    an.fftSize = 512
    an.minDecibels = -85
    an.maxDecibels = -25
    an.smoothingTimeConstant = 0.55
    ctx.createMediaStreamSource(stream).connect(an)
    // Led to the speakers through a silent gain: some browsers never run an analyser that leads nowhere.
    const mute = ctx.createGain()
    mute.gain.value = 0
    an.connect(mute)
    mute.connect(ctx.destination)
    void ctx.resume?.().catch(() => undefined)
    meter = { ctx, an, bins: new Uint8Array(an.frequencyBinCount) }
    notify()
  } catch {
    void ctx.close?.().catch(() => undefined)
  }
}
function closeMeter(ctx: AudioContext | undefined) {
  const open = meter?.ctx ?? ctx
  const had = !!meter
  meter = null
  if (open && open.state !== 'closed') void open.close?.().catch(() => undefined)
  if (had) notify()
}

/** Starts recording. Throws when the mic is refused or missing (the box says it). */
export async function startDictation(key: string): Promise<void> {
  if (state !== 'off') return
  const ctx = audioContext()
  const request = { ctx }
  opening = request
  set('starting')
  let stream: MediaStream | undefined
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (opening !== request) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    openMeter(ctx, stream)
    const type = MIME.find((t) => MediaRecorder.isTypeSupported(t))
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const tracks = stream
    let item: VoiceRecording = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, scope: SCOPE + key, type: r.mimeType || type || 'audio/mp4', lang: getLang(), startedAt: Date.now(), count: 0 }
    const parts: Blob[] = []
    try { sessionStorage.setItem(MINE, item.id) } catch { /* no storage: another page finds it once it has been quiet a while */ }
    // Kept in order, each in its own write; a browser that cannot keep it still records (RAM), as before.
    let kept: Promise<unknown> = saveRecording(item).catch(() => undefined)
    r.ondataavailable = (ev) => {
      if (!ev.data.size) return
      const n = parts.length
      parts.push(ev.data)
      item = { ...item, count: parts.length, heardAt: Date.now() }
      const snapshot = item
      kept = kept.then(() => saveVoiceChunk(snapshot, n, ev.data)).catch(() => undefined)
    }
    const me: NonNullable<typeof current> = { r, startedAt: item.startedAt }
    current = me
    // Stopped by a tap, or on its own (the mic unplugged, the phone took it back): what was heard goes back all the same.
    r.onstop = async () => {
      closeMeter(ctx)
      tracks.getTracks().forEach((t) => t.stop())
      if (current === me) current = null
      try { if (sessionStorage.getItem(MINE) === item.id) sessionStorage.removeItem(MINE) } catch { /* no storage */ }
      const to = me.stop?.key ?? key
      item = { ...item, scope: SCOPE + to, stoppedAt: Date.now() }
      if (me.discard) {
        // Delete the saved slices as well. If deletion fails, still mark the entry closed for recovery.
        await kept
        await discardRecording(item.id).catch(() =>
          saveRecording({ ...item, text: '', insertedAt: Date.now() }).catch(() => undefined))
        return set('off')
      }
      finishing = me
      set('wait')
      try {
        await kept
        await saveRecording(item).catch(() => undefined)
        const heard = await transcribe(item, parts)
        item = { ...item, text: heard }
        // Read at the last moment: a cancel while the words were written keeps them in the box.
        const send = !!me.stop?.send
        if (heard) deliver(to, heard, send)
        else if (send) me.stop?.fail(tr(M).nothingHeardSent)
        await saveRecording({ ...item, insertedAt: Date.now() }).catch(() => undefined)
      } catch (e) {
        // The audio stays in the journal: the next page's first box tries again.
        me.stop?.fail(me.stop.send ? tr(M).notSent((e as Error).message) : (e as Error).message)
      } finally {
        finishing = null
        set('off')
      }
    }
    // A slice every second: what was said is in the browser's storage within a second, whatever happens to the page.
    r.start(1000)
  } catch (e) {
    if (opening !== request) return
    opening = null
    closeMeter(ctx)
    stream?.getTracks().forEach((t) => t.stop())
    current = null
    set('off')
    throw e
  }
  opening = null
  set('on')
  navigator.vibrate?.(8)
}

/** Stops it from the box with this draft key: the words go there, and are sent once written only on explicit send.
 *  `fail` says a failed transcription, or with `send` an empty one, in that box. */
export function stopDictation(key: string, fail: (m: string) => void, send = false) {
  if (!current || current.r.state === 'inactive') return
  current.stop = { key, fail, send }
  current.r.stop()
  navigator.vibrate?.(8)
}

/** The cancel by a box that sends its dictation: while recording, the recording is thrown away (nothing written,
 *  nothing sent); while its words are written, they land in the box unsent. */
export function cancelDictation() {
  if (opening) {
    closeMeter(opening.ctx)
    opening = null
    set('off')
    return
  }
  if (current && current.r.state !== 'inactive') {
    current.discard = true
    current.r.stop()
    navigator.vibrate?.(8)
    return
  }
  if (finishing?.stop?.send) {
    finishing.stop.send = false
    notify()
  }
}

// ---- What a page that died mid-recording left behind, into the draft it belongs to.
/** The recording this tab is making: found at load, this very tab died making it (reloaded, crashed). */
const MINE = 'weevils-dictating'
/** One made in another tab writes a slice every second: one quiet this long was left behind. */
const LEFT_MS = 15_000
const recovered = new Set<string>()
let recovering = false
async function recoverOnce() {
  if (recovering) return
  recovering = true
  let mine: string | null = null
  try { mine = sessionStorage.getItem(MINE) } catch { /* no storage */ }
  try {
    const now = Date.now()
    const open = (await allVoiceRecordings()).filter((r) => r.scope.startsWith(SCOPE) && !r.insertedAt && r.count > 0 && !recovered.has(r.id))
    const left = (r: VoiceRecording) => r.id === mine || (now - (r.heardAt ?? r.startedAt) > LEFT_MS && (!r.stoppedAt || now - r.stoppedAt > 5 * 60_000))
    for (const item of open.filter(left)) {
      recovered.add(item.id)
      try {
        const heard = await transcribe(item, await recordedChunks(item))
        if (heard) deliver(item.scope.slice(SCOPE.length), heard)
        await saveRecording({ ...item, stoppedAt: item.stoppedAt ?? Date.now(), text: heard, insertedAt: Date.now() })
        if (item.id === mine) sessionStorage.removeItem(MINE)
      } catch { /* kept: another page tries again */ }
    }
    // Still being written a moment ago (another tab, or one that just died): looked at again once it has been quiet.
    if (open.some((r) => !left(r) && !r.stoppedAt)) setTimeout(() => { recovering = false; void recoverOnce() }, LEFT_MS + 1000)
  } catch { /* no storage */ }
}
/** Tests only. */
export function resetDictation() {
  closeMeter(undefined)
  opening = null
  current = null
  finishing = null
  recovered.clear()
  recovering = false
  boxes.clear()
  set('off')
}
