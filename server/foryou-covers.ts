// « No For you post without a picture » (docs/foryou.md « A picture on every post »). A post that is not a talk and
// came with no picture of its own gets one made by weevils, in this order:
//   at once   the instant cover: a scene drawn from the post alone, no model (server/cover-scenes.mjs fallbackSpec).
//             The post is held back only for the time to draw it, a few seconds at most, then shows as before.
//   later     the better picture, one post at a time, only while someone looks at For you, newest first:
//             page    — the post links somewhere a browser can open: a phone-sized screenshot (guarded addresses);
//             diagram — backend work that reads as a flow, written by a strong model, drawn by server/diagram.mjs;
//             cover   — a scene from the catalogue, chosen by the same model call, held to what the post says.
// Every picture is a real entry of the feed's media shelf (ForYouMedia.made), kept per post and content (a report
// that changes gets a new picture), in <data>/foryou-covers, pruned with its post. A restart draws nothing again and
// spends no second model call for the same content. No renderer on this machine: nothing is held, posts show as
// before, one line in the log says why. weevilsd never loads a browser: drawing runs in a child (server/cover.mjs),
// one at a time, niced, with a timeout, killed when weevilsd exits.

import { spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ForYouItem, ForYouMedia } from '../shared/foryou.ts'
import { slotHue } from '../shared/color-slots.ts'
import { pageLink } from '../shared/pages.ts'
import { detectLang } from '../shared/detect-lang.ts'
import type { MediaShelf, ShelfEntry } from './foryou-media.ts'
// @ts-expect-error plain JS, no types
import * as scenesJs from './cover-scenes.mjs'
// @ts-expect-error plain JS, no types
import * as addressJs from './cover-address.mjs'
// @ts-expect-error plain JS, no types
import * as diagramJs from './diagram.mjs'

// The plain-JS modules the drawing child shares with weevilsd (it runs them without a type step), typed here.
const SCENES = scenesJs.SCENES as Record<string, { about: string; params: Record<string, string>; counts?: string[] }>
const SCENE_NAMES = scenesJs.SCENE_NAMES as string[]
const fallbackSpec = scenesJs.fallbackSpec as (post: { id: string; kind: string; tone: string; title: string; text: string; asks: boolean }, look: { hue: number | string; print: string }) => CoverSpec
const groundSpec = scenesJs.groundSpec as (raw: unknown, text: string) => CoverSpec | null
const allowedAddress = addressJs.allowedAddress as (url: string, o?: { own?: string[]; lookup?: (host: string) => Promise<string[]> }) => Promise<{ ok: boolean; own?: boolean; why?: string }>
const MAX_NODES = diagramJs.MAX_NODES as number
const parseDiagram = diagramJs.parseDiagram as (src: string) => { nodes: unknown[]; edges: unknown[] }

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
const DRAW_TIMEOUT_MS = 60_000
const PAGE_TIMEOUT_MS = 50_000
const MODEL_TIMEOUT_MS = 90_000
const BODY_LINES = 1200

export type Made = NonNullable<ForYouMedia['made']>

/** One picture to draw (server/cover.mjs reads the same shape). */
export type CoverJob =
  | { kind: 'cover'; spec: CoverSpec; out: string; dark: string }
  | { kind: 'diagram'; source: string; out: string; lang?: string }
  | { kind: 'page'; url: string; out: string; own: string[]; cookie?: string; lang?: string }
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
  shelf: Pick<MediaShelf, 'add' | 'get' | 'view' | 'drop'>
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
  /** Which of these items the app's stream really shows (src/ui/foryou-format.ts streamOf): only those are worth a
   *  model call. Default: all. */
  shown?: (items: ForYouItem[]) => ForYouItem[]
  own?: () => OwnSite | null
  /** Host → its addresses, for the address guard (default: the system's resolver). */
  lookup?: (host: string) => Promise<string[]>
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
  /** The light file (the only one for a page or a diagram). */
  file: string
  dark?: string
  alt: string
  scene?: string
  v?: number
  /** A page: the address that was photographed (one page is one post's picture, never two posts' at once). */
  src?: string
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
  instant?: Pic
  better?: Pic
  /** The better picture was tried for this content (a page looked at, a model call spent): never tried again. */
  tried?: boolean
  /** The picture of the content before, shown for the seconds the new instant cover takes. */
  prev?: Pic
}

