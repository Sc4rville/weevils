// "For you": the stream next to weevboss that tells, in bands, what the user's agents did, need and suggest.
// Contract between weevilsd (server/foryou.ts, main machine only) and the app (src/ui/foryou.tsx).
// Named "for you" everywhere in the code: "feed" already means the home list of project bands.

import type { PostLink } from './post-link.ts'
import type { Tool, Win, WorkstreamIdentity } from './api.ts'
import type { ForYouEvidence } from './evidence.ts'
import type { Mockup } from './mockup.ts'
import type { Talk } from './talks.ts'

/**
 * What an item is. The names are internal (never shown):
 * media: something to look at that an agent produced (render, screenshot, clip) · boss: a word from weevboss ·
 * mail: a message received from an outside actor (mail bridge author) · proposals: one or more suggested actions ·
 * session: what a session just did, asks, or why it stopped · improve: a way for weevils to work better for this user ·
 * alert: something that needs the user now · insight: something worth knowing about what the agents touch ·
 * milestone: a big number or a first time · stat: where things stand, as bars (a usage window, today's work per project…) ·
 * talk: a conversation the team brings the person (shared/talks.ts): one card, the whole conversation inside it.
 */
export type ForYouKind = 'media' | 'boss' | 'mail' | 'proposals' | 'session' | 'improve' | 'alert' | 'insight' | 'milestone' | 'stat' | 'talk'

/** Picks the colour family: result (green), question (amber), alert (the alert red), neutral (the speaker's own colour), magic (gradient). */
export type ForYouTone = 'result' | 'question' | 'alert' | 'neutral' | 'magic'

export interface ForYouMedia {
  /** Served by GET /api/foryou/media/<id> (auth, Range): only files the stream itself listed, never a free path. */
  id: string
  type: 'image' | 'video'
  url: string
  /** File name, for the accessible label. */
  name: string
  bytes: number
  /** Pixel size, when the file's header said it (otherwise the app reads it once the media loads). */
  w?: number
  h?: number
  /** A clip recorded smaller than its frame and padded in flat grey: the picture's part, from the top-left corner, in
   *  pixels (server/foryou-media.ts paddedArea). The app shows that part only, filling its mockup's screen. */
  area?: { w: number; h: number }
  /** The mockup asked for with `weevils show --mockup`; otherwise the app picks one (shared/mockup.ts pickMockup). */
  mockup?: Mockup
  /** A clip's first frame (GET /api/foryou/media/<id>/poster), when this machine can draw it: never a black box while
   *  the clip loads or when the phone does not play it by itself. */
  poster?: string
  /** What the picture shows, when someone reviewed it for this feed. */
  caption?: { title: string; description: string }
}

/** A bar of a « stat » item (or under any item): where something stands. value/max draw the bar; shown is the figure in words (« 71 % », « 12 sur 18 »). */
export interface ForYouGauge {
  label: string
  value: number
  max: number
  shown: string
  /** Colour of the bar when it speaks of a project. */
  projectId?: string
  /** The bar is close to a limit: drawn in the alert colour. */
  hot?: boolean
}

/** One suggested action inside a « proposals » item. */
export interface ForYouCard {
  id: string
  title: string
  why: string
  /** optimizer: a task for the auto band (snap.optimizers) ; tip: a personal tip with an action ; boss: suggested by weevboss. */
  source: 'optimizer' | 'tip' | 'boss'
  /** Optimizer kind (tests, watch…) or tip rule: picks the glyph. */
  kind: string
  /** Label of the accept button when it is not a plain ✓. */
  accept?: string
  /** An auto task that carries out what the user said themselves: shown as their idea, never as weevils'. */
  own?: boolean
  /** optimizer: the repo it works in (the app gives weevils' own the recursive signature). */
  repo?: string | null
}

/** A button under an item. The server knows what it does: POST /api/foryou/<item>/act { action }. */
export interface ForYouAction {
  id: string
  label: string
}

/** Where a tap on the item goes (client navigation). */
export type ForYouOpen =
  | { page: 'session'; id: string }
  /** weevboss's thread, on this message when known. */
  | { page: 'boss'; mid?: string }
  /** The auto drawer, on this task. */
  | { page: 'auto'; id?: string }
  | { page: 'usage' }
  | { page: 'machine' }
  /** Settings → Version (an update that is stuck: the fix is there). */
  | { page: 'version' }
  /** One of weevils' pages (shared/pages.ts), opened in the app: a proposal page is drawn there. */
  | { page: 'page'; path: string; title: string; kind: import('./pages.ts').PageKind }

