// What the person really looks at in For you (docs/foryou.md « 3.6 What the person looks at »). The app sends, from
// the person's own signed-in browser only, what stayed in view and for how long, and what was tapped
// (src/ui/foryou-looks.ts); this keeps it in ONE private file of this machine's data folder, lines of JSON, mode 0600:
// ids and kinds, never a post's words. Bounded: per request, per day, about 60 days and a few megabytes. Never sent
// anywhere: no route reads it back, no page, no prompt, the curator and weevboss's context never see it, and what leaves
// the machine (the weevbook and its vault) carries only its own folders. `weevils looks` reads it here
// (server/foryou-looks-cli.ts). WEEVILS_LOOKS=0 turns it off: nothing is written and the app stops sending.
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { DATA_DIR } from './config.ts'
import W from './i18n/foryou-looks.ts'
import { isLookTarget, LOOK_TARGETS, type LookCard, type LookTap, type LookTarget, type LooksAnswer } from '../shared/foryou-looks.ts'

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: string[]) => Promise<void> | void
type Json = (res: http.ServerResponse, status: number, body: unknown) => void
type ReadBody = (req: http.IncomingMessage) => Promise<any>

export const LOOKS_FILE = 'foryou-looks.jsonl'
/** Per request: a sitting's first batch carries the cards that came on screen (the stream holds 60 at most). */
export const MAX_CARDS = 120
export const MAX_TAPS = 60
/** Per day: a sitting sends a batch every 15 s at most, so this is hours of For you. */
export const DAY_LINES = 2000
export const DAY_BYTES = 1_500_000
/** The file: lines older than this leave, and past MAX_BYTES the oldest go until it is under KEEP_BYTES. */
export const KEEP_MS = 60 * 86_400_000
export const MAX_BYTES = 4_000_000
export const KEEP_BYTES = 3_000_000
/** Time in view counted in one batch, at most (a batch covers 15 s; one sent at the end may cover more). */
const MAX_MS = 3600_000

/** One line of the file: a batch as it was kept, with the time it was written (t). */
export interface LookLine {
  t: number
  s: string
  at: number
  dev: 'phone' | 'desk'
  n: number
  end?: true
  cards: LookCard[]
  taps: LookTap[]
}

export const looksOff = () => process.env.WEEVILS_LOOKS?.trim() === '0'

const ID = /^[^\s\u0000-\u001f\u007f]{1,160}$/
const WORD = /^[a-z][a-z0-9-]{0,31}$/
const id = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v : null)
const word = (v: unknown) => (typeof v === 'string' && WORD.test(v) ? v : undefined)
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0)
/** A moment from the app: within the last day, else now (a device clock that is off never moves a sitting by days). */
const when = (v: unknown, now: number) => (typeof v === 'number' && v > now - 86_400_000 && v <= now + 60_000 ? Math.round(v) : now)

/** What a batch keeps: known fields only, each checked and capped; null when there is nothing to keep. */
export function cleanBatch(b: any, now: number): LookLine | null {
  const s = id(b?.s)
  if (!s || s.length > 40) return null
  const cards: LookCard[] = []
  for (const c of Array.isArray(b?.cards) ? b.cards.slice(0, MAX_CARDS) : []) {
    const cid = id(c?.id)
    if (!cid) continue
    const kind = word(c?.kind) ?? 'unknown'
    const tone = word(c?.tone) ?? 'neutral'
    const format = word(c?.format)
    cards.push({ id: cid, kind, tone, ...(format ? { format } : {}), ...(c?.pic === true ? { pic: true } : {}), rank: int(c?.rank, 999), ms: int(c?.ms, MAX_MS) })
  }
  const taps: LookTap[] = []
  for (const x of Array.isArray(b?.taps) ? b.taps.slice(0, MAX_TAPS) : []) {
    const tid = id(x?.id)
    if (tid && isLookTarget(x?.on)) taps.push({ id: tid, on: x.on, at: when(x?.at, now) })
  }
  const end = b?.end === true
  if (!cards.length && !taps.length && !end) return null
  return { t: now, s, at: when(b?.at, now), dev: b?.dev === 'phone' ? 'phone' : 'desk', n: int(b?.n, 999), ...(end ? { end: true as const } : {}), cards, taps }
}

/** The file, append-only, bounded. Written only by the route below. */
export class Looks {
  readonly file: string
  private day = ''
  private dayLines = 0
  private dayBytes = 0
  private size = -1
  private now: () => number
  constructor(dataDir: string, now: () => number = Date.now) {
    this.file = path.join(dataDir, LOOKS_FILE)
    this.now = now
  }