interface State { posts: Record<string, Kept>; calls: number[] }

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

/** One answer for both drawn pictures: a scene always (what is drawn when the diagram cannot be), a diagram sometimes. */
export const COVER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['scene', 'params', 'alt'],
  properties: {
    scene: { type: 'string', enum: SCENE_NAMES },
    params: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(PARAM_NAMES.map((k) => [k, k === 'values' || k === 'files' ? { type: 'array', items: { type: k === 'values' ? 'number' : 'string' }, maxItems: 6 } : { type: ['string', 'number', 'boolean'] }])),
    },
    alt: { type: 'string', maxLength: 160 },
    diagram: { type: 'string', maxLength: 1600 },
  },
}

/** What the model reads (English: model context, never shown). */
export function coverPrompt(i: ForYouItem, project: string | undefined): string {
  const scenes = SCENE_NAMES.map((n) => {
    const params = Object.entries(SCENES[n].params).map(([k, v]) => `${k}: ${v}`).join('; ')
    return `- ${n}: ${SCENES[n].about}${params ? ` (${params})` : ''}`
  }).join('\n')
  // The alt is read with the post: in the language the post is written in.
  const language = (detectLang(wordsOf(i)) ?? 'en') === 'fr' ? 'French' : 'English'
  // i18n-ignore-next-line: model context, never shown
  return `You choose the picture of one post in a feed that tells a person what their AI agents did. The picture is small, read at a glance on a phone, next to the post's own words. It must show what THIS post is about, and nothing the post does not say.

Answer with JSON only.

1. "scene": the one scene of this catalogue that fits best, with its "params". Pick by what the post is mainly about (its first sentence, its outcome), not by a detail. "subject" only when nothing else fits.
${scenes}

Rules for params: give a parameter only when the post supports it. A count (how many checks, mails, machines, things found) only when the post states that number; otherwise leave it out. Words ("words") only copied letter for letter from the post. Never an outcome the post does not claim (do not say something passed, was found, was fixed or ran unless the post says so).

2. "alt": one plain sentence in ${language}, saying what the picture shows (for someone who cannot see it). No technical words.

3. "diagram": leave it out, except for the rare post that is backend work and itself reads as a flow: it names at least three parts (a server, an API, a store of data, a sync, a security check, an automation) and says what goes from one to another. Most posts are not: a fix, a result, a status, a list of things done, an interface, a text, a mail, an idea are never a diagram. When in doubt, no diagram. Only then, also write a small mermaid flowchart, 3 to ${MAX_NODES} parts, using only parts and links the post states:
flowchart TD
  a[Phone]:::phone --> b[weevils server]:::server
  b ==> c[New store]:::data:::new
Each part has a short plain label (28 characters at most, no file names, no ids) and one kind among :::phone :::machine :::server :::agent :::repo :::automation :::data :::cloud :::person :::page :::lock :::notify. Mark what the post says is new or changed with :::new and its flow with ==>. A link label is 3 words at most.

The post:
project: ${project ?? '(none)'}
kind: ${i.kind}${i.tone === 'question' ? ' (it asks the person something)' : i.tone === 'alert' ? ' (it was cut mid-work)' : ''}
title: ${collapse(i.title) || '(none)'}
text: ${collapse(i.lead) ? `${collapse(i.lead)} — ` : ''}${collapse(i.text)}
${i.body ? `first lines of the full report:\n${String(i.body).slice(0, BODY_LINES)}` : ''}`
}