export interface VisualProposal {
  selected?: string
  frames: { title: string; description: string }[]
  question: string
  recommendation: string
  caveat: string
  options: { id: string; label: string; description: string; instruction: string; recommended?: boolean }[]
}

/**
 * One decision of a « decisions » post: a short plain question only the person can answer, with what to tap. One
 * choice is tapped; with `many`, any number are ticked and sent together. A tap records the answer and sends it back to
 * where the question waits (its session, or weevboss): POST /api/foryou/<item>/decide { decision, choices }.
 */
export interface ForYouDecision {
  id: string
  /** Where it waits, in a few words: the conversation's or the automation's name. */
  from?: string
  question: string
  /** One line under the question when it helps: a price, what a yes sets off. */
  note?: string
  choices: { id: string; label: string }[]
  /** A list to tick (any number, none included) instead of one answer to tap. */
  many?: boolean
  /** The conversation it waits in, when it can be opened. */
  open?: ForYouOpen
  /** Recorded on a tap: what was chosen, and when. Nothing more is asked of it. */
  answer?: { choices: string[]; at: number }
}

/** One line of the morning recap: something that really happened while the user slept, read from the state, never written by a model. */
export interface ForYouRecapLine {
  /** done: an automation run that succeeded, or a session whose last words state a finished outcome · failed: a run that
   *  failed · working: still at it on wake · waiting: needs the user · stopped: cut off, or stopped on wake · ended: a
   *  turn ended without stating an outcome (its last words are the detail). */
  state: 'done' | 'failed' | 'working' | 'waiting' | 'stopped' | 'ended'
  /** automation: a run of the auto band ; session: a session of a project. */
  src: 'auto' | 'session'
  title: string
  /** The evidence: the run's note or the session's own last words, verbatim and short. */
  detail?: string
  projectId?: string
  open?: ForYouOpen
  at: number
}

/** The morning recap card (kind stat): what the ghosts did between from (sleep on) and to (wake). */
export interface ForYouRecap {
  from: number
  to: number
  lines: ForYouRecapLine[]
  /** Lines left out past the card's limit. */
  more: number
}

export interface ForYouItem {
  /** Outcome of the work, independent of process exit and installation status. */
  outcome?: 'blocked' | 'partial' | 'diagnosis'
  /** Component-scoped installation evidence, separate from a project's uptime. */
  fixStatus?: 'preview' | 'preparing' | 'running' | 'unknown'

  /** kind talk: the whole talk (shared/talks.ts), its card and its thread: the conversation is drawn in the stream. */
  talk?: Talk
  /** A result's words in plain human language (server/foryou-words.ts): its headline, at most one sentence; glow: a
   *  change the person will notice and use now (its headline may carry the signature colour). */
  card?: { head: string; line?: string; how?: string; glow?: boolean }
  /** A result with nothing to see (no change, nothing found): never shown, never counted. */
  quiet?: boolean
  /** A card that waited on the person, now done or lapsed (server/foryou-settle.ts): it reads as this one line. */
  settled?: { as: 'done' | 'expired'; line: string }
  /** This card announces a real win (work landed on main…): the app celebrates it once. */
  win?: Win
  /** Sleep mode's morning recap: its lines, each backed by a run or a session state. */
  recap?: ForYouRecap
  /** Verified target identity only; never an origin or completion signal. */
  workstream?: WorkstreamIdentity
  /** Current catalogued software result. Private capability URLs never cross this boundary. */
  software?: { id: string; name: string; state: 'running' | 'unavailable'; url?: string }
  /** Existing authorized work; never another request for approval. */
  work?: { intentId: string; status: 'requested' | 'dispatching' | 'uncertain' | 'queued' | 'running' | 'completed'; open?: ForYouOpen; source?: { sessionId: string; messageId: string }; /** weevboss's first answer, when the work was handed to it. */ reply?: string }
  /** Reviewed generated wording. The stored source and its event identity stay intact. */
  editorial?: { original: { title?: string; text: string } }
  /** Authored in-card composition; media references never create another event or action. */
  composition?: { layout: 'split' | 'rail'; panels: { mediaId: string; title: string; text: string }[] }
  /** Read-only projection of verified sources; source records remain independently addressable. */
  resultGroup?: {
    key: string
    /** The piece's name and one line about it, in the app's language, as its reviewer wrote them. */
    title?: string
    intro?: string
    /** Names for otherMedia, by file name. */
    otherTitles?: Record<string, string>
    final?: ForYouMedia
    finalAt: number
    history: ForYouItem[]
    otherMedia: ForYouMedia[]
    newerUpdate: boolean
  }
  localization?: { target: 'fr' | 'en'; source: 'fr' | 'en' | 'unknown'; revision: string; status: 'pending' | 'failed' | 'translated'; original: Record<string,string> }
  visualProposal?: VisualProposal
  /** The few choices that are the person's alone, in one post: each is answered with a tap, right here. */
  decisions?: ForYouDecision[]

