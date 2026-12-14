// The words being written reach the app as they come: weevboss's draft, a side talk's, the devil model's answer travel
// as small deltas on the open event stream (/api/events?d=1), instead of a whole snapshot fetched for each growth
// (about 270 KB rebuilt each time: two to four jumps of several words a second on a phone). The snapshot still carries
// every draft and stays the source of truth: a delta only spares the app the fetch between a draft's start and end.
//
// An `event: draft` carries { k, base, add }: k is "main", "side:<talk id>" or "devil:<message id>"; base is the length
// of the text the app must already hold (0: take add as the whole text, a start or a replacement); add is what
// follows. Each delta is cut from the whole draft masked (server/secret-redact.ts, the same masking as the snapshot),
// and only up to its last space while it is being written: a secret is a run without spaces, so half of one never
// leaves before it is whole enough to be recognised and masked; a secret given in quotes may hold spaces, so nothing
// leaves from its opening quote until the closing one is written. When masking changes text already sent, the whole
// masked text goes again with base 0.

import { withoutOpenSecret } from '../shared/secrets.ts'

/** One growth of a draft, as the event stream sends it. */
export type DraftDelta = { k: string; base: number; add: string }

/** What of a draft (already masked) may leave now: up to its last whitespace, the word being written held back. */
export function sendable(masked: string): string {
  return masked.slice(0, masked.search(/\S*$/))
}

/** The drafts as sent so far, one per key, the same for every stream: each delta is cut against it. */
export class DraftStream {
  private sent = new Map<string, string>()
  private mask: (text: string) => string
  constructor(mask: (text: string) => string = (t) => t) {
    this.mask = mask
  }

  /** A draft's whole text now (undefined: it ended); the delta that brings the streams to it, if any. */
  update(k: string, text: string | undefined): DraftDelta | null {
    if (text === undefined) {
      this.sent.delete(k)
      return null
    }
    // A secret's quoted value still open (« password: "correct horse »): nothing from its quote leaves until it closes
    // and the whole of it can be masked.
    const next = sendable(this.mask(withoutOpenSecret(text)))
    const prev = this.sent.get(k)
    if (prev === undefined && !next) return null
    if (next === prev) return null
    this.sent.set(k, next)
    if (prev && next.startsWith(prev)) return { k, base: prev.length, add: next.slice(prev.length) }
    return { k, base: 0, add: next }
  }

  /** Every draft as sent so far, each whole: what a stream that just opened starts from. */
  all(): DraftDelta[] {
    return [...this.sent].filter(([, t]) => t).map(([k, t]) => ({ k, base: 0, add: t }))
  }
}

/** Where an event is written (an http.ServerResponse). */
type Out = { write: (chunk: string) => unknown }

/**
 * The open event streams. Each hears « version » on every change and every 25 s; a stream opened with ?d=1 also hears
 * the drafts' deltas, and is not pinged for a change whose only cause is a draft's text growing (its start and its end
 * still ping everyone). A stream without ?d=1 (an older app, another machine following this one) hears what it always
 * heard.
 */
export class LiveEvents {
  private clients = new Map<Out, boolean>()
  readonly drafts: DraftStream
  private version: () => number
  constructor(version: () => number, mask?: (text: string) => string) {
    this.version = version
    this.drafts = new DraftStream(mask)
  }

  private ping() {
    return `event: version\ndata: ${this.version()}\n\n`
  }

  /** A stream opened: the version at once; with deltas, every draft being written as it stands. */
  open(out: Out, deltas: boolean) {
    out.write(this.ping())
    if (deltas) for (const d of this.drafts.all()) out.write(draftEvent(d))
    this.clients.set(out, deltas)
  }

  close(out: Out) {
    this.clients.delete(out)
  }

  /** The snapshot moved; draftOnly: only because a draft's text grew, which the streams with deltas already have. */
  changed(draftOnly = false) {
    const data = this.ping()
    for (const [out, deltas] of this.clients) if (!(draftOnly && deltas)) out.write(data)
  }

  /** The heartbeat: every stream, whatever it takes (a silent one is a link that holds it back, src/api.ts). */
  beat() {
    const data = this.ping()
    for (const out of this.clients.keys()) out.write(data)
  }

  /** A draft's whole text now (undefined: it ended): its delta to the streams that take them. */
  draft(k: string, text: string | undefined) {
    const d = this.drafts.update(k, text)
    if (!d) return
    const data = draftEvent(d)
    for (const [out, deltas] of this.clients) if (deltas) out.write(data)
  }
}

const draftEvent = (d: DraftDelta) => `event: draft\ndata: ${JSON.stringify(d)}\n\n`