/** The model's answer, read: a scene held to the post's words (null: not one), and a diagram that parses (else none). */
export function readAnswer(raw: string, i: ForYouItem, look: { hue: number | string; print: string }): { spec: CoverSpec | null; diagram?: string } {
  let o: Record<string, unknown> | null = null
  try {
    const m = /\{[\s\S]*\}/.exec(raw)
    o = m ? JSON.parse(m[0]) : null
  } catch { o = null }
  if (!o || typeof o !== 'object') return { spec: null }
  const own = headlineOf(i).slice(0, 160)
  const alt = collapse(typeof o.alt === 'string' ? o.alt : '').slice(0, 160) || own
  let spec = typeof o.scene === 'string' && SCENE_NAMES.includes(o.scene)
    ? groundSpec({ scene: o.scene, params: o.params, alt, ...look, shift: [-26, 0, 26][hash(i.id) % 3], v: hash(`${i.id}v`) % 2 }, wordsOf(i))
    : null
  // A count the model gave and the post does not state was not drawn: its sentence may still say it. The post's own
  // line then names the picture.
  const given = o.params && typeof o.params === 'object' ? (o.params as Record<string, unknown>) : {}
  if (spec && (SCENES[spec.scene].counts ?? []).some((k) => given[k] !== undefined && given[k] !== null && JSON.stringify(spec!.params[k]) !== JSON.stringify(given[k]))) spec = { ...spec, alt: own }
  let diagram: string | undefined
  if (typeof o.diagram === 'string' && /^\s*(?:flowchart|graph)\b/i.test(o.diagram)) {
    try {
      const d = parseDiagram(o.diagram)
      if (d.nodes.length >= 3 && d.edges.length >= 2) diagram = o.diagram
    } catch { /* not the subset the renderer draws: the scene */ }
  }
  return { spec, ...(diagram ? { diagram } : {}) }
}

// ---------------------------------------------------------------- addresses a post links to

