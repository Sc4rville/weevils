// What a side talk is, apart from how it looks (side-talk.tsx draws it): weevboss again, beside its main thread
// (server/side-talks.ts). The talks and their turns come from the server, the same on every device, with the snapshot;
// which ones are open here is this device's own (a phone holds one, a computer a few). What you write shows at once and
// is sent; the answer comes back with the next snapshot. Closing a talk folds it back into the main thread (its summary,
// its decisions and requests go to weevboss's log and ledger), so nothing needs handing over.
// The same talks stand beside a session (server/session-talks.ts): a read-only fork of that session's agent answers,
// and closing one leaves a line in the session's thread. Which thread is in front (setTalkOwner: a session's id, or
// null for weevboss's) decides which talks the screen shows and where a new one belongs.
import { useContext, useMemo, useSyncExternalStore } from 'react'
import type { SideTalkView, Snapshot } from '../../shared/api.ts'
import { api, ApiError } from '../../src/api.ts'
import type { Attachment } from '../../src/ui/bits.tsx'
import { userCaption } from '../../src/ui/format.ts'
import { Ctx } from '../../src/ui/app-context.tsx'

export interface Turn { who: 'you' | 'boss'; text: string; at: number; kind?: 'failed' | 'stopped'; /** Yours: this device's id for it, sent along so a retry is kept once. */ key?: string; /** Sent to the devil model (« obliterated »), or its answer. */ devil?: true; /** Yours, on the server: it waits behind the answer under way (SideTalkView). */ waiting?: true }
/** A message of yours that is not in the talk yet: on its way from this device, or waiting on
 *  the server behind the answer under way. Drawn at the talk's end, after what is being written. */
export const aheadIn = (x: Turn): 'sending' | 'queued' | undefined => (x.who !== 'you' || x.kind ? undefined : x.waiting ? 'queued' : unsent.has(x) ? 'sending' : undefined)
/** This device's own turns the server has not shown back yet (mergeTalks). */
const unsent = new WeakSet<Turn>()
export interface Talk {
  id: string
  /** Beside this session; absent: beside weevboss's thread. */
  session?: string
  quote?: string
  where?: string
  turns: Turn[]
  at: number
  open: boolean
  /** Its weevboss is answering (or your message is on its way). */
  wait?: SideTalkView['wait']
  working?: boolean
  /** What it is doing right now, a few plain words. */
  doing?: string
  /** Its answer's words while they are being written. */
  draft?: string
  /** What it is about, a few words (server/side-talk-topic.ts): kept until the subject really changes. */
  topic?: string
  /** An answer came while it was shrunk, not yet read on this device. */
  news?: boolean
}

export const MAX_TALKS = 4
const KEY = 'weevils-side-open'
const SEEN = 'weevils-side-seen'
const DEVIL = 'weevils-side-devil'
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// ------------------------------------------------------------------ this device's part

interface Local {
  /** Open or shrunk here, and when it was last brought forward. */
  shown: Record<string, { open: boolean; at: number }>
  /** Started here and not yet known by the server: shown at once. */
  drafts: Talk[]
  /** What you wrote that the server has not shown back yet; a failed send stays as a failed turn. */
  pending: Record<string, Turn[]>
  /** Closed here: gone at once, whatever the next snapshot still says. */
  gone: string[]
  /** The thread in front: a session's id, or null for weevboss's. Its talks are the ones shown. */
  owner: string | null
  /** How many answers of each talk were on screen here: one more since, and its stroke breathes. */
  seen: Record<string, number>
  /** The talks whose box sends to the devil model (« obliterated », server/devil.ts), on this device. */
  devil?: Record<string, true>
}
let local: Local = (() => {
  let shown: Local['shown'] = {}
  let seen: Local['seen'] = {}
  let devil: Local['devil'] = {}
  try { devil = JSON.parse(localStorage.getItem(DEVIL) ?? '{}') as Local['devil'] } catch { /* no storage */ }
  try { shown = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Local['shown'] } catch { /* no storage */ }
  try { seen = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Local['seen'] } catch { /* no storage */ }
  return { shown: shown && typeof shown === 'object' ? shown : {}, drafts: [], pending: {}, gone: [], owner: null, seen: seen && typeof seen === 'object' ? seen : {}, devil: devil && typeof devil === 'object' ? devil : {} }
})()
const subs = new Set<() => void>()
function set(next: Partial<Local>) {
  local = { ...local, ...next }
  try { localStorage.setItem(KEY, JSON.stringify(local.shown)); if (next.seen) localStorage.setItem(SEEN, JSON.stringify(local.seen)); if (next.devil) localStorage.setItem(DEVIL, JSON.stringify(local.devil)) } catch { /* no storage */ }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))