  /** Same event identity as the session page, when applicable. */
  eventId?: string
  id: string
  kind: ForYouKind
  tone: ForYouTone
  at: number
  /** Who speaks: 'weevboss', an author id (Snapshot.config.authors), 'session', or 'weevils' (the system itself). Also the participant filter. */
  who: string
  projectId?: string
  sessionId?: string
  tool?: Tool
  /** Session title, mail subject, media caption: one short line above the text. */
  title?: string
  /** Where what the post shows lives (a site, a preview, a page): a coloured link under the title, and a tap on the
   *  media opens it (shared/post-link.ts). */
  link?: PostLink
  /** The themes this post offers to try, one tap each (shared/theme-link.ts); only themes the running app has. */
  themes?: string[]
  /** The words of the item, short (a result, a thought, a summary). Plain text. */
  text: string
  /** A question card: its short title, in bold above the question (the question itself is the text). A result whose
   *  work is not live yet (server/foryou-live.ts): what is left, as its title. */
  lead?: string
  /** mail: the whole message, unfolded in place on a tap. */
  body?: string
  media?: ForYouMedia[]
  cards?: ForYouCard[]
  actions?: ForYouAction[]
  /** A reply typed under the item goes there: POST /api/foryou/<id>/reply { text }. */
  reply?: 'boss' | 'session' | 'mail'
  open?: ForYouOpen
  /** « Learn more » exists: POST /api/foryou/<id>/more answers { text }, kept in moreText. */
  more?: boolean
  moreText?: string
  /** A result: how far it was seen working, from the evidence supplied with it only (shared/evidence.ts). Its limits
   *  are shown beside the claim, never folded away. */
  evidence?: ForYouEvidence
  /** Bars: the item shows figures (a stat, or a result with its progress). */
  gauges?: ForYouGauge[]
  /** The item can be listened to, as a voice message in its speaker's own voice: the voice id for GET /api/speak/stream?text=…&voice=…
   *  (absent: no speech on this server). Each speaker keeps the same voice. */
  voice?: string
  /** Set by the app's stream only: this post stands for that many results of the same job (newest shown). */
  runs?: number
  /** Already under the user's eyes once (any device). */
  seen?: boolean
  /** Computed from the current state (an alert, pending proposals): it leaves on its own when the state does. */
  live?: boolean
  /**
   * A post that follows something still moving (a build, a deploy, a sign-in, a question still open): each new state
   * took this same card's place (server/foryou.ts follow), so the stream holds its current state once. since: when it
   * first came; times: how many new states since (0: none yet).
   *
   * Status or moment (docs/foryou.md): a status is one card whose words move with it — a session's card, a
   * « decisions » post, work launched from a card, alerts and live state, `weevils post --track <name>`, a recap of
   * weevboss's that gives the new state of what it already follows. A moment stays as it was written, the history of
   * how it went — a picture, a clip, a before/after, a post without --track (a decision and its why, a step), a recap
   * that keeps a decision, a mail, a win, the morning recap: no `follows` on those.
   */
  follows?: { since: number; times: number }
}

/** The factory line at the top of the stream: what is turning right now. */
export interface ForYouPulse {
  working: number
  waiting: number
  /** Turns finished today (results delivered). */
  delivered: number
  /** Tasks of the auto band running or queued. */
  auto: number
}

/** GET /api/foryou. Items already ordered and paced by the server (server/foryou.ts arrange()). */
export interface ForYouFeed {
  /** Do not resurrect detail-only attempts by their old title in an earlier digest. */
  detailOnly?: string[]
  rev: number
  items: ForYouItem[]
  pulse: ForYouPulse
}

/** In the snapshot (kept tiny: the whole snapshot is re-sent at every change). The app refetches GET /api/foryou when rev changes. */
export interface ForYouMark {
  rev: number
  unseen: number
  /** Of those, the results of work (shared/results.ts): the « new results » line over weevboss's thread. Absent from
   *  an older server. */
  results?: number
}