/** The addresses of a post a browser could open, best first: its link, then the ones in its title and text. */
export function addressesOf(i: ForYouItem): string[] {
  const out: string[] = []
  const add = (u: string | undefined) => { if (u && !out.includes(u)) out.push(u) }
  add(i.link?.url)
  // Its shown words only: the full report behind a post lists its sources, which are not what the post shows.
  for (const m of [i.title, i.text].filter(Boolean).join('\n').matchAll(/https?:\/\/[^\s<>"')\]]+/g)) add(m[0].replace(/[.,;:!?]+$/, ''))
  return out.slice(0, 3)
}

/**
 * Where the capture really goes for an address, or null when it must not be opened. One of weevils' own pages
 * (/p/<kind>/<slug> on a host that is this weevils) is opened on this machine, signed in; the app itself is never a
 * post's picture. Anything else must be a public http(s) address (server/cover-address.mjs).
 */
export async function captureTarget(url: string, own: OwnSite | null, lookup?: (host: string) => Promise<string[]>): Promise<{ url: string; own: boolean } | null> {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (own && (own.hosts.includes(u.host.toLowerCase()) || u.origin === own.origin)) {
    const page = pageLink(u.pathname, [])
    return page ? { url: own.origin + page.path, own: true } : null
  }
  const a = await allowedAddress(url, lookup ? { lookup } : {})
  return a.ok ? { url: u.href, own: false } : null
}

// ---------------------------------------------------------------- the pipeline

export class Covers {
  private d: CoversDeps
  private s: State
  private file: string
  private now: () => number
  private later: (fn: () => void, ms: number) => void
  /** null: not asked yet. */
  private ready: boolean | null = null
  private asked = 0
  private told = false
  /** Drawing or thinking for one thing at a time. */
  private busy = false
  /** The posts of the last read, newest first (the work's order). */
  private list: ForYouItem[] = []
  /** First time a post was met without any picture: what the hold counts from. */
  private met = new Map<string, number>()
  private holding = new Set<string>()
  private timer = false
  /** Everything the stream holds, pictures of their own included: what « shown » is judged on. */
  private stream: ForYouItem[] = []

  constructor(deps: CoversDeps) {
    this.d = deps
    this.file = path.join(deps.dir, 'covers.json')
    this.now = deps.now ?? Date.now
    this.later = deps.later ?? ((fn, ms) => void setTimeout(fn, ms).unref?.())
    this.s = { posts: {}, calls: [] }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<State>
      if (raw.posts && typeof raw.posts === 'object') this.s.posts = raw.posts
      if (Array.isArray(raw.calls)) this.s.calls = raw.calls.filter((t) => typeof t === 'number')
    } catch { /* no index yet */ }
    // A picture whose file is gone was never made: it is drawn (and, for the better one, tried) again.
    for (const k of Object.values(this.s.posts)) {
      for (const slot of ['instant', 'better', 'prev'] as const) if (k[slot] && !fs.existsSync(k[slot]!.file)) delete k[slot]
      if (k.tried && !k.better && !k.instant) delete k.tried
    }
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

  // -------------------------------------------------------------- what the stream asks

  /**
   * The posts the stream holds right now (as they are, before any picture of ours). Notes which ones need a picture,
   * forgets the pictures of posts long gone, and starts the drawing. Cheap when nothing is new: called at every read.
   */
  see(items: ForYouItem[]): void {
    const now = this.now()
    const need = items.filter(needsPicture).sort((a, b) => b.at - a.at)
    this.stream = items
    this.list = need.slice(0, COVER_REACH)
    let dirty = false
    for (const i of this.list) {
      const key = contentKey(i)
      const k = this.s.posts[i.id]
      if (!k) { this.s.posts[i.id] = { key, at: i.at, last: now }; dirty = true; continue }
      k.last = now
      k.at = i.at
      if (!sameContent(k, key)) {
        // New content: the old picture bridges the seconds until the new instant cover. The key it leaves is kept:
        // two readers in two languages make a post's words go back and forth, never its picture.
        const prev = k.better ?? k.instant ?? k.prev
        for (const p of [k.better, k.instant, k.prev]) if (p && p !== prev) this.remove(p)
        this.s.posts[i.id] = { key, also: [k.key, ...(k.also ?? [])].slice(0, 3), at: i.at, last: now, ...(prev ? { prev } : {}) }
        dirty = true
      }
    }
    if (this.prune(now)) dirty = true
    if (dirty) this.save()
    this.kick()
  }

  /** Further down the history (GET /api/foryou/older): these get their instant cover too, never a model call. */
  seeOlder(items: ForYouItem[]): void {
    const now = this.now()
    let added = false
    for (const i of items.filter(needsPicture)) {
      const key = contentKey(i)
      const k = this.s.posts[i.id]
      if (k && sameContent(k, key)) { k.last = now; continue }
      if (!k) this.s.posts[i.id] = { key, at: i.at, last: now }
      if (!this.older.some((o) => o.id === i.id)) this.older.push(i)
      added = true
    }
    if (added) { this.save(); this.kick() }
  }
  private older: ForYouItem[] = []

  /**
   * The item as the app gets it: with its picture when it has one; null when it just arrived and its instant cover is
   * being drawn (held back, HOLD_MS at most); untouched otherwise.
   */
  dress(i: ForYouItem): ForYouItem | null {
    if (!needsPicture(i)) return i
    const k = this.s.posts[i.id]
    const pic = k?.better ?? k?.instant ?? k?.prev
    const media = pic ? this.media(pic) : null
    if (media) return { ...i, media: [media] }
    const now = this.now()
    // Never what needs the person now: an alert shows at once, its picture follows.
    if (this.ready !== true || i.kind === 'alert' || now - i.at > HOLD_FRESH_MS) return i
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

  private media(p: Pic): ForYouMedia | null {
    const e = this.entry(p.file)
    if (!e) return null
    const dark = p.dark ? this.entry(p.dark) : null
    const v = this.d.shelf.view(e)
    return { ...v, made: p.made, ...(p.made === 'cover' ? { mockup: 'cover' as const } : {}), ...(p.alt ? { alt: p.alt } : {}), ...(dark ? { dark: this.d.shelf.view(dark).url } : {}) }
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
    const hour = now - 3600_000
    if (this.s.calls.some((t) => t < hour)) { this.s.calls = this.s.calls.filter((t) => t >= hour); cut = true }
    return cut
  }

  // -------------------------------------------------------------- the work

  private kick() {
    if (this.timer || this.busy) return
    this.timer = true
    this.later(() => { this.timer = false; void this.step() }, 30)
  }

  /** A renderer on this machine? Asked once; while there is none, once an hour, and said once in the log. */
  private async able(): Promise<boolean> {
    const now = this.now()
    if (this.ready === true || (this.ready === false && now - this.asked < 3600_000)) return this.ready
    this.asked = now
    const a = await this.d.able().catch((e: unknown) => ({ ok: false, why: (e as Error).message }))
    this.ready = a.ok
    if (!a.ok && !this.told) {
      this.told = true
      this.log(`no picture renderer on this machine (${a.why ?? 'no headless browser'}): posts show as before, without a picture of weevils' own`)
    }
    return a.ok
  }

  private async step(): Promise<void> {
    if (this.busy) return
    this.busy = true
    let again = false
    try {
      if (!(await this.able())) return
      again = (await this.instants()) || (await this.better())
    } catch (e) {
      this.log(`stopped on an error: ${(e as Error).message}`)
    } finally {
      this.busy = false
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

  /** Instant covers for every post that has no picture for its content yet: one child, one browser. */
  private async instants(): Promise<boolean> {
    const due = [...this.list, ...this.older].filter((i) => {
      const k = this.s.posts[i.id]
      return k && sameContent(k, contentKey(i)) && !k.instant && !k.better && !this.failed.has(`${i.id}:${k.key}`)
    }).slice(0, BATCH)
    this.older = this.older.filter((i) => !due.includes(i) && !this.s.posts[i.id]?.instant)
    if (!due.length) return false
    const slots = this.d.slots()
    const jobs: (CoverJob & { kind: 'cover' })[] = []
    const made: { i: ForYouItem; spec: CoverSpec }[] = []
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
      made.push({ i, spec })
      jobs.push({ kind: 'cover', spec, out: this.fileOf(i.id, k.key, 'i.cover.png'), dark: this.fileOf(i.id, k.key, 'i.cover.dark.png') })
    }
    let results: DrawResult[] = []
    try { results = await this.d.draw(jobs, DRAW_TIMEOUT_MS) } catch (e) { this.log(`drawing failed: ${(e as Error).message}`) }
    let any = false
    made.forEach(({ i, spec }, n) => {
      const r = results[n], k = this.s.posts[i.id], job = jobs[n]
      const ok = !!r?.ok && fs.existsSync(job.out)
      this.d.onEvent?.({ type: 'instant', id: i.id, scene: spec.scene, ms: r?.ms ?? 0, ok, ...(ok ? { file: job.out } : {}) })
      if (!k || !sameContent(k, contentKey(i))) return
      if (!ok) {
        // Not drawn: the post shows as before; this content is not drawn again in a loop.
        this.failed.add(`${i.id}:${k.key}`)
        return
      }
      k.instant = { made: 'cover', file: job.out, dark: fs.existsSync(job.dark) ? job.dark : undefined, alt: spec.alt, scene: spec.scene, v: spec.v }
      if (k.prev) { this.remove(k.prev); delete k.prev }
      any = true
    })
    this.save()
    // A failed draw ends the hold of its post too.
    this.d.changed()
    return any
  }
  private failed = new Set<string>()

  /** One better picture: the newest post that has none and was not tried, while someone looks. */
  private async better(): Promise<boolean> {
    if (!this.d.wanted()) return false
    const shown = this.d.shown ? new Set(this.d.shown(this.stream).map((i) => i.id)) : null
    const now = this.now()
    const budget = this.d.model && this.hourly > 0 && this.s.calls.filter((t) => now - t < 3600_000).length < this.hourly
    const next = this.list.find((i) => {
      const k = this.s.posts[i.id]
      if (!k || k.better || k.tried || !sameContent(k, contentKey(i)) || (shown && !shown.has(i.id))) return false
      // Nothing to try without a model call left, unless the post has an address to look at.
      return budget || (!this.paged.has(`${i.id}:${k.key}`) && addressesOf(i).length > 0)
    })
    if (!next) return false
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
      this.save()
      if (pic) this.d.changed()
    }

    // (a) a page to look at.
    if (!this.paged.has(`${next.id}:${key}`)) {
      this.paged.add(`${next.id}:${key}`)
      const own = this.d.own?.() ?? null
      for (const address of addressesOf(next)) {
        const target = await captureTarget(address, own, this.d.lookup).catch(() => null)
        if (!target) continue
        // One page is one post's picture: a job that links the same page run after run does not fill the stream with it.
        if (Object.entries(this.s.posts).some(([id, o]) => id !== next.id && o.better?.made === 'page' && o.better.src === target.url)) continue
        const out = this.fileOf(next.id, key, 'page.png')
        const job: CoverJob = { kind: 'page', url: target.url, out, own: own ? [own.origin] : [], ...(target.own && own ? { cookie: own.token() } : {}), ...(this.d.lang ? { lang: this.d.lang() } : {}) }
        const [r] = await this.d.draw([job], PAGE_TIMEOUT_MS).catch((): DrawResult[] => [])
        const ok = !!r?.ok && fs.existsSync(out)
        this.d.onEvent?.({ type: 'better', id: next.id, made: 'page', ms: r?.ms ?? 0, ok, ...(r?.why ? { why: r.why } : {}), ...(ok ? { file: out } : {}) })
        if (ok) {
          done({ made: 'page', file: out, src: target.url, alt: collapse(next.link?.label) || headlineOf(next).slice(0, 160) }, true)
          return true
        }
      }
    }
    if (!budget) return true

    // (b) one model call: a scene always, a diagram when the post reads as a flow.
    this.s.calls.push(now)
    this.save()
    const t0 = Date.now()
    let raw = ''
    try { raw = await this.d.model!(coverPrompt(next, next.projectId ? this.d.projectName?.(next.projectId) : undefined), MODEL_TIMEOUT_MS, COVER_SCHEMA) } catch (e) { this.log(`the model did not answer for a post: ${(e as Error).message}`) }
    this.d.onEvent?.({ type: 'model', id: next.id, ms: Date.now() - t0, ok: !!raw })
    const look = lookOf(next, this.d.slots())
    const answer = raw ? readAnswer(raw, next, look) : { spec: null }
    if (answer.diagram) {
      const out = this.fileOf(next.id, key, 'diagram.png')
      const [r] = await this.d.draw([{ kind: 'diagram', source: answer.diagram, out, ...(this.d.lang ? { lang: this.d.lang() } : {}) }], DRAW_TIMEOUT_MS).catch((): DrawResult[] => [])
      const ok = !!r?.ok && fs.existsSync(out)
      this.d.onEvent?.({ type: 'better', id: next.id, made: 'diagram', ms: r?.ms ?? 0, ok, ...(r?.why ? { why: r.why } : {}), ...(ok ? { file: out } : {}) })
      if (ok) {
        // The alt the model wrote describes its scene: a diagram is named by the post's own line.
        done({ made: 'diagram', file: out, alt: headlineOf(next).slice(0, 160) }, true)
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
        done({ made: 'cover', file: out, dark: fs.existsSync(dark) ? dark : undefined, alt: spec.alt, scene: spec.scene, v: spec.v }, true)
        return true
      }
    }
    // Nothing better could be made: the instant cover simply stays, and this content is not asked about again.
    done(null, true)
    return true
  }
  private paged = new Set<string>()

  /** For the tests and the proof run: resolves once nothing is left to do right now. */
  async idle(): Promise<void> {
    for (let n = 0; n < 4000; n++) {
      if (!this.busy && !this.timer) return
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
