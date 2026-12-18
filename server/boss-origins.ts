// Where each message the user sends to weevboss came from: 'device' (typed or dictated in the app, a signed-in browser),
// 'live' (live voice) or 'server' (weevilsd on his behalf: a For you tap, Siri, setup, a signed agent post). One line
// per message in boss/origins.jsonl, read back by the journal
// (server/boss-view.ts) so each user entry says who sent it. An audit trail only: never shown in the app.
// Why: on 2026-11-14 scripted questions reached weevboss as the user's, and nothing said where they came from.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CONTEXT_BLOCK } from '../shared/setup.ts'

export type BossOrigin = 'device' | 'live' | 'server'
export interface OriginRecord { at: number; origin: BossOrigin; key: string; input?: InputProof }

export interface InputAuthor { role: 'user' | 'agent' | 'automation' | 'server'; id: string; sourceThreadId?: string }
interface InputProof {
  author: InputAuthor
  thread?: string
  delivery?: string
  turn?: string
  projectionOnly?: boolean
  digest: string
  screen: string
}
const visible = (text: string) => text.replace(CONTEXT_BLOCK, '').trim()
const digest = (text: string) => crypto.createHash('sha256').update(text).digest('hex')
const screen = (text: string) => text.replace(/\s+/g, ' ')
export const personalInput: InputAuthor = { role: 'user', id: 'user' }
export const internalAuthor = (author?: string, source?: string) =>
  !!source || !!author && ['weevboss', 'claude', 'codex', 'agent'].includes(author)

/** Project trusted ingress facts onto provider echoes. No dispatch, delivery or replay authority.
 * Bind by exact delivery first. Screens and some transcript formats lose IDs, so require a
 * unique attribution for the entire visible input. Never infer an author from an envelope. */
export class InputOrigins {
  private stamp = ''
  private byDelivery = new Map<string, OriginRecord[]>()
  private byTurn = new Map<string, OriginRecord[]>()
  private byText = new Map<string, OriginRecord[]>()
  private readonly dir: string
  constructor(dir: string) { this.dir = dir }

  private refresh() {
    let stamp = ''
    try { const s = fs.statSync(path.join(this.dir, ORIGINS_FILE)); stamp = `${s.ino}:${s.size}:${s.mtimeMs}` } catch { /* no records */ }
    if (this.stamp === stamp) return
    this.stamp = stamp
    this.byDelivery.clear()
    this.byTurn.clear()
    this.byText.clear()
    const add = (index: Map<string, OriginRecord[]>, key: string, r: OriginRecord) => {
      const list = index.get(key)
      if (list) list.push(r)
      else index.set(key, [r])
    }
    for (const r of readOrigins(this.dir, true)) {
      if (r.input?.thread && r.input.turn) {
        add(this.byTurn, JSON.stringify([r.input.thread, r.input.turn]), r)
        continue
      }
      if (r.input?.delivery) add(this.byDelivery, r.input.delivery, r)
      add(this.byText, r.key, r)
    }
  }

  snapshot() {
    this.refresh()
    return this.lookup.bind(this)
  }

  /** Private session display evidence. This does not grant any authority to dispatch. */
  remember(thread: string, text: string, author: InputAuthor, delivery?: string, turn?: string) {
    recordOrigin(this.dir, text, author.role === 'user' ? 'device' : 'server', Date.now(),
      { author, thread, delivery, turn, projectionOnly: true })
  }

  /** A queue receipt alone is not proof of a native turn. Only bind the exact
   * client input after the provider confirms which turn actually started. */
  started(thread: string, text: string, delivery: string, turn: string) {
    const author = this.snapshot()(text, Date.now(), thread, delivery)
    if (author && delivery && turn) this.remember(thread, text, author, delivery, turn)
  }

  /** Use after snapshot(). A native turn may contain several input items. */
  received(thread: string, turn: string, text: string) {
    const records = this.byTurn.get(JSON.stringify([thread, turn]))
    if (!records?.length) return
    const hash = digest(visible(text))
    const matches = records.filter(r => r.input?.digest === hash)
    const proof = matches[0]?.input
    if (!proof?.delivery || matches.some(r => r.input?.delivery !== proof.delivery)) return
    const author = this.lookup(text, matches[0].at, thread, proof.delivery)
    if (author) return { author, deliveryId: proof.delivery }
  }