/** This talk's box sends to the devil model (« obliterated »): its switch, remembered on this device. */
export function useTalkDevil(id: string): boolean {
  return !!useSyncExternalStore(subscribe, () => local).devil?.[id]
}
export function setTalkDevil(id: string, on: boolean) {
  const devil: Record<string, true> = { ...local.devil }
  if (on) devil[id] = true
  else delete devil[id]
  set({ devil })
}

/** Which thread is in front (main.tsx): its side talks are the ones shown, a new one is started beside it. */
export function setTalkOwner(owner: string | null) {
  if (local.owner !== owner) set({ owner })
}

/** Its answers so far (a failure counts: it is news too). */
const answers = (t: Pick<Talk, 'turns'>) => t.turns.filter((x) => x.who === 'boss').length

/** The talk is on screen with this many answers: read. */
export function markSeen(id: string, n: number) {
  if (local.seen[id] !== n) set({ seen: { ...local.seen, [id]: n } })
}

/** The thread in front: a session's id, or null for weevboss's. */
export function useTalkOwner(): string | null {
  return useSyncExternalStore(subscribe, () => local).owner
}

/** The side talks of the thread in front, newest last: the server's, this device's drafts, what you just wrote. */
export function mergeTalks(server: readonly SideTalkView[], l: Local = local): Talk[] {
  const gone = new Set(l.gone)
  // A proposal page's explanations live on that page (src/ui/proposal.tsx), never beside a thread.
  const mine = (x: { session?: string; page?: string }) => !x.page && (x.session ?? null) === (l.owner ?? null)
  const all = [...server.filter((x) => !x.inline && mine(x) && !gone.has(x.id)), ...l.drafts.filter((d) => mine(d) && !server.some((x) => x.id === d.id))]
  return all.map((x) => {
    // Yours, until the server shows it back (the same words, said at about the same time).
    const mine = (l.pending[x.id] ?? []).filter((p) => p.kind === 'failed' || !x.turns.some((s) => s.who === 'you' && (s.key && p.key ? s.key === p.key : userCaption(s.text) === userCaption(p.text) && s.at >= p.at - 60_000)))
    const shown = l.shown[x.id]
    const open = shown?.open ?? true
    // Never seen here (a talk from before, or from another device): nothing to call new.
    const news = !open && l.seen[x.id] !== undefined && answers(x) > l.seen[x.id]
    // The server's turns in the server's order (a message that waited takes its place after the answer before it,
    // whatever its time); this device's own, each before the first turn that came after it.
    const turns: Turn[] = [...x.turns]
    for (const p of [...mine].sort((a, b) => a.at - b.at)) {
      if (p.who === 'you' && !p.kind) unsent.add(p)
      const at = turns.findIndex((s) => s.at > p.at)
      if (at < 0) turns.push(p)
      else turns.splice(at, 0, p)
    }
    // Waiting on this device: only while what you wrote is the last word, not yet back from the server. A failure or a
    // stop after it ends the wait (it once stayed « working » for good, and the stop sign could not clear it).
    const last = turns.at(-1)
    const sent = !!last && last.who === 'you' && !last.kind && mine.includes(last)
    return {
      id: x.id, ...(x.session ? { session: x.session } : {}), ...(x.quote ? { quote: x.quote } : {}), ...(x.where ? { where: x.where } : {}),
      turns,
      ...(x.wait ? { wait: x.wait } : {}),
      at: shown?.at ?? x.at, open, ...(news ? { news: true } : {}),
      ...((x as Talk).working || sent ? { working: true } : {}),
      ...((x as Talk).doing ? { doing: (x as Talk).doing } : {}),
      ...((x as Talk).draft ? { draft: (x as Talk).draft } : {}),
      ...(x.topic ? { topic: x.topic } : {}),
    }
  }).sort((a, b) => a.at - b.at)
}

/** The server's talks beside that thread: weevboss's, or the sessions'. */
const listFor = (snap: Pick<Snapshot, 'sideTalks' | 'sessionTalks'> | null | undefined, owner: string | null) => (owner ? snap?.sessionTalks : snap?.sideTalks)

