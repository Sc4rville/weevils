// Talks (docs/talks.md): the important conversations a person's team brings them, in For you. A talk is a designed
// card in the stream ("we need to talk about this") that opens a calm room: big bold lines, voice first, one topic.
// Contract between weevilsd (server/talks.ts, main machine only) and the app (src/ui/talk-card.tsx, talk-room.tsx).
//
// Talks are made by weevils from real state (the request ledger, goals, sessions, commits, spend, machines) or brought
// by an agent with `weevils talk`; never invented facts, never the person's own idea presented as the team's. Every
// outcome is written into the project's documentation (server/talk-outcomes.ts), so nothing said is lost.

/** What a talk is about. Internal names, never shown (the card's own design says it):
 *  first: a first question for a new user (what you build, winning in 90 days, never again) · briefing: where an active
 *  project stands against its goal · pattern: something piling up that deserves a decision · next: the logical next
 *  step after something verified as shipped · fork: two real directions to talk through · pushback: a teammate
 *  respectfully disagrees · plain: "we need to talk", no summary · idea: the person's own earlier words, credited and
 *  dated · milestone: a verified win, then "what does it unlock?" · worth: what was spent against what came out ·
 *  agree: a setup choice that depends on how the person works ("let's agree on this"). */
export type TalkKind = 'first' | 'briefing' | 'pattern' | 'next' | 'fork' | 'pushback' | 'plain' | 'idea' | 'milestone' | 'worth' | 'agree'

/** Who signs a talk: a role of the team, each with its own colour. Underneath it is still weevboss; a role is only how
 *  a topic is framed and coloured. you: the person's own words coming back (an idea). */
export type TalkRole = 'ceo' | 'product' | 'support' | 'growth' | 'critic' | 'finance' | 'ops' | 'you'

export const TALK_ROLES: readonly TalkRole[] = ['ceo', 'product', 'support', 'growth', 'critic', 'finance', 'ops', 'you']

/** Each role's colour: a slot of the theme's project palette (--p0…--p15), so it reads in every theme. Never the red
 *  end of the wheel (--p0, --p1): talks are calm. Nor --p12/--p13: too close to weevboss's violet, the page around them. */
export const ROLE_SLOT: Record<TalkRole, number> = { ceo: 11, product: 8, support: 6, growth: 2, critic: 14, finance: 5, ops: 9, you: 4 }

/** The usual role of each kind (an agent may sign another). */
export const KIND_ROLE: Record<TalkKind, TalkRole> = {
  first: 'ceo', briefing: 'ceo', pattern: 'support', next: 'product', fork: 'product', pushback: 'critic', plain: 'ceo',
  idea: 'you', milestone: 'growth', worth: 'finance', agree: 'ops',
}

/** A line of the room. team: the role speaking (weevboss underneath) · you: what the person said or typed. */
export interface TalkLine {
  id: string
  who: 'team' | 'you'
  /** team lines: the role that speaks (the talk's own by default). */
  role?: TalkRole
  text: string
  at: number
  /** you: said aloud (transcribed) or typed. */
  via?: 'voice' | 'text'
}

/** A choice offered in the room (a fork's two paths, a "let's agree" option): said, or tapped as a coloured link. */
export interface TalkOption {
  id: string
  label: string
  /** One plain line under it when it helps (what it changes). */
  detail?: string
  /** agree: the product setting this option sets, from the server's whitelist (server/talks.ts AGREE_SETTINGS). */
  setting?: { key: string; value: string }
}

/** A small drawing the card and the room show (designed-cards): no picture needed. */
export type TalkPicture =
  /** Machines and how loaded each one was (0..1), the one that carried the heavy work marked. */
  | { type: 'machines'; machines: { name: string; load: number; heavy?: boolean }[] }
  /** AI engines and how often each ran out (times in the window). */
  | { type: 'engines'; engines: { name: string; out: number }[] }
  /** Two bars: what was spent and what came out. */
  | { type: 'worth'; spent: { label: string; value: number }; out: { label: string; value: number } }
  /** A count of the same thing piling up (one mark each). */
  | { type: 'pile'; count: number; label: string }
  /** From what shipped to the next step. */
  | { type: 'next'; from: string; to?: string }

