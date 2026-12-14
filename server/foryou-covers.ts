// « No For you post without a picture » (docs/foryou.md « A picture on every post »). A post that is not a talk and
// came with no picture of its own gets one made by weevils, in this order:
//   at once   the instant cover: a scene drawn from the post alone, no model (server/cover-scenes.mjs fallbackSpec).
//             The post is held back only for the time to draw it, a few seconds at most, then shows as before.
//             Instant covers have their own lane: one never waits behind a page being photographed or a model call.
//   later     the better picture, one post at a time, only while someone looks at For you, newest first, once the
//             post's words have settled (a result's line is rewritten in its first seconds):
//             page    — the post links somewhere a browser can open: a phone-sized screenshot (guarded addresses,
//                       never a one-time link, only while the post is fresh);
//             diagram — backend work that reads as a flow, written by a strong model, drawn by server/diagram.mjs;
//             cover   — a scene from the catalogue, chosen by the same model call, held to what the post says.
// Every picture is a real entry of the feed's media shelf (ForYouMedia.made), kept per post and content (a report
// that changes gets a new picture), in <data>/foryou-covers, pruned with its post, the folder swept of anything the
// index does not name. A restart draws nothing again and spends no second model call for the same content. No
// renderer on this machine: nothing is held, posts show as before, one line in the log says why. weevilsd never
// loads a browser: drawing runs in a child (server/cover.mjs), niced, with a timeout, killed when weevilsd exits.

import { spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ForYouItem, ForYouMedia } from '../shared/foryou.ts'
import { slotHue } from '../shared/color-slots.ts'
import { pageLink } from '../shared/pages.ts'
import type { MediaShelf, ShelfEntry } from './foryou-media.ts'
import { tr } from './i18n.ts'
import ALT, { type CoverParams } from './i18n/covers.ts'
// @ts-expect-error plain JS, no types
import * as scenesJs from './cover-scenes.mjs'
// @ts-expect-error plain JS, no types
import * as addressJs from './cover-address.mjs'
// @ts-expect-error plain JS, no types
import * as diagramJs from './diagram.mjs'

// The plain-JS modules the drawing child shares with weevilsd (it runs them without a type step), typed here.
const SCENES = scenesJs.SCENES as Record<string, { about: string; params: Record<string, string>; counts?: string[] }>
const SCENE_NAMES = scenesJs.SCENE_NAMES as string[]
const cleanSpec = scenesJs.cleanSpec as (raw: unknown) => CoverSpec
const fallbackSpec = scenesJs.fallbackSpec as (post: { id: string; kind: string; tone: string; title: string; text: string; asks: boolean }, look: { hue: number | string; print: string }) => CoverSpec
const groundSpec = scenesJs.groundSpec as (raw: unknown, text: string, shown?: string) => CoverSpec | null
const allowedAddress = addressJs.allowedAddress as (url: string, o?: { own?: string[]; lookup?: (host: string) => Promise<string[]> }) => Promise<{ ok: boolean; own?: boolean; why?: string }>
const MAX_NODES = diagramJs.MAX_NODES as number
const parseDiagram = diagramJs.parseDiagram as (src: string) => { nodes: { label: string; sub?: string }[]; edges: { label?: string }[] }

/** Model calls an hour at most (WEEVILS_COVER_HOURLY); 0 turns the model part off and keeps the instant covers. */
export const COVER_HOURLY = 40
/** A new post waits this long for its instant cover, then shows without one. */
export const HOLD_MS = 4000
/** Only a post that just arrived is ever held: an older one shows at once and gets its cover when it is drawn. */
export const HOLD_FRESH_MS = 90_000
/** The newest posts get a picture; what is further down the history gets one when the person scrolls to it. */
export const COVER_REACH = 60
/** Instant covers drawn by one child (one browser). */
export const BATCH = 24
/** A post that left the stream keeps its pictures this long (it may come back: a session's next turn). */
export const KEEP_GONE_MS = 2 * 24 * 3600_000
/** A post's words settle before its better picture is made: a session's result has its line rewritten, a mail its
 *  summary written, seconds after it arrives. A model call spent on the first words would be thrown away. */
export const SETTLE_MS = 45_000
/** A better picture of the words before stands in this long at most while the new one is made (never a step back to
 *  an instant cover in between). */
export const BRIDGE_MS = 3 * 60_000
/** Pages opened an hour at most. */
export const PAGE_HOURLY = 12
/** A page is photographed for a post this fresh: later, the page may say something else than the post did. */
export const PAGE_FRESH_MS = 6 * 3600_000
/** A cover that could not be drawn is tried again after this long, DRAW_TRIES times in all. */
export const RETRY_MS = 5 * 60_000
export const DRAW_TRIES = 3
/** The model did not answer (a usage limit, no network): nothing is asked for this long, doubling up to an hour. */
export const MODEL_BACKOFF_MS = 5 * 60_000
/** One post is asked about this many times at most when the model keeps failing on it. */
export const ASK_TRIES = 3
/** The folder is swept of what the index does not name this often. */
const SWEEP_MS = 24 * 3600_000
/** A file younger than this may still be written by a draw in flight: a sweep leaves it. */
const SWEEP_SPARE_MS = 10 * 60_000
const DRAW_TIMEOUT_MS = 60_000
const PAGE_TIMEOUT_MS = 50_000
const MODEL_TIMEOUT_MS = 90_000
const BODY_LINES = 1200

export type Made = NonNullable<ForYouMedia['made']>

/** One picture to draw (server/cover.mjs reads the same shape). */
export type CoverJob =
  | { kind: 'cover'; spec: CoverSpec; out: string; dark: string }
  | { kind: 'diagram'; source: string; out: string; lang?: string }
  | { kind: 'page'; url: string; out: string; dark?: string; own: string[]; cookie?: string; lang?: string }
export interface DrawResult { ok: boolean; ms: number; why?: string; note?: string }
/** Draws the jobs in order with one browser; one result per job. Rejects when no renderer could be started. */
export type Draw = (jobs: CoverJob[], timeoutMs: number) => Promise<DrawResult[]>

export interface CoverSpec { scene: string; params: Record<string, unknown>; hue: number | string; print: string; shift: number; v: number; alt: string }

/** weevils' own addresses: the hosts its pages are reached at from outside, and the origin a browser on this machine
 *  opens instead (127.0.0.1), signed in with a short-lived capture token. */
export interface OwnSite { hosts: string[]; origin: string; token: () => string }