/** This weevils runs side talks beside the thread in front (an older server sends none: the app then offers none,
 *  rather than one that fails); a session's also needs its machine to answer and its agent to be reachable. */
export function useSideTalksHere(): boolean {
  const snap = useContext(Ctx)?.snap
  const { owner } = useSyncExternalStore(subscribe, () => local)
  if (listFor(snap, owner) === undefined) return false
  if (!owner) return true
  const s = snap?.sessions.find((x) => x.id === owner)
  return !!s && !s.offline && (s.tool === 'claude' || s.tool === 'codex') && !!snap?.machines.find((m) => m.id === s.machineId)?.talks
}

/** The talks as last drawn: what showTalk weighs when the screen is full. */
let latest: Talk[] = []
/** `snap`: the snapshot, for a caller above the app's context (main.tsx's stage width); else read from it. */
export function useTalks(snap?: Pick<Snapshot, 'sideTalks' | 'sessionTalks'> | null): Talk[] {
  const l = useSyncExternalStore(subscribe, () => local)
  const ctx = useContext(Ctx)
  const list = listFor(snap === undefined ? ctx?.snap : snap, l.owner)
  return useMemo(() => (latest = mergeTalks(list ?? [], l)), [list, l])
}

/** How many talks the screen holds open at once; set by the container (tiles.ts). */
let room = () => 1
export function setRoom(f: () => number) { room = f }

/** Open it here, shrinking the oldest open ones beyond what the screen holds. */
export function showTalk(id: string, open = true) {
  const all = latest
  const shown = { ...local.shown, [id]: { open, at: open ? Date.now() : local.shown[id]?.at ?? Date.now() } }
  if (open) {
    const others = all.filter((x) => x.id !== id && (shown[x.id]?.open ?? x.open)).sort((a, b) => (shown[b.id]?.at ?? b.at) - (shown[a.id]?.at ?? a.at))
    for (const x of others.slice(room() - 1)) shown[x.id] = { open: false, at: shown[x.id]?.at ?? x.at }
  }
  set({ shown })
}

/** How long a send keeps trying while the server cannot be reached (a restart, a network blip), between tries: about
 *  three minutes in all. The message is never lost on the way: the server keeps it once (its key), however many tries. */