/** What the For you card shows: everything the design needs, nothing more. */
export interface TalkCard {
  id: string
  kind: TalkKind
  role: TalkRole
  /** The headline, bold and large. For plain: "We need to talk" (the topic stays inside). */
  headline: string
  /** One line under it (the dek), when it helps. */
  dek?: string
  /** The project it is about (its colour, its name in the kicker), when it has one. */
  projectId?: string
  /** milestone: the big number and what it counts ("100", "requests done"). */
  figure?: { value: string; label: string }
  /** idea: the person's own words and when they said them. Always verbatim. */
  quote?: { text: string; at: number }
  /** fork: the two paths, side by side. agree: the options. */
  options?: TalkOption[]
  /** briefing: two or three figures for the front page ("12 commits", "3 requests done"). */
  figures?: { value: string; label: string }[]
  picture?: TalkPicture
  /** A picture worth showing (a For you media id), only when it adds something. */
  mediaId?: string
  /** pushback: the position the team pushes back on, in plain words (« You said the Mac install is ready. »). Without
   *  it the card states no stance: never a bare « I disagree » with nothing to disagree with. */
  against?: string
  /** Re-read from live state before the card shows (docs/talks.md « Fresh »): someone is already on this topic (a
   *  session working on it, a request moving) or it is already done. The card says so, in one plain line. */
  handled?: TalkHandled
  at: number
  /** An unopened talk fades on its own after this (calm-rules): nothing piles up. */
  fadesAt: number
  state: TalkState
  /** The person opened it once (the card then reads "pick up where you left"). */
  opened?: boolean
}

/** A talk whose subject is already in hand: one plain line (« A session has been running the full Mac install on
 *  cloud Macs for half an hour. »), the session doing it when there is one, and when this was seen. */
export interface TalkHandled { line: string; session?: { id: string; name: string }; at: number }

/** open: on the stream · settled: wrapped up, its outcome written · faded: left unopened past fadesAt (not shown). */
export type TalkState = 'open' | 'settled' | 'faded'

/** What a talk left behind, written into the project's docs (decisions, purpose), the request list, the settings. */
export interface TalkOutcome {
  at: number
  /** The recap, one or two short sentences, in the app's language. */
  summary: string
  /** Each decision as written in the project's decision log (its id there when the docs gave one: D-12). */
  decisions: { text: string; ref?: string }[]
  /** Requests added to the ledger (their ids: r1040). */
  asks: { text: string; ref?: string }[]
  /** The project's purpose sections it wrote (first talks): winning, never, summary… */
  purpose: { section: 'summary' | 'forWhom' | 'winning' | 'never' | 'principles'; text: string }[]
  /** agree: the option chosen and the setting it set. */
  choice?: { option: string; label: string; setting?: { key: string; value: string } }
  /** The action the person sent to weevboss from the talk (it is a request in the ledger now). */
  sent?: string
  /** The talk itself was taken to weevboss (it goes on in its thread). */
  boss?: boolean
  /** Where it was written, in plain words ("weevils · decision log", "your requests"); empty when nothing needed it. */
  written: string[]
}

/** The ways out the team offers after its last line (fast exits): an action to hand to weevboss (the default move), the
 *  session where this is already being worked on, or weevboss's own thread. */
export interface TalkExits {
  /** A concrete action, written as the person would ask it (« Run the Mac CI on main now »). A tap sends it to weevboss,
   *  as a request in the ledger. */
  action?: string
  /** A session on this topic: a tap opens it (the conversation goes on there). */
  session?: { id: string; name: string }
  /** Take it to weevboss: the talk goes on in weevboss's thread. */
  boss?: boolean
}

/** GET /api/talks/<id>: the room's whole content. */
export interface Talk extends TalkCard {
  lines: TalkLine[]
  /** What the room offers now, under the team's last line. */
  exits?: TalkExits
  /** The team is writing its next line (the room shows it is thinking). */
  thinking?: boolean
  outcome?: TalkOutcome
  /** The voice each role speaks with (GET /api/speak/stream?voice=…), absent when this server has no speech. */
  voices?: Partial<Record<TalkRole, string>>
}

/** Kinds whose options are actions: a tap sends the option to weevboss at once (a request), the talk ends there. */
export const ACTION_KINDS: readonly TalkKind[] = ['pushback', 'plain', 'next', 'briefing', 'milestone']

/** The calm rules (docs/talks.md « Calm by design »), shared so the app and the server say the same thing. */
export const TALKS_OPEN_MAX = 3
/** An unopened talk fades after four days. */
export const TALK_FADE_MS = 4 * 86_400_000
/** At most one new talk a day (the first talks of a new user come together). */
export const TALK_GAP_MS = 20 * 3_600_000
/** A project counts as active when one of its conversations moved in the last two days. */
export const ACTIVE_MS = 2 * 86_400_000

/** POST /api/talks/<id>/say { text, via } → the talk with the person's line and the team's answer. */
export interface TalkSay { text: string; via?: 'voice' | 'text'; option?: string }

/** POST /api/talks/<id>/act → the talk, settled: the action (or the talk itself, to: 'boss') sent to weevboss. */
export interface TalkAct { to: 'action' | 'boss'; text?: string }