  private lookup(text: string, at: number, thread?: string, delivery?: string, mode: 'echo' | 'screen' | 'stateless' = 'echo'): InputAuthor | undefined {
    const raw = visible(text)
    const onScreen = mode === 'screen'
    const bound = delivery ? this.byDelivery.get(delivery) : undefined
    // A native client id is a hard boundary. Never borrow another delivery's
    // evidence just because the words match. Older stateless turns made
    // their own local ids, so they can also use an unbound origin.
    const candidates = delivery && mode !== 'stateless' ? bound : bound ?? this.byText.get(originKey(raw))
    if (!candidates?.length) return
    const hash = digest(onScreen ? screen(raw) : raw)
    let found: InputAuthor | undefined
    for (const r of candidates) {
      const proof = r.input
      if (proof?.thread && proof.thread !== thread) continue
      if (delivery && proof?.delivery && delivery !== proof.delivery) continue
      if (!bound && (!Number.isFinite(at) || r.at > at + SKEW_MS || r.at < at - WINDOW_MS)) continue
      if (proof && (onScreen ? proof.screen : proof.digest) !== hash) continue
      // Old audit lines identify a person's device or voice. A server-origin
      // line alone proves neither a personal message nor a specific agent.
      // The old key only covers the first 400 characters.
      if (!proof && screen(raw).length >= 400) return
      const author = proof?.author ?? (r.origin === 'device' || r.origin === 'live' ? personalInput : undefined)
      if (!author) return
      if (found && (found.id !== author.id || found.role !== author.role || found.sourceThreadId !== author.sourceThreadId)) return
      found = author
    }
    return found
  }
}

export const ORIGINS_FILE = 'origins.jsonl'
/** A message reaches the transcript after it was sent: a turn may wait for the one before it. */
const WINDOW_MS = 30 * 60_000
/** The transcript's timestamp can be a little earlier than ours (two clocks, two writers). */
const SKEW_MS = 60_000

/** The same message, as sent and as read back from the transcript: spaces collapsed, its start only. */
export const originKey = (text: string) => crypto.createHash('sha1').update(text.replace(/\s+/g, ' ').trim().slice(0, 400)).digest('hex').slice(0, 16)

export function recordOrigin(dir: string, text: string, origin: BossOrigin, at = Date.now(),
  binding?: { author: InputAuthor; thread?: string; delivery?: string; turn?: string; projectionOnly?: boolean }) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const raw = visible(text)
    const input = binding && { ...binding, digest: digest(raw), screen: digest(screen(raw)) }
    fs.appendFileSync(path.join(dir, ORIGINS_FILE), JSON.stringify({ at, origin, key: originKey(raw), input } satisfies OriginRecord) + '\n', { mode: 0o600 })
  } catch { /* an audit line never blocks a message */ }
}

export function readOrigins(dir: string, includeProjections = false): OriginRecord[] {
  let raw = ''
  try { raw = fs.readFileSync(path.join(dir, ORIGINS_FILE), 'utf8') } catch { return [] }
  const out: OriginRecord[] = []
  for (const line of raw.split('\n')) {
    if (!line) continue
    try {
      const r = JSON.parse(line)
      if (r?.input?.projectionOnly && !includeProjections) continue
      if (typeof r?.at === 'number' && typeof r.origin === 'string' && typeof r.key === 'string') out.push(r)
    } catch { /* a torn last line */ }
  }
  return out
}

/** The origin of a user entry read from the transcript: the closest record of the same text sent shortly before. Each
 * record is used once (`used`), so the same words sent twice get their own origins. */
export function originOf(records: OriginRecord[], text: string, at: number, used: Set<string>): BossOrigin | undefined {
  const key = originKey(text)
  let best: OriginRecord | undefined
  for (const r of records) {
    if (r.key !== key || used.has(`${r.at}:${r.key}`) || r.at > at + SKEW_MS || r.at < at - WINDOW_MS) continue
    if (!best || Math.abs(at - r.at) < Math.abs(at - best.at)) best = r
  }
  if (best) used.add(`${best.at}:${best.key}`)
  return best?.origin
}