const RETRY_MS = [1000, 2000, 4000, 8000, 15_000, 30_000, 30_000, 30_000, 30_000, 30_000]
/** A refusal no try changes (not signed in, too big, a bad request): it fails at once. Anything else is tried again. */
const final = (e: unknown) => e instanceof ApiError && [400, 401, 403, 413].includes(e.status)
let sending = 0
/** A send under way: the page never reloads itself for a new build meanwhile (src/update-guard.ts). */
function busy(n: number) {
  sending = Math.max(0, sending + n)
  try { if (sending) document.documentElement.dataset.sideSending = '1'; else delete document.documentElement.dataset.sideSending } catch { /* no document */ }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Tries until the server has it, on the back-off above; throws only once it gave up. */
export async function persist<T>(f: () => Promise<T>, delays: readonly number[] = RETRY_MS, dropped = () => false): Promise<T> {
  busy(1)
  try {
    for (let i = 0; ; i++) {
      try { return await f() } catch (e) {
        if (final(e) || i >= delays.length) throw e
        await wait(delays[i])
        if (dropped()) throw e
      }
    }
  } finally { busy(-1) }
}

/** A new talk, open at once here; the server gives it its id a moment later. `explain`: opened by « explain » on the
 *  quote (select.tsx), these words are its first message, sent at once, and its answers teach that passage, short
 *  (server/side-talks.ts quoteLine); the box then waits closed, you came to read. */
export function startTalk(o: { quote?: string; where?: string; explain?: string } = {}): string {
  const temp = `draft-${crypto.randomUUID()}`
  const session = local.owner ?? undefined
  const draft: Talk = { id: temp, ...(session ? { session } : {}), turns: [], at: Date.now(), open: true, ...(o.quote?.trim() ? { quote: flat(o.quote).slice(0, 1200) } : {}), ...(o.where ? { where: o.where } : {}) }
  const explain = !!draft.quote && !!o.explain?.trim()
  set({ drafts: [...local.drafts, draft] })
  showTalk(temp, true)
  if (explain) say(temp, o.explain!)
  void persist(() => api.sideTalkNew({ ...(session ? { session } : {}), ...(draft.quote ? { quote: draft.quote } : {}), ...(o.where ? { where: o.where } : {}), ...(explain ? { explain: true } : {}) })).then(({ id }) => {
    // The draft becomes the server's talk: same place, same state, and what you wrote meanwhile goes with it, still
    // shown as yours until the server shows it back (never a blink where the talk is empty again).
    const shown = { ...local.shown, [id]: local.shown[temp] ?? { open: true, at: draft.at } }
    delete shown[temp]
    const early = local.pending[temp] ?? []
    const pending: Local['pending'] = { ...local.pending, ...(early.length ? { [id]: [...(local.pending[id] ?? []), ...early] } : {}) }
    delete pending[temp]
    const devil: Record<string, true> = { ...local.devil }
    if (devil[temp]) { devil[id] = true; delete devil[temp] }
    set({ shown, pending, devil, drafts: local.drafts.map((d) => (d.id === temp ? { ...d, id } : d)) })
    for (const p of early) if (p.who === 'you' && !p.kind) void send(id, p)
  }).catch(() => set({ pending: { ...local.pending, [temp]: [...(local.pending[temp] ?? []), { who: 'boss', text: '', at: Date.now(), kind: 'failed' }] } }))
  return temp
}

/** Files waiting for their talk's id (a draft's first message). */
const early = new Map<Turn, Attachment[]>()
/** Messages still on their way when the stop sign was tapped: no more tries. */
const dropped = new Set<Turn>()

function send(id: string, turn: Turn, files = early.get(turn)) {
  early.delete(turn)
  const sent = files?.map((f) => ({ name: f.name, type: f.type, data: f.data }))
  return persist(() => api.sideTalkSay(id, turn.text, sent, turn.key, turn.devil), RETRY_MS, () => dropped.has(turn)).catch(() => {
    // Stopped while on its way: one « stopped » mark (unless the stop already left it), else « no answer ».
    const own = local.pending[id] ?? []
    if (dropped.has(turn) && own.at(-1)?.kind === 'stopped') return
    set({ pending: { ...local.pending, [id]: [...own, { who: 'boss', text: '', at: Date.now(), kind: dropped.has(turn) ? 'stopped' : 'failed' }] } })
  })
}

/** What you write (and the photos or files with it): shown at once, then answered by that talk's weevboss. */
export function say(id: string, text: string, files?: Attachment[], devil = false) {
  const q = text
  if (!q.trim() && !files?.length) return
  const turn: Turn = { who: 'you', text: q, at: Date.now(), key: crypto.randomUUID(), ...(devil ? { devil: true as const } : {}) }
  if (files?.length) early.set(turn, files)
  set({ pending: { ...local.pending, [id]: [...(local.pending[id] ?? []), turn] } })
  if (!id.startsWith('draft-')) void send(id, turn)
}

/** The answer under way stops (its process ends on the server; its words so far stay, marked stopped). */
export function stopTalk(id: string) {
  // A message of yours still being tried (the server unreachable) is tried no more.
  for (const p of local.pending[id] ?? []) if (p.who === 'you') dropped.add(p)
  return api.sideTalkStop(id).then(() => {
    // Nothing ran on the server (your message never reached it): this device stops waiting too.
    const own = local.pending[id] ?? []
    const mine = own.at(-1)
    if (mine?.who === 'you' && !mine.kind && latest.find((t) => t.id === id)?.turns.at(-1) === mine) set({ pending: { ...local.pending, [id]: [...own, { who: 'boss', text: '', at: Date.now(), kind: 'stopped' }] } })
  })
}

/** Closed: it leaves at once here, and folds back into weevboss's main thread on the server. */
export function closeTalk(id: string) {
  set({ gone: [...local.gone, id], drafts: local.drafts.filter((d) => d.id !== id) })
  if (!id.startsWith('draft-')) void api.sideTalkClose(id).catch(() => undefined)
}

/** Its name: the quoted words, else its first message, a few words. */
export function talkTitle(t: Pick<Talk, 'quote' | 'turns'>, fallback: string): string {
  const words = flat(t.quote ?? t.turns.find((x) => x.who === 'you')?.text ?? '').split(' ').filter(Boolean)
  return words.length ? `${words.slice(0, 5).join(' ')}${words.length > 5 ? '…' : ''}` : fallback
}