  /** Keeps one batch; false when nothing was written (nothing to keep, or the day's share is used up). */
  add(body: unknown): boolean {
    const now = this.now()
    const line = cleanBatch(body, now)
    if (!line) return false
    const text = `${JSON.stringify(line)}\n`
    const day = new Date(now).toISOString().slice(0, 10)
    if (day !== this.day) {
      this.day = day
      this.dayLines = this.dayBytes = 0
      this.prune(now)
    }
    if (this.dayLines >= DAY_LINES || this.dayBytes + text.length > DAY_BYTES) return false
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.appendFileSync(this.file, text, { mode: 0o600 })
    this.dayLines++
    this.dayBytes += text.length
    this.size += text.length
    if (this.size > MAX_BYTES) this.prune(now)
    return true
  }

  /** Drops what is older than KEEP_MS, then the oldest lines until the file is under KEEP_BYTES; mode 0600 kept. */
  prune(now = this.now()): void {
    let raw: string
    try {
      raw = fs.readFileSync(this.file, 'utf8')
    } catch {
      this.size = 0
      return
    }
    const lines = raw.split('\n').filter(Boolean)
    let keep = lines.filter((l) => {
      try {
        return (JSON.parse(l) as LookLine).t >= now - KEEP_MS
      } catch {
        return false
      }
    })
    let bytes = keep.reduce((n, l) => n + l.length + 1, 0)
    if (bytes > MAX_BYTES) {
      let i = 0
      while (i < keep.length && bytes > KEEP_BYTES) bytes -= keep[i++].length + 1
      keep = keep.slice(i)
    }
    if (keep.length !== lines.length) {
      const tmp = `${this.file}.tmp`
      fs.writeFileSync(tmp, keep.map((l) => `${l}\n`).join(''), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    }
    try {
      fs.chmodSync(this.file, 0o600)
    } catch {
      /* gone meanwhile */
    }
    this.size = bytes
  }
}

let shared: Looks | null = null
/** This machine's file (DATA_DIR/foryou-looks.jsonl), opened at the first batch. */
const thisMachine = () => (shared ??= new Looks(DATA_DIR))
/** Where this machine keeps it, for `weevils looks`. */
export const thisMachineFile = () => path.join(DATA_DIR, LOOKS_FILE)

/** The lines of the last `days` days (a line that does not read is skipped). */
export function readLooks(file: string, since: number): LookLine[] {
  let raw = ''
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch {
    return []
  }
  const out: LookLine[] = []
  for (const l of raw.split('\n')) {
    if (!l) continue
    try {
      const x = JSON.parse(l) as LookLine
      if (x && typeof x.s === 'string' && x.t >= since && Array.isArray(x.cards) && Array.isArray(x.taps)) out.push(x)
    } catch {
      /* a cut line */
    }
  }
  return out
}

/**
 * POST /api/foryou/looks: only the person's own signed-in browser (person: the same test as « seen », boss-door.ts
 * speaksForUser) leaves a trace. A capture, a script, an agent or another device gets the same quiet answer, and
 * nothing is written; an agent driving the person's own signed-in browser cannot be told from them and counts as them. Off (WEEVILS_LOOKS=0): every caller is told so, and nothing is written.
 */
export function looksRoute(json: Json, readBody: ReadBody, person: ((req: http.IncomingMessage) => boolean) | undefined, store: () => Looks = thisMachine): Handler {
  return async (req, res) => {
    const body = await readBody(req).catch(() => null)
    if (looksOff()) return json(res, 200, { ok: true, off: true } satisfies LooksAnswer)
    if (person?.(req)) {
      try {
        store().add(body)
      } catch (e) {
        console.error('[looks]', (e as Error).message)
      }
    }
    json(res, 200, { ok: true } satisfies LooksAnswer)
  }
}

// ---------------------------------------------------------------- the reader (weevils looks)

export interface LooksKind {
  kind: string
  tone: string
  pic: boolean
  /** Cards of this kind that came on screen, one per sitting. */
  shown: number
  /** …of which at least half stayed in view a second or more. */
  looked: number
  /** The median time in view of those shown, in milliseconds. */
  midMs: number
  taps: Partial<Record<LookTarget, number>>
}

export interface LooksSummary {
  days: number
  sittings: number
  phone: number
  desk: number
  /** Sittings that reached the end of the list. */
  ends: number
  /** Sittings by the hour they opened, on the person's clock. */
  hours: number[]
  kinds: LooksKind[]
  /** The cards looked at longest, all sittings together. */
  longest: { id: string; kind: string; tone: string; pic: boolean; ms: number; sittings: number }[]
  /** Kinds shown and never looked at for a second, never tapped. */
  never: LooksKind[]
  /** Kinds looked at and never tapped. */
  untapped: LooksKind[]
}

const LOOKED_MS = 1000
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

/** Sittings, cards and taps of the lines, gathered: a card counts once per sitting, its time summed over the batches. */
export function summarize(lines: LookLine[], o: { days: number; hourOf: (at: number) => number }): LooksSummary {
  type Sitting = { at: number; dev: 'phone' | 'desk'; end: boolean; cards: Map<string, LookCard>; taps: LookTap[] }
  const sittings = new Map<string, Sitting>()
  for (const l of lines) {
    const st: Sitting = sittings.get(l.s) ?? { at: l.at, dev: l.dev, end: false, cards: new Map(), taps: [] }
    sittings.set(l.s, st)
    if (l.end) st.end = true
    for (const c of l.cards) {
      const had = st.cards.get(c.id)
      if (had) had.ms += c.ms
      else st.cards.set(c.id, { ...c })
    }
    st.taps.push(...l.taps)
  }
  const kinds = new Map<string, LooksKind & { times: number[] }>()
  const meta = new Map<string, LookCard>()
  const cards = new Map<string, { c: LookCard; ms: number; sittings: number }>()
  const keyOf = (c: Pick<LookCard, 'kind' | 'tone' | 'pic'>) => `${c.kind}\u0000${c.tone}\u0000${c.pic ? 1 : 0}`
  const row = (c: LookCard) => {
    const k = keyOf(c)
    let r = kinds.get(k)
    if (!r) kinds.set(k, (r = { kind: c.kind, tone: c.tone, pic: !!c.pic, shown: 0, looked: 0, midMs: 0, taps: {}, times: [] }))
    return r
  }
  const hours = Array.from({ length: 24 }, () => 0)
  let phone = 0
  let ends = 0
  for (const st of sittings.values()) {
    hours[o.hourOf(st.at)]++
    if (st.dev === 'phone') phone++
    if (st.end) ends++
    for (const c of st.cards.values()) {
      meta.set(c.id, c)
      const r = row(c)
      r.shown++
      r.times.push(c.ms)
      if (c.ms >= LOOKED_MS) r.looked++
      const all = cards.get(c.id) ?? { c, ms: 0, sittings: 0 }
      all.ms += c.ms
      all.sittings++
      cards.set(c.id, all)
    }
  }
  for (const st of sittings.values()) {
    for (const t of st.taps) {
      const c = st.cards.get(t.id) ?? meta.get(t.id)
      const r = row(c ?? { id: t.id, kind: 'unknown', tone: 'neutral', rank: 0, ms: 0 })
      r.taps[t.on] = (r.taps[t.on] ?? 0) + 1
    }
  }
  const rows: LooksKind[] = [...kinds.values()]
    .map(({ times, ...r }) => ({ ...r, midMs: median(times) }))
    .sort((a, b) => b.shown - a.shown || a.kind.localeCompare(b.kind) || a.tone.localeCompare(b.tone) || Number(a.pic) - Number(b.pic))
  const tapped = (r: LooksKind) => LOOK_TARGETS.some((x) => (r.taps[x] ?? 0) > 0)
  return {
    days: o.days,
    sittings: sittings.size,
    phone,
    desk: sittings.size - phone,
    ends,
    hours,
    kinds: rows,
    longest: [...cards.values()].filter((x) => x.ms >= LOOKED_MS).sort((a, b) => b.ms - a.ms).slice(0, 5)
      .map(({ c, ms, sittings: n }) => ({ id: c.id, kind: c.kind, tone: c.tone, pic: !!c.pic, ms, sittings: n })),
    never: rows.filter((r) => r.shown > 0 && r.looked === 0 && !tapped(r)),
    untapped: rows.filter((r) => r.looked > 0 && !tapped(r)),
  }
}

type LooksWords = (typeof W)['en']

/** The summary as `weevils looks` prints it: a few plain lines, ids and kinds only. */
export function renderLooks(s: LooksSummary, m: LooksWords, off = false): string {
  const what = (r: Pick<LooksKind, 'kind' | 'tone' | 'pic'>) => `${r.kind} · ${r.tone} · ${r.pic ? m.pic : m.noPic}`
  const out = [m.head(s.days)]
  if (off) out.push(m.off)
  if (!s.sittings) return [...out, m.nothing].join('\n')
  out.push(m.sittings(s.sittings, s.phone, s.desk, s.ends))
  out.push(`${m.hours} ${s.hours.map((n, h) => (n ? `${String(h).padStart(2, '0')}h ×${n}` : '')).filter(Boolean).join(' · ')}`)
  out.push('', m.kindsHead)
  for (const r of s.kinds) {
    const taps = LOOK_TARGETS.filter((x) => r.taps[x]).map((x) => `${m.target(x)} ${r.taps[x]}`).join(', ') || m.noTap
    out.push(`  ${m.row(what(r), `${r.shown} · ${r.looked} · ${m.secs(r.midMs)} · ${taps}`)}`)
  }
  if (s.longest.length) {
    out.push('', m.longestHead)
    for (const c of s.longest) out.push(`  ${m.longest(c.id, what(c), c.ms, c.sittings)}`)
  }
  if (s.never.length) out.push('', m.never, ...s.never.map((r) => `  ${what(r)}`))
  if (s.untapped.length) out.push('', m.untapped, ...s.untapped.map((r) => `  ${what(r)}`))
  return out.join('\n')
}