export interface CoversDeps {
  /** Where the pictures and their index live (<data>/foryou-covers). */
  dir: string
  shelf: Pick<MediaShelf, 'add' | 'get' | 'view' | 'drop'> & Partial<Pick<MediaShelf, 'list'>>
  draw: Draw
  /** A renderer can be started on this machine (asked once, then once an hour while it cannot). */
  able: () => Promise<{ ok: boolean; why?: string }>
  /** server/fast.ts smart(): a strong model answering a JSON schema. Absent: instant covers only. */
  model?: (prompt: string, timeoutMs: number, schema: object) => Promise<string>
  /** Model calls an hour (default WEEVILS_COVER_HOURLY, else COVER_HOURLY). */
  hourly?: number
  /** Someone looked at For you lately (ForYou.wanted). */
  wanted: () => boolean
  /** A picture arrived or a hold ended: the stream's revision moves, the app reads it again. */
  changed: () => void
  /** Each project's colour slot (shared/color-slots.ts colorSlots of the snapshot's projects). */
  slots: () => Record<string, string>
  projectName?: (id: string) => string | undefined
  /** Which of these items the app's stream really shows (the feed's order, then src/ui/foryou-format.ts streamOf):
   *  only those are worth a model call. They come newest first, alerts on top. Default: all. */
  shown?: (items: ForYouItem[]) => ForYouItem[]
  own?: () => OwnSite | null
  /** One of weevils' own pages, served as files (never a page the app draws itself): when it last changed; null
   *  when there is no such page. Absent: no own page is photographed. */
  ownPage?: (kind: string, slug: string) => { changedAt: number } | null
  /** Host → its addresses, for the address guard (default: the system's resolver). */
  lookup?: (host: string) => Promise<string[]>
  /** The language the person reads For you in: a diagram's legend and one of weevils' own pages are made in it. */
  lang?: () => string
  now?: () => number
  later?: (fn: () => void, ms: number) => void
  log?: (line: string) => void
  /** What happened, for whoever measures (tests, the proof run). */
  onEvent?: (e: CoverEvent) => void
}

export type CoverEvent =
  | { type: 'instant'; id: string; scene: string; ms: number; ok: boolean; file?: string }
  | { type: 'model'; id: string; ms: number; ok: boolean }
  | { type: 'better'; id: string; made: Made; scene?: string; ms: number; ok: boolean; why?: string; file?: string }

interface Pic {
  made: Made
  /** The light file (the only one for a diagram). */
  file: string
  dark?: string
  /** A drawn cover: its scene, composition and parameters, which is all its sentence is written from (coverAlt). */
  scene?: string
  v?: number
  params?: Record<string, unknown>
  /** A page: the address that was photographed (one page is one post's picture, never two posts' at once). */
  src?: string
  /** A page: its address as the post gives it (a tap on the picture opens it). */
  page?: string
}

interface Kept {
  /** The content the pictures below were made from. */
  key: string
  /** Other keys this same content was read under (its words in another reader's language): not a new content. */
  also?: string[]
  /** The post's own date, for « newest first » and for the cap. */
  at: number
  /** Last time the stream held this post. */
  last: number
  /** When this content was first met (a post already old then: its own date): what « settled » counts from. */
  since?: number
  instant?: Pic
  better?: Pic
  /** The better picture was tried for this content (the model answered, whatever came of it): never tried again. */
  tried?: boolean
  /** The pages this content links to were looked at: never opened a second time, a restart included. */
  paged?: boolean
  /** Model calls that failed for this content. */
  asks?: number
  /** The picture of the content before, shown for the seconds the new instant cover takes. */
  prev?: Pic
  /** `prev` was a better picture: it stands in until the new better one is made (BRIDGE_MS at most). */
  bridge?: boolean
}

