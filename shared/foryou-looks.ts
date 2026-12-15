// What the person really looks at in For you (docs/foryou.md « 3.6 What the person looks at »): what the app sends
// (src/ui/foryou-looks.ts) and the server keeps on this machine only (server/foryou-looks.ts). Ids and kinds, never a
// post's words.

/** What was tapped on a card: its picture, its clip, a link, an action button, an option, the field (a talk's, or the
 *  box under a post opened), what opens the session or the thread, the mental-age dial, the post's own head. */
export const LOOK_TARGETS = ['picture', 'clip', 'link', 'action', 'option', 'field', 'open', 'dial', 'post'] as const
export type LookTarget = (typeof LOOK_TARGETS)[number]
export const isLookTarget = (s: unknown): s is LookTarget => typeof s === 'string' && (LOOK_TARGETS as readonly string[]).includes(s)

/** What kind of card it was, never what it said. kind: the item's (a talk's own kind after « talk- »). */
export interface LookMeta {
  kind: string
  tone: string
  /** How it is drawn (shared/foryou-format.ts). */
  format?: string
  /** It carries a picture or a clip. */
  pic?: boolean
}

/** A card of the sitting: first sent when it came on screen, then only the time added since the last batch. */
export interface LookCard extends LookMeta {
  id: string
  /** Its place in the list when it came on screen (0: the top). */
  rank: number
  /** Milliseconds at least half of it was in view (or it filled half the screen), the page visible and in front,
   *  someone there. */
  ms: number
}

export interface LookTap {
  id: string
  on: LookTarget
  at: number
}

/** One batch of a sitting (For you on screen), sent at most every 15 s and when it is left. */
export interface LookBatch {
  /** The sitting's id (random, this sitting only). */
  s: string
  /** When it opened. */
  at: number
  /** A rough device kind: a coarse pointer on a narrow screen is a phone. */
  dev: 'phone' | 'desk'
  /** Cards in the list. */
  n: number
  /** The last card of the list came on screen. */
  end?: boolean
  cards: LookCard[]
  taps: LookTap[]
}

/** POST /api/foryou/looks answers this; off: WEEVILS_LOOKS=0, the app stops sending. */
export interface LooksAnswer {
  ok: true
  off?: true
}