interface State { posts: Record<string, Kept>; calls: number[]; pages: number[] }

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const collapse = (s: string | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim()

/** A post that needs a picture made: not a talk, and nothing of its own to look at. */
export function needsPicture(i: ForYouItem): boolean {
  if (i.kind === 'talk' || i.talk) return false
  if (i.media?.length || i.composition || i.resultGroup) return false
  return !!(collapse(i.title) || collapse(i.text))
}

/**
 * What a picture is made from: when any of it changes, the post gets a new one. Only words the post itself carries
 * count. The words weevils writes around some posts in the reader's language (why a session was cut, an alert's
 * sentence, the heading of a list of choices) are left out: the same post read in French and in English is one
 * content, one picture, one model call.
 */
export function contentKey(i: ForYouItem): string {
  const written = i.kind === 'alert' || i.tone === 'alert' || !!i.decisions?.length
  const words = written
    ? [i.kind === 'alert' || i.decisions?.length ? '' : collapse(i.title), i.sessionId ?? '', i.decisions?.map((d) => [collapse(d.question), !!d.answer]) ?? []]
    : [collapse(i.title), collapse(i.lead), collapse(i.text), collapse(i.body).slice(0, BODY_LINES)]
  return sha(JSON.stringify([i.kind, i.tone, words, i.link?.url ?? '', !!i.actions?.length])).slice(0, 16)
}

/** What the post is about, in its own first line: a session's outcome is in its words (its title names the session),
 *  a question's is its short title, anything else's its title. */
export function headlineOf(i: ForYouItem): string {
  if (i.kind === 'session') return collapse(i.lead) || (/^[\s\S]*?[.!?](?=\s|$)/.exec(collapse(i.text))?.[0] ?? collapse(i.text))
  return collapse(i.lead) || collapse(i.title) || (/^[\s\S]*?[.!?](?=\s|$)/.exec(collapse(i.text))?.[0] ?? collapse(i.text))
}

/** The post's own words, all of them: what a count or a name on its cover must be found in. */
export const wordsOf = (i: ForYouItem) => [i.title, i.lead, i.text, i.body].map(collapse).filter(Boolean).join('\n')
/** The words the post shows next to its picture (not the long report behind it): what an outcome must be said in. */
export const shownOf = (i: ForYouItem) => [i.title, i.lead, i.text].map(collapse).filter(Boolean).join('\n')

/**
 * The hue of a post's picture and its print: the hue the app paints the post's band with (src/ui/foryou-store.ts
 * itemSlot), on paper where the band has that hue, on the hue's own tint where the band is near white (weevboss's).
 */
export function lookOf(i: ForYouItem, slots: Record<string, string>): { hue: number | string; print: 'paper' | 'tint' } {
  const project = slotHue(i.projectId ? slots[i.projectId] : undefined)
  const pick = (): number | string => {
    if (i.kind === 'alert' || i.tone === 'alert' || i.tone === 'question') return project ?? 'h24'
    if (i.tone === 'result') return project ?? 'ok'
    if (i.kind === 'boss') return 'agent'
    return project ?? 'agent'
  }
  const hue = pick()
  return { hue, print: hue === 'agent' ? 'tint' : 'paper' }
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const sameContent = (k: { key: string; also?: string[] }, key: string) => k.key === key || !!k.also?.includes(key)

// ---------------------------------------------------------------- the model's part

const PARAM_NAMES = [...new Set(SCENE_NAMES.flatMap((n) => Object.keys(SCENES[n].params)))]
const LISTS: Record<string, string> = { values: 'number', files: 'string' }

/**
 * One answer for both drawn pictures: a scene always (what is drawn when the diagram cannot be), a diagram sometimes.
 * Strict for every engine: each object lists all its properties as required (Codex refuses a schema that does not),
 * and what the model leaves out is null. No sentence is asked for: the picture's label is written in code.
 */
export const COVER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['scene', 'params', 'diagram'],
  properties: {
    scene: { type: 'string', enum: SCENE_NAMES },
    params: {
      type: 'object',
      additionalProperties: false,
      required: PARAM_NAMES,
      properties: Object.fromEntries(PARAM_NAMES.map((k) => [k, LISTS[k]
        ? { anyOf: [{ type: 'array', items: { type: LISTS[k] } }, { type: 'null' }] }
        : { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }])),
    },
    diagram: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
}

/** What a post is, said to the model in a few words. */
function natureOf(i: ForYouItem): string {
  if (i.tone === 'question') return ' (it asks the person something)'
  if (i.kind === 'alert') return ' (a warning weevils raises itself: a usage limit, a disk, a machine, a job that failed)'
  if (i.tone === 'alert') return ' (its session was cut mid-work)'
  return ''
}

/** What the model reads (English: model context, never shown). */
export function coverPrompt(i: ForYouItem, project: string | undefined): string {
  const scenes = SCENE_NAMES.map((n) => {
    const params = Object.entries(SCENES[n].params).map(([k, v]) => `${k}: ${v}`).join('; ')
    return `- ${n}: ${SCENES[n].about}${params ? ` (${params})` : ''}`
  }).join('\n')
  // A mail's words are its sender's: its summary is enough to choose a scene, and it never gets a diagram.
  const mail = i.kind === 'mail'
  // i18n-ignore-next-line: model context, never shown
  const flow = mail ? '2. "diagram": null for this post.' : `2. "diagram": null, except for the rare post that is backend work and itself reads as a flow: it names at least three parts (a server, an API, a store of data, a sync, a security check, an automation) and says what goes from one to another. Most posts are not: a fix, a result, a status, a list of things done, an interface, a text, a mail, an idea are never a diagram. When in doubt, null. Only then, write a small mermaid flowchart, 3 to ${MAX_NODES} parts, using only parts and links the post states, each named with the post's own words:
flowchart TD
  a[Phone]:::phone --> b[weevils server]:::server
  b ==> c[New store]:::data:::new
Each part has a short plain label (28 characters at most, no file names, no ids) and one kind among :::phone :::machine :::server :::agent :::repo :::automation :::data :::cloud :::person :::page :::lock :::notify. Mark what the post says is new or changed with :::new and its flow with ==>. A link label is 3 words at most.`
  // i18n-ignore-next-line: model context, never shown
  return `You choose the picture of one post in a feed that tells a person what their AI agents did. The picture is small, read at a glance on a phone, next to the post's own words. It must show what THIS post is about, and nothing the post does not say.

Answer with JSON only.

1. "scene": the one scene of this catalogue that fits best, with its "params". Pick by what the post is mainly about (its first sentence, its outcome), not by a detail. "subject" only when nothing else fits.
${scenes}

Rules for params: every parameter of the schema is present; null for each one that is not the chosen scene's, and for each one the post does not support. A count (how many checks, mails, machines, things found, a percentage, an hour) only when the post states that number; otherwise null. Words ("words") only copied letter for letter from the post. Never an outcome the post does not claim: a scene or a state that says something stopped, failed, passed, was found, is ready, is online or needs nothing only when the post says so in its own words.

${flow}

The post:
project: ${project ?? '(none)'}
kind: ${i.kind}${natureOf(i)}
title: ${collapse(i.title) || '(none)'}
text: ${collapse(i.lead) ? `${collapse(i.lead)} — ` : ''}${collapse(i.text)}
${i.body && !mail ? `first lines of the full report:\n${String(i.body).slice(0, BODY_LINES)}` : ''}`
}

const LABEL_WORDS = /[\p{L}\d][\p{L}\d'’-]*/gu
/** Words too small or too common to say anything: never what a label is judged on. */
const SMALL = new Set(['the', 'and', 'for', 'new', 'old', 'its', 'with', 'from', 'into', 'les', 'des', 'une', 'aux', 'pour', 'avec', 'dans', 'sur'])
/** The same word, to within an ending (« server » and « servers », « store » and « stored »). */
function near(a: string, b: string): boolean {
  if (a === b) return true
  const n = Math.max(4, Math.min(a.length, b.length) - 1)
  return Math.min(a.length, b.length) >= 4 && a.slice(0, n) === b.slice(0, n)
}

/**
 * A diagram held to its post, as a scene is: every part and every link is named with words the post itself (or its
 * project's name) uses. A label the post never wrote, a part it never mentions: no diagram, the scene is drawn.
 */
export function diagramHolds(d: { nodes: { label: string; sub?: string }[]; edges: { label?: string }[] }, said: string): boolean {
  const known = [...new Set((said.match(LABEL_WORDS) ?? []).map((w) => w.toLowerCase()))]
  const holds = (label: string | undefined) => (String(label ?? '').match(LABEL_WORDS) ?? []).map((w) => w.toLowerCase()).filter((w) => w.length >= 3 && !SMALL.has(w)).every((w) => known.some((k) => near(w, k)))
  return d.nodes.every((n) => holds(n.label) && holds(n.sub)) && d.edges.every((e) => holds(e.label))
}

/** The model's answer, read: a scene held to the post's words (null: not one), and a diagram that parses and is held
 *  to them too (else none). `project`: its name, which a diagram may use although the post's words leave it out. */
export function readAnswer(raw: string, i: ForYouItem, look: { hue: number | string; print: string }, project?: string): { spec: CoverSpec | null; diagram?: string } {
  let o: Record<string, unknown> | null = null
  try {
    const m = /\{[\s\S]*\}/.exec(raw)
    o = m ? JSON.parse(m[0]) : null
  } catch { o = null }
  if (!o || typeof o !== 'object') return { spec: null }
  // What the model left out came back as null: not given.
  const given = o.params && typeof o.params === 'object' && !Array.isArray(o.params) ? Object.fromEntries(Object.entries(o.params as Record<string, unknown>).filter(([, v]) => v !== null)) : {}
  const spec = typeof o.scene === 'string' && SCENE_NAMES.includes(o.scene)
    ? groundSpec({ scene: o.scene, params: given, alt: '', ...look, shift: [-26, 0, 26][hash(i.id) % 3], v: hash(`${i.id}v`) % 2 }, wordsOf(i), shownOf(i))
    : null
  let diagram: string | undefined
  // Never for a mail: its words are its sender's.
  if (i.kind !== 'mail' && typeof o.diagram === 'string' && /^\s*(?:flowchart|graph)\b/i.test(o.diagram)) {
    try {
      const d = parseDiagram(o.diagram)
      if (d.nodes.length >= 3 && d.edges.length >= 2 && diagramHolds(d, `${wordsOf(i)}\n${project ?? ''}\nweevils`)) diagram = o.diagram
    } catch { /* not the subset the renderer draws: the scene */ }
  }
  return { spec, ...(diagram ? { diagram } : {}) }
}

/** What a cover weevils drew shows, in one sentence, in the language of the request in hand: written from its scene,
 *  its parameters and its composition (server/i18n/covers.ts), never by a model. */
export function coverAlt(p: { scene?: string; v?: number; params?: Record<string, unknown> }): string {
  if (!p.scene) return ''
  const say = (tr(ALT) as unknown as Record<string, ((params: CoverParams, v: number) => string) | undefined>)[p.scene]
  // An entry kept from before the parameters were: the scene's own defaults.
  const spec = cleanSpec({ scene: p.scene, params: p.params ?? {} })
  return say ? say(spec.params as CoverParams, p.v === 1 ? 1 : 0) : ''
}

// ---------------------------------------------------------------- addresses a post links to

/** A path that does something when it is opened, or that only its reader should open: never by weevils. */
const ACTS = /^(?:verify|verification|confirm\w*|unsubscribe|opt-?out|invit\w*|reset|activat\w*|magic|tokens?|sign-?in|sign-?up|log-?in|log-?out|auth|authori[sz]e|authenticate|oauth2?|sso|callback|accept|approve|delete|remove|pay|checkout|download|share|join|redeem|claim)(?:$|[._-])/i
const SECRET_KEY = /token|key|code|sig|auth|session|secret|pass|invit|confirm|verif|unsubscrib|otp|ticket|nonce|state|magic|jwt|hash/i
/** A piece of an address that looks like a secret: long, letters and digits mixed (an id in a path, a signed value). */
const tokenLike = (s: string) => (s.length >= 20 && /^[\w.~%-]+$/.test(s) && /\d/.test(s) && /[a-z]/i.test(s)) || /^[0-9a-f]{16,}$/i.test(s)

/**
 * An address weevils must not open by itself: opening it may spend it or do something (a sign-in link, a
 * confirmation, an unsubscription, an invitation), or tell its site the person looked. `written`: the address was
 * found in the post's words, not set as its link on purpose: then anything after a « ? » or a « # » refuses it.
 */
export function oneTime(url: string, written = false): boolean {
  let u: URL
  try { u = new URL(url) } catch { return true }
  if (u.username || u.password) return true
  // weevils' own page, opened inside the app: its address is the whole fragment.
  const fragment = /^#p=\/p\/[\w/-]+$/.test(u.hash) ? '' : u.hash.slice(1)
  if (written && (u.search || fragment)) return true
  if (fragment.includes('=') || tokenLike(fragment)) return true
  for (const [k, v] of u.searchParams) if (SECRET_KEY.test(k) || v.length >= 16 || tokenLike(v)) return true
  // Judged a segment at a time: « /verify/… », « /confirm-email », never a word inside a title (« /blog/the-new-checkout »).
  return u.pathname.split('/').some((part) => ACTS.test(part) || tokenLike(part))
}

/**
 * The addresses of a post weevils may photograph, best first: its link (set on purpose, `--link`), then the ones
 * written in its title and text. Never a mail's (its words are its sender's), never one that looks one-time.
 */
export function addressesOf(i: ForYouItem): string[] {
  if (i.kind === 'mail') return []
  const out: string[] = []
  const add = (u: string | undefined, written: boolean) => { if (u && !out.includes(u) && !oneTime(u, written)) out.push(u) }
  add(i.link?.url, false)
  // Its shown words only: the full report behind a post lists its sources, which are not what the post shows.
  for (const m of [i.title, i.text].filter(Boolean).join('\n').matchAll(/https?:\/\/[^\s<>"')\]]+/g)) add(m[0].replace(/[.,;:!?]+$/, ''), true)
  return out.slice(0, 2)
}

/**
 * Where the capture really goes for an address, or null when it must not be opened. One of weevils' own pages
 * (/p/<kind>/<slug> on a host that is this weevils) is opened on this machine, signed in, only when it exists and is
 * served as files (`ownPage`): the app itself is never a post's picture. Anything else must be a public http(s)
 * address (server/cover-address.mjs).
 */
export async function captureTarget(url: string, own: OwnSite | null, lookup?: (host: string) => Promise<string[]>, ownPage?: CoversDeps['ownPage']): Promise<{ url: string; own: boolean; changedAt?: number } | null> {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (own && (own.hosts.includes(u.host.toLowerCase()) || u.origin === own.origin)) {
    const page = pageLink(u.pathname, [])
    // A proposal is drawn by the app; a page that is gone or mistyped is answered by the app too.
    const known = page && page.kind !== 'proposal' ? ownPage?.(page.kind, page.slug) : null
    return page && known ? { url: own.origin + page.path, own: true, changedAt: known.changedAt } : null
  }
  const a = await allowedAddress(url, lookup ? { lookup } : {})
  return a.ok ? { url: u.href, own: false } : null
}

// ---------------------------------------------------------------- the pipeline

/** The stream's own order, near enough to judge what it shows: what blocks right now on top, then newest first. */
const feedOrder = (a: ForYouItem, b: ForYouItem) => Number(b.kind === 'alert') - Number(a.kind === 'alert') || b.at - a.at
/** What never sinks in the stream however much comes in: an alert, a live item, choices still to make. */
const stays = (i: ForYouItem) => i.kind === 'alert' || !!i.live || !!i.decisions?.some((d) => !d.answer)

export class Covers {
  private d: CoversDeps
  private s: State
  private file: string
  private now: () => number
  private later: (fn: () => void, ms: number) => void
  /** null: not asked yet. */
  private ready: boolean | null = null
  private asked = 0
  private asking: Promise<boolean> | null = null
  private told = false
  /** Two lanes, each doing one thing at a time: the instant covers, and the better pictures (a page, a model call). */
  private drawing = false
  private thinking = false
  /** The posts of the last read that get a picture, newest first (the work's order). */
  private list: ForYouItem[] = []
  /** First time a post was met without any picture: what the hold counts from. */
  private met = new Map<string, number>()
  private holding = new Set<string>()
  private timer = false
  private settling = false
  /** Everything the stream holds, pictures of their own included, in the feed's order: what « shown » is judged on. */
  private stream: ForYouItem[] = []
  /** Covers that could not be drawn, by post and content: how many times, and when last. */
  private failed = new Map<string, { n: number; at: number }>()
  /** The causes already said in the log. */
  private causes = new Set<string>()
  /** The model did not answer: nothing is asked before this time. */
  private modelOffUntil = 0
  private modelFails = 0
  private swept = 0

  constructor(deps: CoversDeps) {
    this.d = deps
    this.file = path.join(deps.dir, 'covers.json')
    this.now = deps.now ?? Date.now
    this.later = deps.later ?? ((fn, ms) => void setTimeout(fn, ms).unref?.())
    this.s = { posts: {}, calls: [], pages: [] }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<State>
      if (raw.posts && typeof raw.posts === 'object') this.s.posts = raw.posts
      if (Array.isArray(raw.calls)) this.s.calls = raw.calls.filter((t) => typeof t === 'number')
      if (Array.isArray(raw.pages)) this.s.pages = raw.pages.filter((t) => typeof t === 'number')
    } catch { /* no index yet */ }
    // A picture whose file is gone was never made: it is drawn (and, for the better one, tried) again.
    for (const k of Object.values(this.s.posts)) {
      for (const slot of ['instant', 'better', 'prev'] as const) if (k[slot] && !fs.existsSync(k[slot]!.file)) delete k[slot]
      if (k.tried && !k.better && !k.instant) { delete k.tried; delete k.paged }
    }
    this.sweep()
  }

  get hourly(): number {
    const env = Number(process.env.WEEVILS_COVER_HOURLY)
    return Math.max(0, Math.floor(this.d.hourly ?? (process.env.WEEVILS_COVER_HOURLY !== undefined && Number.isFinite(env) ? env : COVER_HOURLY)))
  }

  private save() {
    try {
      fs.mkdirSync(this.d.dir, { recursive: true, mode: 0o700 })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.s), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch { /* disk full or read-only: the index stays in memory */ }
  }

  private log(line: string) { (this.d.log ?? ((l) => console.log(l)))(`[covers] ${line}`) }

  /**
   * The folder holds only what the index names. Left behind otherwise, for good: the jobs file of a draw that
   * weevilsd was stopped in the middle of (it carries a sign-in), a picture half written by a child killed at its
   * timeout, pictures written right before a restart that the index never learned of; and on the shelf, entries of
   * pictures that are gone. At start, then once a day.
   */
  private sweep() {
    const now = this.now()
    this.swept = now
    const named = new Set<string>()
    for (const k of Object.values(this.s.posts)) for (const p of [k.instant, k.better, k.prev]) for (const f of [p?.file, p?.dark]) if (f) named.add(path.resolve(f))
    let names: string[] = []
    try { names = fs.readdirSync(this.d.dir) } catch { return }
    for (const name of names) {
      const file = path.join(this.d.dir, name)
      if (file === this.file || named.has(path.resolve(file))) continue
      if (!/^\.jobs-.*\.json$|\.tmp$|\.png$/.test(name)) continue
      try {
        // A draw in flight is writing it.
        if (now - fs.statSync(file).mtimeMs < SWEEP_SPARE_MS && (this.drawing || this.thinking)) continue
        fs.rmSync(file, { force: true })
      } catch { /* gone meanwhile */ }
    }
    // The shelf's entries of weevils' own pictures that live in this folder and that no post has any more.
    let real = ''
    try { real = fs.realpathSync(this.d.dir) } catch { return }
    const known = new Set([...named].map((f) => { try { return fs.realpathSync(f) } catch { return f } }))
    const gone = (this.d.shelf.list?.() ?? []).filter((e) => e.made && path.dirname(e.path) === real && !known.has(e.path)).map((e) => e.id)
    if (gone.length) this.d.shelf.drop(gone)
  }

  // -------------------------------------------------------------- what the stream asks

  /**
   * The posts the stream holds right now (as they are, before any picture of ours, in no order). Notes which ones
   * need a picture, forgets the pictures of posts long gone, and starts the drawing. Cheap when nothing is new:
   * called at every read.
   */
  see(items: ForYouItem[]): void {
    const now = this.now()
    const need = items.filter(needsPicture).sort((a, b) => b.at - a.at)
    // The stream reads newest first: « shown » folds a job's runs into the first one it meets.
    this.stream = [...items].sort(feedOrder)
    // The newest, and what the stream keeps in reach whatever its age (it would otherwise lose its picture for good).
    this.list = [...need.slice(0, COVER_REACH), ...need.slice(COVER_REACH).filter(stays)]
    let dirty = false
    for (const i of this.list) {
      const key = contentKey(i)
      const k = this.s.posts[i.id]
      // A post already old when it is met has settled long ago; one that just arrived counts from now.
      if (!k) { this.s.posts[i.id] = { key, at: i.at, last: now, since: i.at > 0 ? Math.min(now, i.at) : now }; dirty = true; continue }
      k.last = now
      k.at = i.at
      if (!sameContent(k, key)) {
        // New content. The old picture bridges the time until the new one: the seconds of an instant cover, or,
        // when it was a better picture, until the new better one is made (never a step back to an instant cover in
        // between). The key it leaves is kept: two readers in two languages make a post's words go back and forth,
        // never its picture.
        const standing = this.bridging(k, now) ? k.prev : undefined
        const prev = k.better ?? standing ?? k.instant ?? k.prev
        const bridge = !!prev && (prev === k.better || prev === standing)
        for (const p of [k.better, k.instant, k.prev]) if (p && p !== prev) this.remove(p)
        this.s.posts[i.id] = { key, also: [k.key, ...(k.also ?? [])].slice(0, 3), at: i.at, last: now, since: now, ...(prev ? { prev } : {}), ...(bridge ? { bridge } : {}) }
        if (bridge) this.later(() => this.d.changed(), BRIDGE_MS + 50)
        dirty = true
      } else if (k.prev && k.bridge && k.instant && !this.bridging(k, now)) {
        // The bridge ended with no better picture: the instant cover of the new words takes over.
        this.remove(k.prev)
        delete k.prev
        delete k.bridge
        dirty = true
      }
    }
    if (this.prune(now)) dirty = true
    if (now - this.swept >= SWEEP_MS) this.sweep()
    if (dirty) this.save()
    this.kick()
  }

  /** The better picture of the words before still stands in for this content. */
  private bridging(k: Kept, now: number): boolean {
    return !!k.prev && !!k.bridge && !k.better && !k.tried && now - (k.since ?? 0) < BRIDGE_MS
  }

  /** Further down the history (GET /api/foryou/older): these get their instant cover too, never a model call. */
  seeOlder(items: ForYouItem[]): void {
    const now = this.now()
    let added = false
    for (const i of items.filter(needsPicture)) {
      const key = contentKey(i)
      const k = this.s.posts[i.id]
      if (k && sameContent(k, key)) { k.last = now; continue }
      if (!k) this.s.posts[i.id] = { key, at: i.at, last: now, since: i.at > 0 ? Math.min(now, i.at) : now }
      if (!this.older.some((o) => o.id === i.id)) this.older.push(i)
      added = true
    }
    if (added) { this.save(); this.kick() }
  }
  private older: ForYouItem[] = []

  /**
   * The item as the app gets it: with its picture when it has one; null when it just arrived and its instant cover is
   * being drawn (held back, HOLD_MS at most); untouched otherwise. Called in the request's language: the picture's
   * sentence is written in it.
   */
  dress(i: ForYouItem): ForYouItem | null {
    if (!needsPicture(i)) return i
    const now = this.now()
    const k = this.s.posts[i.id]
    // Still under someone's eyes: its pictures are kept, however old the post.
    if (k) k.last = now
    const pic = k ? (k.better ?? (this.bridging(k, now) ? k.prev : undefined) ?? k.instant ?? k.prev) : undefined
    const media = pic ? this.media(pic, i) : null
    if (media) return { ...i, media: [media] }
    // Never what needs the person now: an alert shows at once, its picture follows. Nor a post whose cover could not
    // be drawn: it shows as before.
    if (this.ready !== true || i.kind === 'alert' || now - i.at > HOLD_FRESH_MS || (k && this.failed.has(`${i.id}:${k.key}`))) return i
    const met = this.met.get(i.id) ?? now
    this.met.set(i.id, met)
    if (now - met >= HOLD_MS) return i
    // Whatever becomes of the drawing, the post shows when the hold ends.
    if (!this.holding.has(i.id)) {
      this.holding.add(i.id)
      this.later(() => {
        this.holding.delete(i.id)
        if (!this.s.posts[i.id]?.instant && !this.s.posts[i.id]?.better) this.d.changed()
      }, HOLD_MS - (now - met) + 20)
    }
    return null
  }

  /** How a post's picture was made (the proof run and the tests read it). */
  pictureOf(id: string): Pic | undefined {
    const k = this.s.posts[id]
    return k?.better ?? k?.instant
  }

  /** Where a post stands: its instant cover drawn, its better picture made, the better one tried for its content. */
  status(id: string): { key: string; instant: boolean; better?: Made; tried: boolean } | undefined {
    const k = this.s.posts[id]
    return k ? { key: k.key, instant: !!k.instant, ...(k.better ? { better: k.better.made } : {}), tried: !!k.tried } : undefined
  }

  /** A file's entry on the shelf: registered once, then looked up (a read of the stream never writes the shelf). */
  private entry(file: string): ShelfEntry | null {
    // The shelf names an entry by its real path: after a restart it is found there, not registered a second time.
    let id = this.onShelf.get(file)
    if (!id) {
      try { id = sha(fs.realpathSync(file)).slice(0, 16) } catch { return null }
    }
    const known = this.d.shelf.get(id)
    if (known) {
      this.onShelf.set(file, known.id)
      return known
    }
    try {
      const e = this.d.shelf.add(file, undefined, undefined, true)
      this.onShelf.set(file, e.id)
      return e
    } catch {
      return null
    }
  }
  private onShelf = new Map<string, string>()

  private media(p: Pic, i: ForYouItem): ForYouMedia | null {
    const e = this.entry(p.file)
    if (!e) return null
    const dark = p.dark ? this.entry(p.dark) : null
    const v = this.d.shelf.view(e)
    // A drawn cover says what it drew; a page or a diagram is named by the post's own line, as the reader sees it.
    const alt = p.made === 'cover' ? coverAlt(p) : (p.made === 'page' && collapse(i.link?.label)) || headlineOf(i).slice(0, 160)
    return { ...v, made: p.made, ...(p.made === 'cover' ? { mockup: 'cover' as const } : {}), ...(alt ? { alt } : {}), ...(dark ? { dark: this.d.shelf.view(dark).url } : {}), ...(p.made === 'page' && p.page ? { page: p.page } : {}) }
  }

  private remove(p: Pic) {
    const ids: string[] = []
    for (const f of [p.file, p.dark]) {
      if (!f) continue
      // The shelf names an entry by its real path.
      let real = f
      try { real = fs.realpathSync(f) } catch { /* already gone */ }
      ids.push(this.onShelf.get(f) ?? sha(real).slice(0, 16))
      this.onShelf.delete(f)
      fs.rmSync(f, { force: true })
    }
    this.d.shelf.drop(ids)
  }

  /** Posts that left the stream a while ago lose their pictures; so does anything past the cap. */
  private prune(now: number): boolean {
    let cut = false
    const keep = new Set([...this.list, ...this.older].map((i) => i.id))
    const all = Object.entries(this.s.posts)
    const over = all.length > COVER_REACH * 3 ? new Set(all.sort((a, b) => b[1].at - a[1].at).slice(COVER_REACH * 3).map(([id]) => id)) : new Set<string>()
    for (const [id, k] of all) {
      if (keep.has(id) || (now - k.last < KEEP_GONE_MS && !over.has(id))) continue
      for (const p of [k.better, k.instant, k.prev]) if (p) this.remove(p)
      delete this.s.posts[id]
      this.met.delete(id)
      cut = true
    }
    for (const [name, f] of this.failed) if (now - f.at > KEEP_GONE_MS) this.failed.delete(name)
    const hour = now - 3600_000
    if (this.s.calls.some((t) => t < hour)) { this.s.calls = this.s.calls.filter((t) => t >= hour); cut = true }
    if (this.s.pages.some((t) => t < hour)) { this.s.pages = this.s.pages.filter((t) => t >= hour); cut = true }
    return cut
  }

  // -------------------------------------------------------------- the work

  private kick() {
    if (this.timer) return
    this.timer = true
    this.later(() => {
      this.timer = false
      void this.instantLane()
      void this.betterLane()
    }, 30)
  }

  /** A renderer on this machine? Asked once; while there is none, once an hour, and said once in the log. */
  private able(): Promise<boolean> {
    const now = this.now()
    if (this.ready === true || (this.ready === false && now - this.asked < 3600_000)) return Promise.resolve(this.ready)
    // Both lanes ask at the first read: one probe.
    this.asking ??= (async () => {
      this.asked = now
      const a = await this.d.able().catch((e: unknown) => ({ ok: false, why: (e as Error).message }))
      this.ready = a.ok
      if (!a.ok && !this.told) {
        this.told = true
        this.log(`no picture renderer on this machine (${a.why ?? 'no headless browser'}): posts show as before, without a picture of weevils' own`)
      }
      this.asking = null
      return a.ok
    })()
    return this.asking
  }

  private async instantLane(): Promise<void> {
    if (this.drawing) return
    this.drawing = true
    let again = false
    try {
      again = (await this.able()) && (await this.instants())
    } catch (e) {
      this.log(`stopped on an error: ${(e as Error).message}`)
    } finally {
      this.drawing = false
    }
    if (again) this.kick()
  }

  private async betterLane(): Promise<void> {
    if (this.thinking) return
    this.thinking = true
    let again = false
    try {
      again = (await this.able()) && (await this.better())
    } catch (e) {
      this.log(`stopped on an error: ${(e as Error).message}`)
    } finally {
      this.thinking = false
    }
    if (again) this.kick()
  }

  private fileOf(id: string, key: string, tail: string) {
    return path.join(this.d.dir, `${id.replace(/[^\w-]+/g, '-').slice(0, 60)}.${key}.${tail}`)
  }

  /** The scene and composition of the post right above and right below in the stream, when weevils drew them. */
  private neighbours(id: string): { scene?: string; v?: number }[] {
    const at = this.list.findIndex((i) => i.id === id)
    if (at < 0) return []
    return [this.list[at - 1], this.list[at + 1]].filter(Boolean).map((n) => {
      const p = this.pictureOf(n.id)
      return p?.made === 'cover' ? { scene: p.scene, v: p.v } : {}
    })
  }

  /** The same scene twice in a row takes its second composition. */
  private apart(id: string, spec: CoverSpec): CoverSpec {
    return this.neighbours(id).some((n) => n.scene === spec.scene && n.v === spec.v) ? { ...spec, v: spec.v ? 0 : 1 } : spec
  }

  /** A draw that failed: counted for its post and content, and said in the log once per cause. */
  private drawFailed(id: string, key: string, why: string | undefined) {
    const name = `${id}:${key}`
    this.failed.set(name, { n: (this.failed.get(name)?.n ?? 0) + 1, at: this.now() })
    const cause = (why || 'no result').slice(0, 160)
    if (this.causes.has(cause) || this.causes.size >= 20) return
    this.causes.add(cause)
    this.log(`a cover could not be drawn (${cause}): the post shows without it, drawn again in a few minutes`)
  }

  /** A cover that failed is drawn again after a while, a few times at most: never in a loop, never given up at once. */
  private mayDraw(id: string, key: string, now: number): boolean {
    const f = this.failed.get(`${id}:${key}`)
    return !f || (f.n < DRAW_TRIES && now - f.at >= RETRY_MS)
  }

  /** Instant covers for every post that has no picture for its content yet: one child, one browser. */
  private async instants(): Promise<boolean> {
    const now = this.now()
    const due = [...this.list, ...this.older].filter((i) => {
      const k = this.s.posts[i.id]
      return k && sameContent(k, contentKey(i)) && !k.instant && !k.better && this.mayDraw(i.id, k.key, now)
    }).slice(0, BATCH)
    this.older = this.older.filter((i) => !due.includes(i) && !this.s.posts[i.id]?.instant)
    if (!due.length) return false
    const slots = this.d.slots()
    const jobs: (CoverJob & { kind: 'cover' })[] = []
    const made: { i: ForYouItem; spec: CoverSpec; key: string }[] = []
    for (const i of due) {
      const k = this.s.posts[i.id]
      // What the item is, known without reading it: it asks (choices still open), it was cut. Choices all answered ask nothing.
      const answered = !!i.decisions?.length && i.decisions.every((d) => !!d.answer)
      const asks = !answered && (i.tone === 'question' || !!i.actions?.length || !!i.decisions?.length)
      let spec = fallbackSpec({ id: i.id, kind: i.kind, tone: i.tone === 'question' ? (asks ? 'question' : 'neutral') : i.tone, title: headlineOf(i), text: `${collapse(i.title)} ${collapse(i.text)}`, asks }, lookOf(i, slots))
      // Against the ones already decided in this batch too.
      const before = made[made.length - 1]
      if (before && this.list.indexOf(before.i) === this.list.indexOf(i) - 1 && before.spec.scene === spec.scene && before.spec.v === spec.v) spec = { ...spec, v: spec.v ? 0 : 1 }
      else spec = this.apart(i.id, spec)
      made.push({ i, spec, key: k.key })
      jobs.push({ kind: 'cover', spec, out: this.fileOf(i.id, k.key, 'i.cover.png'), dark: this.fileOf(i.id, k.key, 'i.cover.dark.png') })
    }
    let results: DrawResult[] = []
    let broke = ''
    try { results = await this.d.draw(jobs, DRAW_TIMEOUT_MS) } catch (e) { broke = (e as Error).message }
    let any = false, ended = false, moved = false
    made.forEach(({ i, spec, key }, n) => {
      const r = results[n], k = this.s.posts[i.id], job = jobs[n]
      const ok = !!r?.ok && fs.existsSync(job.out)
      this.d.onEvent?.({ type: 'instant', id: i.id, scene: spec.scene, ms: r?.ms ?? 0, ok, ...(ok ? { file: job.out } : {}) })
      if (!ok) {
        // Not drawn: the post shows as before (its hold ends here), and its cover is tried again later.
        this.drawFailed(i.id, key, r?.why ?? broke)
        ended = true
      }
      // The words changed while it was drawn: this picture is of the old ones, and the new ones get their own.
      if (!k || k.key !== key) {
        if (ok) for (const f of [job.out, job.dark]) fs.rmSync(f, { force: true })
        moved = true
        return
      }
      if (!ok) return
      k.instant = { made: 'cover', file: job.out, dark: fs.existsSync(job.dark) ? job.dark : undefined, scene: spec.scene, v: spec.v, params: spec.params }
      this.failed.delete(`${i.id}:${key}`)
      // The picture of the words before leaves, unless it is a better one still standing in.
      if (k.prev && !this.bridging(k, this.now())) { this.remove(k.prev); delete k.prev; delete k.bridge }
      any = true
    })
    // Nothing of a whole batch came out: the renderer itself may be gone (a browser replaced by an update, a full
    // disk). It is asked about again, and nothing is held meanwhile.
    if (!any && made.length && made.every((_m, n) => !results[n]?.ok)) this.ready = null
    this.save()
    if (any || ended) this.d.changed()
    // More may be due: the next batch, or the new words of a post that changed meanwhile.
    return any || moved
  }

  /** Whether a page may still be this post's picture: the post is fresh, or the page has not changed since the post
   *  was written (a report that lives on says something else a day later). */
  private pageFresh(i: ForYouItem, target: { own: boolean; changedAt?: number }, now: number): boolean {
    if (now - i.at <= PAGE_FRESH_MS) return true
    return target.own && target.changedAt !== undefined && target.changedAt <= i.at + 10 * 60_000
  }

  /** One better picture: the newest post that has none and was not tried, while someone looks. */
  private async better(): Promise<boolean> {
    if (!this.d.wanted()) return false
    const shown = this.d.shown ? new Set(this.d.shown(this.stream).map((i) => i.id)) : null
    const now = this.now()
    const budget = !!this.d.model && this.hourly > 0 && now >= this.modelOffUntil && this.s.calls.filter((t) => now - t < 3600_000).length < this.hourly
    const pages = this.s.pages.filter((t) => now - t < 3600_000).length < PAGE_HOURLY
    let soon = Infinity
    const next = this.list.find((i) => {
      const k = this.s.posts[i.id]
      if (!k || k.better || k.tried || !sameContent(k, contentKey(i)) || (shown && !shown.has(i.id))) return false
      // Its words may still be rewritten: it waits (the instant cover shows meanwhile).
      const wait = (k.since ?? 0) + SETTLE_MS - now
      if (wait > 0) { soon = Math.min(soon, wait); return false }
      // Nothing to try without a model call left, unless the post has an address to look at.
      return budget || (pages && !k.paged && addressesOf(i).length > 0)
    })
    if (!next) {
      // Nothing is read again by itself when a post settles: the work comes back for it.
      if (soon < Infinity && !this.settling) {
        this.settling = true
        this.later(() => { this.settling = false; this.kick() }, soon + 50)
      }
      return false
    }
    const k = this.s.posts[next.id], key = k.key
    const done = (pic: Pic | null, tried: boolean) => {
      const cur = this.s.posts[next.id]
      if (!cur || cur.key !== key) { if (pic) this.remove(pic); return }
      if (tried) cur.tried = true
      if (pic) {
        cur.better = pic
        // The instant cover gave its place: its files go.
        if (cur.instant) { this.remove(cur.instant); delete cur.instant }
      }
      // The better picture of the words before stood in until now.
      if ((pic || tried) && cur.prev && cur.bridge) {
        if (pic || cur.instant) { this.remove(cur.prev); delete cur.prev }
        delete cur.bridge
      }
      this.save()
      if (pic || tried) this.d.changed()
    }

    // (a) a page to look at: once per content, a restart included.
    if (!k.paged && pages) {
      k.paged = true
      this.save()
      const own = this.d.own?.() ?? null
      for (const address of addressesOf(next)) {
        const target = await captureTarget(address, own, this.d.lookup, this.d.ownPage).catch(() => null)
        if (!target || !this.pageFresh(next, target, now)) continue
        // One page is one post's picture: a job that links the same page run after run does not fill the stream with it.
        if (Object.entries(this.s.posts).some(([id, o]) => id !== next.id && o.better?.made === 'page' && o.better.src === target.url)) continue
        const out = this.fileOf(next.id, key, 'page.png'), dark = this.fileOf(next.id, key, 'page.dark.png')
        // weevils' own origin is let out of the capture browser for one of its own pages only: a public page that
        // redirects or reaches for 127.0.0.1 is refused like any private address.
        const job: CoverJob = { kind: 'page', url: target.url, out, dark, own: target.own && own ? [own.origin] : [], ...(target.own && own ? { cookie: own.token() } : {}), ...(this.d.lang ? { lang: this.d.lang() } : {}) }
        this.s.pages.push(now)
        const [r] = await this.d.draw([job], PAGE_TIMEOUT_MS).catch((): DrawResult[] => [])
        const ok = !!r?.ok && fs.existsSync(out)
        this.d.onEvent?.({ type: 'better', id: next.id, made: 'page', ms: r?.ms ?? 0, ok, ...(r?.why ? { why: r.why } : {}), ...(ok ? { file: out } : {}) })
        if (ok) {
          done({ made: 'page', file: out, dark: fs.existsSync(dark) ? dark : undefined, src: target.url, page: address }, true)
          return true
        }
      }
      this.save()
    }
    if (!budget) return true

    // (b) one model call: a scene always, a diagram when the post reads as a flow.
    this.s.calls.push(now)
    this.save()
    const t0 = Date.now()
    const project = next.projectId ? this.d.projectName?.(next.projectId) : undefined
    let raw = ''
    let why = ''
    try { raw = await this.d.model!(coverPrompt(next, project), MODEL_TIMEOUT_MS, COVER_SCHEMA) } catch (e) { why = (e as Error).message }
    this.d.onEvent?.({ type: 'model', id: next.id, ms: Date.now() - t0, ok: !!raw })
    if (!raw.trim()) {
      // No answer (a usage limit, no network, no engine free): the post is not « tried », the hour's budget is not
      // spent on it, and nothing is asked for a while, longer each time. One post that keeps failing is left alone.
      const at = this.s.calls.lastIndexOf(now)
      if (at >= 0) this.s.calls.splice(at, 1)
      this.modelFails++
      this.modelOffUntil = this.now() + Math.min(3600_000, MODEL_BACKOFF_MS * 2 ** (this.modelFails - 1))
      const cur = this.s.posts[next.id]
      if (cur && cur.key === key) {
        cur.asks = (cur.asks ?? 0) + 1
        if (cur.asks >= ASK_TRIES) return (done(null, true), true)
      }
      this.save()
      if (this.modelFails === 1) this.log(`the model did not answer for a post (${why || 'an empty answer'}): asked again in a few minutes`)
      this.later(() => this.kick(), this.modelOffUntil - this.now() + 50)
      return true
    }
    this.modelFails = 0
    const look = lookOf(next, this.d.slots())
    const answer = readAnswer(raw, next, look, project)
    if (answer.diagram) {
      const out = this.fileOf(next.id, key, 'diagram.png')
      const [r] = await this.d.draw([{ kind: 'diagram', source: answer.diagram, out, ...(this.d.lang ? { lang: this.d.lang() } : {}) }], DRAW_TIMEOUT_MS).catch((): DrawResult[] => [])
      const ok = !!r?.ok && fs.existsSync(out)
      this.d.onEvent?.({ type: 'better', id: next.id, made: 'diagram', ms: r?.ms ?? 0, ok, ...(r?.why ? { why: r.why } : {}), ...(ok ? { file: out } : {}) })
      if (ok) {
        done({ made: 'diagram', file: out }, true)
        return true
      }
    }
    if (answer.spec) {
      const spec = this.apart(next.id, answer.spec)
      const out = this.fileOf(next.id, key, 'cover.png'), dark = this.fileOf(next.id, key, 'cover.dark.png')
      const [r] = await this.d.draw([{ kind: 'cover', spec, out, dark }], DRAW_TIMEOUT_MS).catch((): DrawResult[] => [])
      const ok = !!r?.ok && fs.existsSync(out)
      this.d.onEvent?.({ type: 'better', id: next.id, made: 'cover', scene: spec.scene, ms: r?.ms ?? 0, ok, ...(r?.why ? { why: r.why } : {}), ...(ok ? { file: out } : {}) })
      if (ok) {
        done({ made: 'cover', file: out, dark: fs.existsSync(dark) ? dark : undefined, scene: spec.scene, v: spec.v, params: spec.params }, true)
        return true
      }
    }
    // The model answered and nothing better came of it: the instant cover simply stays, and this content is not
    // asked about again.
    done(null, true)
    return true
  }

  /** For the tests and the proof run: resolves once nothing is left to do right now. */
  async idle(): Promise<void> {
    for (let n = 0; n < 4000; n++) {
      if (!this.drawing && !this.thinking && !this.timer) return
      await new Promise((r) => setTimeout(r, 5))
    }
  }
}

// ---------------------------------------------------------------- the child that draws

const COVER_SCRIPT = path.join(import.meta.dirname, 'cover.mjs')
const children = new Set<ChildProcess>()
let exitHook = false

function run(args: string[], timeoutMs: number): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    // Niced: a picture never competes with the person's agents for the processor.
    const nice = process.platform !== 'win32'
    let c: ChildProcess
    try {
      c = nice ? spawn('nice', ['-n', '10', process.execPath, COVER_SCRIPT, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }) : spawn(process.execPath, [COVER_SCRIPT, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) {
      return resolve({ code: -1, out: '', err: (e as Error).message })
    }
    children.add(c)
    if (!exitHook) {
      exitHook = true
      process.once('exit', () => { for (const k of children) try { k.kill('SIGKILL') } catch { /* gone */ } })
    }
    let out = '', err = ''
    c.stdout?.on('data', (b: Buffer) => { out += b.toString() })
    c.stderr?.on('data', (b: Buffer) => { err = (err + b.toString()).slice(-2000) })
    const t = setTimeout(() => { try { c.kill('SIGKILL') } catch { /* gone */ } }, timeoutMs)
    const end = (code: number | null) => { clearTimeout(t); children.delete(c); resolve({ code, out, err }) }
    c.on('error', (e) => { err += e.message; end(-1) })
    c.on('close', (code) => end(code))
  })
}

/** The real renderer: server/cover.mjs in a child, the jobs handed over in a private file (it may carry a sign-in). */
export function childDraw(dir: string): Draw {
  return async (jobs, timeoutMs) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = path.join(dir, `.jobs-${process.pid}-${crypto.randomBytes(4).toString('hex')}.json`)
    fs.writeFileSync(file, JSON.stringify({ jobs }), { mode: 0o600 })
    try {
      const r = await run(['--batch', file], timeoutMs)
      const results: DrawResult[] = jobs.map(() => ({ ok: false, ms: 0, why: r.code === 0 ? 'no result' : (r.err.trim().split('\n').pop() || 'the renderer stopped') }))
      for (const line of r.out.split('\n')) {
        try {
          const o = JSON.parse(line) as { i: number; ok: boolean; ms: number; why?: string }
          if (Number.isInteger(o.i) && results[o.i]) results[o.i] = { ok: !!o.ok, ms: Number(o.ms) || 0, ...(o.why ? { why: o.why } : {}) }
        } catch { /* not a result line */ }
      }
      return results
    } finally {
      fs.rmSync(file, { force: true })
    }
  }
}

/** Can a headless browser be started here? (server/cover.mjs --probe.) */
export async function childAble(): Promise<{ ok: boolean; why?: string }> {
  const r = await run(['--probe'], 45_000)
  return r.code === 0 ? { ok: true } : { ok: false, why: r.err.trim().split('\n').pop()?.replace(/^weevils cover:\s*/, '') || 'no headless browser' }
}
