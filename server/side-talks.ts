// Side talks (docs/next-interaction.md « side talks: weevboss in parallel »): each one is weevboss itself, running beside
// its main thread. A message there is one more weevboss turn (server/boss-turns.ts fork): the same model, the same view
// built the same way (so its long prefix comes from the prompt cache), with the talk so far and what every other
// instance is doing in its « right now ». It may read, verify and act through the usual weevils commands; the server
// takes every action one at a time and refuses the same send twice (core.ts sendOne). Its words stay in the talk, never
// in the main thread. Closed, it folds back: one summary line in the request log, its decisions and requests in the
// ledger with their origin (side talk), and the main weevboss sees the line in its « right now » for a day.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { SideTalkView } from '../shared/api.ts'
import { sinceWhen } from './user-time.ts'
import { withoutOpenSecret } from '../shared/secrets.ts'

export interface SideTurn {
  who: 'you' | 'boss'
  text: string
  at: number
  /** failed: no answer came; stopped: the person stopped it (its words so far, if any, kept). */
  kind?: 'failed' | 'stopped'
  /** What the answer cost (USD, as Claude Code reports it) and how long it took. */
  cost?: number
  ms?: number
  /** Tokens read from the prompt cache / written to it / read fresh, for the answer. */
  cached?: number
  written?: number
  fresh?: number
  /** The sending device's own id for your message: the same message sent again (a retry after a restart) is kept once. */
  key?: string
  /** Yours, not answered yet: said while an answer was under way, or its answer was cut by a restart. The next turn
   *  answers it (with any others waiting), so no message of yours is ever dropped. */
  waiting?: boolean
  /** Its answer was already started again once after a restart: a second restart then says « no answer ». */
  retried?: boolean
  /** Sent to the devil model (server/devil.ts, shown as « obliterated »), and its answer: no weevboss turn. */
  devil?: true
}

export interface SideTalk {
  id: string
  /** Beside this session (server/session-talks.ts: a read-only fork of its agent answers); absent: beside weevboss. */
  session?: string
  /** An item of a proposal page explained (server/proposals.ts): « <slug>/<item> ». It lives on that page, never as a
   *  talk beside a thread, and never counts among a thread's open talks. */
  page?: string
  quote?: string
  where?: string
  /** Opened by « explain » on that quote (a passage of a thread, lines of a file): its answers teach that passage,
   *  short (explainLine). */
  explain?: true
  turns: SideTurn[]
  at: number
  open: boolean
  /** The weevboss turn answering right now (its Claude Code session id), and since when. */
  running?: string
  runningSince?: number
  /** That answer comes from the devil model (a turn sent to it), not from a weevboss turn. */
  runningDevil?: true
  /** What it is about, a few words, kept until the subject really changes (the layout's « about … »), and how many
   *  turns it had when that was last asked. */
  topic?: string
  topicTurns?: number
  /** Its words, once it closed: what was settled there, one line. */
  summary?: string
  closedAt?: number
}

/** One answer of a side talk's weevboss turn. */
export interface ForkAnswer { text: string; cost?: number; ms?: number; cached?: number; written?: number; fresh?: number; /** Tokens written as the answer. */ out?: number }
/** What a closed talk leaves behind (read by a short summarizer). */
export interface Fold { summary: string; decisions: string[]; requests: { text: string; done: boolean }[] }

export const MAX_OPEN = 4
const MAX_TURNS = 40
/** Closed talks the « right now » keeps naming, and how long they are kept on disk. */
const SEEN_MS = 24 * 3600_000
const KEEP_MS = 7 * 24 * 3600_000
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Its name: the quoted words, else its first message, a few words. */
export function talkTitle(t: Pick<SideTalk, 'quote' | 'turns'>): string {
  const words = flat(t.quote ?? t.turns.find((x) => x.who === 'you')?.text ?? '').split(' ').filter(Boolean)
  return words.length ? `${words.slice(0, 5).join(' ')}${words.length > 5 ? '…' : ''}` : 'side talk'
}

/**
 * The words a talk started on, for its brief. Opened by « explain » (the bar on a selection, in a thread or a file):
 * whoever answers knows that context (the conversation's own agent, or weevboss) and teaches that passage, short, in
 * the conversation's language rather than the app's (the person tapped a word of the app, they read the thread).
 * `place`: where the passage is when the talk does not say (`where`: a file's path and lines).
 */
export function quoteLine(talk: Pick<SideTalk, 'quote' | 'where' | 'explain'>, place: string): string {
  if (!talk.quote) return ''
  const q = `« ${clip(talk.quote, 1200)} »`
  if (!talk.explain) return `It started on these words${talk.where ? ` (${talk.where})` : ''}: ${q}` // i18n-ignore: model context, never shown
  return [
    `The person selected these words ${talk.where ? `in ${talk.where}` : place} and tapped « explain » to understand them: ${q}`, // i18n-ignore: model context, never shown
    'Teach them that passage and nothing wider: what it means, why it is there or why it matters here, and one concrete example or comparison when it makes it click. Two to five short sentences in plain words; a technical term you keep gets explained in passing. No heading, no list, no restating the passage, no other work.', // i18n-ignore: model context, never shown
    'Answer from what you already know of this context; look something up only when the passage cannot be explained without it. Write in the language this conversation is held in with the person (the passage\'s own language when it is prose), whatever the language of the word they tapped. Their follow-ups stay short and on this passage unless they widen it.', // i18n-ignore: model context, never shown
  ].join(' ')
}

/**
 * What the side talk's turn reads before the person's message (the main view, the live part and the ledger come
 * after it, as in a main turn): who it is here, what the talk is about, the talk so far.
 */
export function forkBrief(talk: SideTalk, text: string): string {
  const said = talk.turns.filter((x) => !x.kind).slice(0, -1).slice(-16)
  return [
    `This is a side talk with the person, « ${talkTitle(talk)} »: you are weevboss, one more instance of you running beside your main thread at the same time. Everything you see is the same as in your main thread; your words here go to this side talk only, never to the main thread.`, // i18n-ignore: model context, never shown
    'Answer here, short and concrete, in the language the person writes in (the app locale does not decide it here). When they ask about something, look it up first with the weevils commands (weevils decisions, weevils asks, weevils read <session>, weevils sessions, a page, a commit) and answer on what you found, with the app links you would give in the main thread.', // i18n-ignore: model context, never shown
    'Act only when the person asks for it here, with the usual weevils commands: the server takes the actions of every instance one at a time and refuses the same send twice, and your « right now » says what the other instances are doing. When the talk closes, what was settled here goes back to your main thread and its ledger by itself.', // i18n-ignore: model context, never shown
    quoteLine(talk, 'in your thread'),
    said.length ? `The talk so far:\n${said.map((x) => `${x.who === 'you' ? 'the person' : 'you'}: ${clip(x.text, 1500)}`).join('\n')}` : '', // i18n-ignore: model context, never shown
  ].filter(Boolean).join('\n\n') + `\n\nThe person, now: ${text}`
}

/** What a side turn hands back while it runs. */
export interface ForkHooks {
  /** The person's message alone (the brief wraps it): what it needs is decided on it (server/boss-live.ts turnWeight). */
  said: string
  /** The words being written, as they come. */
  draft: (text: string) => void
  /** The turn runs under another id than the one asked (a process started ahead keeps its own). */
  started: (id: string) => void
  /** What it is doing now, a few plain words (a session's fork tells it from its own tool calls). */
  doing?: (text: string) => void
  /** How to stop the turn's process (the stop sign in the talk's box): given by whoever runs it, once it runs. */
  stoppable?: (stop: () => void) => void
}

export interface SideTalksDeps {
  /** What a turn reads before the person's message; weevboss's own brief (forkBrief) when absent. */
  brief?: (talk: SideTalk, text: string) => string
  /** Runs one weevboss turn for this talk (its brief as the message) and returns the answer. */
  fork: (talk: SideTalk, brief: string, id: string, hooks?: ForkHooks) => Promise<ForkAnswer>
  /** A talk was opened or answered: the next answer can be prepared ahead (server/side-proc.ts). */
  ready?: () => void
  /** Answers a turn sent to the devil model (server/devil.ts devilTalk): absent, such a turn goes to `fork` like any. */
  devil?: (talk: SideTalk, text: string, hooks: ForkHooks) => Promise<ForkAnswer>
  /** Reads what a closed talk settled; then the ledger and the log get it. */
  fold: (talk: SideTalk) => Promise<Fold | null>
  record: (talk: SideTalk, fold: Fold) => void
  /** What a running turn is doing (its latest action, in a few words), for the « right now » of the others. */
  doing?: (runId: string) => string | undefined
  /** Its topic, when it is time to ask again (null: keep the one it has). */
  topic?: (talk: SideTalk) => Promise<{ topic: string; topicTurns: number } | null>
  /** draftOnly: the only change is the words of answers being written growing (each was already being written). */
  changed: (draftOnly?: boolean) => void
  /** The words of a talk's answer being written, each time they change (undefined: done), for the live stream. */
  drafted?: (id: string, text: string | undefined) => void
  now?: () => number
  /** How long after a restart an answer it cut starts again (ms; the rest of the server is up by then). */
  resumeAfter?: number
}

export class SideTalks {
  private talks: SideTalk[] = []
  /** The words of each answer being written (memory only: a restart loses the answer anyway). */
  private drafts = new Map<string, string>()
  /** What each answering turn says it is doing (hooks.doing), when the deps have no other way to tell. */
  private doings = new Map<string, string>()
  private draftTimer: NodeJS.Timeout | null = null
  /** The talks whose words changed since the last tick, and whether each was already being written then. */
  private drafting = new Map<string, boolean>()
  /** How to stop each talk's running turn (its process), while it runs. */
  private stoppers = new Map<string, () => void>()
  private readonly file: string
  private readonly d: SideTalksDeps

  constructor(dir: string, d: SideTalksDeps, file = 'side-talks.json') {
    this.d = d
    this.file = path.join(dir, file)
    try {
      const v = JSON.parse(fs.readFileSync(this.file, 'utf8')) as SideTalk[]
      this.talks = Array.isArray(v) ? v.map((x) => this.afterRestart(x)) : []
    } catch { /* first run */ }
    // What a restart cut is answered again, once the rest of the server is up.
    if (this.talks.some((x) => !x.closedAt && !x.running && x.turns.some((t) => t.waiting))) {
      setTimeout(() => { for (const x of this.talks) if (!x.closedAt && !x.running && x.turns.some((t) => t.waiting)) this.run(x.id) }, d.resumeAfter ?? 5000).unref?.()
    }
  }

  /** weevilsd restarted while a turn answered: the answer is lost, never your message. Your words it was answering are
   *  answered again (once: cut a second time, the talk says « no answer »). */
  private afterRestart(x: SideTalk): SideTalk {
    if (!x.running) return x
    const lastBoss = x.turns.map((t) => t.who).lastIndexOf('boss')
    const open = x.turns.map((t, i) => (i > lastBoss && t.who === 'you' && !t.kind ? i : -1)).filter((i) => i >= 0)
    const base = { ...x, running: undefined, runningSince: undefined, runningDevil: undefined }
    if (x.closedAt || !open.length || open.some((i) => x.turns[i].retried)) {
      return { ...base, turns: [...x.turns.map((t) => ({ ...t, waiting: undefined })), { who: 'boss' as const, text: '', at: this.now(), kind: 'failed' as const }] }
    }
    return { ...base, turns: x.turns.map((t, i) => (open.includes(i) ? { ...t, waiting: true, retried: true } : t)) }
  }

  private now() { return this.d.now?.() ?? Date.now() }

  private save() {
    const cut = this.now() - KEEP_MS
    this.talks = this.talks.filter((x) => !x.closedAt || x.closedAt > cut)
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.talks, null, 1))
    fs.renameSync(`${this.file}.tmp`, this.file)
    this.d.changed()
  }

  get(id: string) { return this.talks.find((x) => x.id === id) }
  /** A Claude Code session id that is one of the talks' turns (signed weevboss, kept out of the session lists). */
  isRun(id: string | undefined) { return !!id && this.talks.some((x) => x.running === id) }

  /** A page's talks are open, but nothing waits beside a thread for them (the next answer started ahead). */
  besideThread(): boolean {
    return this.talks.some((x) => !x.closedAt && !x.page)
  }

  /** The open ones, as the app shows them. */
  view(): SideTalkView[] {
    return this.talks.filter((x) => !x.closedAt).map((x) => ({ id: x.id, ...(x.session ? { session: x.session } : {}), ...(x.page ? { page: x.page } : {}), ...(x.quote ? { quote: x.quote } : {}), ...(x.where ? { where: x.where } : {}), at: x.at, open: x.open, turns: x.turns.map((t) => ({ who: t.who, text: t.text, at: t.at, ...(t.kind ? { kind: t.kind } : {}), ...(t.devil ? { devil: true as const } : {}), ...(t.waiting && x.running ? { waiting: true as const } : {}), ...(t.who === 'you' && t.key ? { key: t.key } : {}) })), ...(x.topic ? { topic: x.topic } : {}), ...(x.running || x.turns.some((t) => t.waiting) ? { working: true, doing: (x.running ? this.d.doing?.(x.running) : undefined) ?? this.doings.get(x.id), ...(this.drafts.get(x.id) ? { draft: withoutOpenSecret(this.drafts.get(x.id)!) } : {}) } : {}) }))
  }

  create(o: { quote?: string; where?: string; session?: string; page?: string; explain?: boolean }): SideTalk {
    // At most MAX_OPEN beside one thread (weevboss's, or one session's). A page's talks are the page's: never counted,
    // never closed to make room.
    const open = this.talks.filter((x) => !x.closedAt && x.session === o.session && !x.page)
    if (!o.page && open.length >= MAX_OPEN) {
      // Four already: the oldest one that is not answering folds back first.
      const oldest = open.filter((x) => !x.running).sort((a, b) => a.at - b.at)[0]
      if (oldest) void this.close(oldest.id)
    }
    const page = typeof o.page === 'string' && /^[a-z0-9-]{1,80}\/[a-z0-9-]{1,60}$/.test(o.page) ? o.page : undefined
    const t: SideTalk = { id: crypto.randomUUID(), ...(o.session ? { session: o.session } : {}), ...(page ? { page } : {}), turns: [], at: this.now(), open: true, ...(o.quote?.trim() ? { quote: clip(flat(o.quote), 1200) } : {}), ...(o.where?.trim() ? { where: clip(flat(o.where), 120) } : {}), ...(o.explain && o.quote?.trim() ? { explain: true as const } : {}) }
    this.talks.push(t)
    this.save()
    if (t.quote) this.retopic(t.id)
    // Opened to write in: its first answer is prepared now (a process started ahead).
    this.d.ready?.()
    return t
  }

  /** Asks for its topic again (the hook decides whether it is time); a real change is saved and shown. */
  private retopic(id: string) {
    const t = this.get(id)
    if (!t || !this.d.topic) return
    void this.d.topic(t).then((r) => {
      const now = this.get(id)
      if (!r || !now || now.closedAt) return
      now.topic = r.topic
      now.topicTurns = r.topicTurns
      this.save()
    }).catch((e) => console.error(`[side talk] topic ${id.slice(0, 8)}: ${(e as Error).message}`))
  }

  /** The person's message: kept at once, then answered by a weevboss turn of its own. One turn at a time per talk: a
   *  message said while an answer is under way waits, and the next turn answers it. `key`: the sending device's id for
   *  it, so the same message sent again (a retry across a restart) is kept once. */
  say(id: string, text: string, key?: string, devil = false): SideTalk {
    const t = this.get(id)
    const q = text.trim()
    if (!t || t.closedAt) throw new Error('no such side talk') // i18n-ignore
    if (!q) throw new Error('empty message') // i18n-ignore
    if (key && t.turns.some((x) => x.key === key)) return t
    t.turns = [...t.turns, { who: 'you' as const, text: clip(q, 8000), at: this.now(), waiting: true, ...(key ? { key: clip(key, 80) } : {}), ...(devil ? { devil: true as const } : {}) }].slice(-MAX_TURNS)
    if (t.running) this.save()
    else this.run(id)
    return t
  }

  /** One weevboss turn answering every message of yours that waits (one, usually; a few said while the last answer was
   *  written are read together). */
  private run(id: string) {
    const t = this.get(id)
    if (!t || t.closedAt || t.running) return
    // Messages for the devil model and for weevboss are answered apart, in the order they were said.
    const waiting = t.turns.filter((x) => x.waiting)
    const devil = !!waiting[0]?.devil && !!this.d.devil
    const asked = waiting.filter((_, i) => waiting.slice(0, i + 1).every((y) => !!y.devil === !!waiting[0].devil))
    if (!asked.length) return
    const resumed = asked.some((x) => x.retried)
    // They take their place in the talk now, after whatever was answered while they waited: the talk reads in the
    // order things were answered (a message that waits is shown apart, at its end).
    t.turns = [...t.turns.filter((x) => !asked.includes(x)), ...asked.map((x) => ({ ...x, waiting: undefined }))]
    const q = asked.map((x) => x.text).join('\n\n')
    // What the brief reads: the talk without these messages, then them as one (a brief puts the last turn apart).
    const seen: SideTalk = { ...t, turns: [...t.turns.filter((x) => !asked.some((a) => a.at === x.at && a.text === x.text && x.who === 'you')), { who: 'you', text: q, at: asked.at(-1)!.at }] }
    const said = resumed ? `${q}\n\n(Your answer to this was cut off by a restart of weevils: check what you already did before doing it again.)` : q // i18n-ignore: model context, never shown
    let run: string = crypto.randomUUID()
    t.running = run
    t.runningSince = this.now()
    t.runningDevil = devil ? true : undefined
    this.save()
    const t0 = this.now()
    const hooks: ForkHooks = {
      said: q,
      draft: (words) => this.draft(id, run, words),
      doing: (what) => {
        if (this.get(id)?.running !== run || this.doings.get(id) === what) return
        this.doings.set(id, what)
        this.d.changed()
      },
      stoppable: (stop) => { if (this.get(id)?.running === run) this.stoppers.set(id, stop) },
      started: (real) => {
        const now = this.get(id)
        if (!now || now.running !== run || real === run) return
        now.running = run = real
        this.save()
      },
    }
    const mark = devil ? { devil: true as const } : {}
    const asking = devil ? this.d.devil!({ ...seen, turns: seen.turns.slice(0, -1) }, q, hooks) : this.d.fork(seen, (this.d.brief ?? forkBrief)(seen, said), run, hooks)
    void asking
      .then((a) => {
        // The main thread's markers (a setup chip, a win) mean nothing here: plain words only.
        const text = devil ? a.text.trim() : a.text.replace(/\[\[[a-z:-]+\]\]/gi, '').trim()
        this.answer(id, run, { who: 'boss', text, at: this.now(), ms: a.ms ?? this.now() - t0, ...(text ? {} : { kind: 'failed' as const }), ...pick(a), ...mark })
      })
      .catch((e) => {
        console.error(`[side talk] ${id.slice(0, 8)}: ${(e as Error).message}`)
        this.answer(id, run, { who: 'boss', text: '', at: this.now(), kind: 'failed', ...mark })
      })
  }

  /** The words of an answer being written: shown in the talk as they come, at most every 150 ms. */
  private draft(id: string, run: string, words: string) {
    const t = this.get(id)
    if (!t || t.running !== run) return
    const text = words.replace(/\[\[[a-z:-]+\]\]/gi, '').trim()
    if (!text || this.drafts.get(id) === text) return
    if (!this.drafting.has(id)) this.drafting.set(id, this.drafts.has(id))
    this.drafts.set(id, text)
    if (!this.draftTimer) this.draftTimer = setTimeout(() => this.draftTick(), 150)
  }

  /** The words written meanwhile, at most every 150 ms: to the live stream, then the change (only growth when each
   *  talk was already being written: its first words ping every app). */
  private draftTick() {
    this.draftTimer = null
    const grew = this.drafting.size > 0 && [...this.drafting.values()].every(Boolean)
    for (const id of this.drafting.keys()) if (this.drafts.has(id)) this.d.drafted?.(id, this.drafts.get(id))
    this.drafting.clear()
    if (grew) this.d.changed(true)
    else this.d.changed()
  }

  /** The person stopped the answer under way: its process ends, its words so far stay in the talk, marked stopped. */
  stop(id: string): void {
    const t = this.get(id)
    if (!t?.running) return
    const words = this.drafts.get(id) ?? ''
    const stop = this.stoppers.get(id)
    // A stop cuts the answer under way, nothing else: what you said meanwhile is never lost, it is answered next, at
    // once (answer() runs it). This is also what « send now » on a waiting message does.
    this.answer(id, t.running, { who: 'boss', text: words, at: this.now(), kind: 'stopped', ...(t.runningDevil ? { devil: true as const } : {}) })
    try { stop?.() } catch { /* already gone */ }
  }

  private answer(id: string, run: string, turn: SideTurn) {
    const t = this.get(id)
    if (!t || t.running !== run) return
    this.stoppers.delete(id)
    if (this.drafts.delete(id)) this.d.drafted?.(id, undefined)
    this.drafting.delete(id)
    this.doings.delete(id)
    t.running = undefined
    t.runningSince = undefined
    t.runningDevil = undefined
    t.turns = [...t.turns, turn].slice(-MAX_TURNS)
    if (turn.who === 'boss' && !turn.kind) this.retopic(id)
    this.d.ready?.()
    if (turn.cost !== undefined) console.log(`[side talk] ${id.slice(0, 8)} · ${turn.ms} ms · $${turn.cost.toFixed(4)} · cache ${turn.cached ?? 0} read, ${turn.written ?? 0} written, ${turn.fresh ?? 0} fresh`)
    this.save()
    // Said while this answer was written: answered now.
    this.run(id)
  }

  /** Closed: it folds back into the main thread (summary, decisions, requests), then leaves the app. */
  async close(id: string): Promise<void> {
    const t = this.get(id)
    if (!t || t.closedAt) return
    t.closedAt = this.now()
    t.open = false
    this.save()
    if (!t.turns.some((x) => x.who === 'you')) return
    try {
      const f = await this.d.fold(t)
      if (!f) return
      t.summary = clip(flat(f.summary), 300)
      this.d.record(t, f)
      this.save()
    } catch (e) {
      console.error(`[side talk] fold ${id.slice(0, 8)}: ${(e as Error).message}`)
    }
  }

  /** For every weevboss instance's « right now »: the talks under way and what they do, the ones closed today. Times on
   *  the person's clock, like the « right now » line (server/user-time.ts). */
  live(now = this.now()): string {
    const open = this.talks.filter((x) => !x.closedAt && x.turns.length)
    const closed = this.talks.filter((x) => x.closedAt && x.summary && now - x.closedAt < SEEN_MS)
    if (!open.length && !closed.length) return ''
    const lines = [
      ...open.map((x) => {
        const doing = x.running ? this.d.doing?.(x.running) : undefined
        return `- « ${talkTitle(x)} »: ${x.running ? `answering now${doing ? `, ${doing}` : ''}` : `open, last word ${sinceWhen(x.turns.at(-1)!.at, now)}`}` // i18n-ignore: model context, never shown
      }),
      ...closed.map((x) => `- « ${talkTitle(x)} », closed ${sinceWhen(x.closedAt!, now)}: ${x.summary}`), // i18n-ignore: model context, never shown
    ]
    return `Side talks (other instances of you, beside your main thread; their words are not in your thread):\n${lines.join('\n')}` // i18n-ignore: model context, never shown
  }
}

const pick = (a: ForkAnswer) => Object.fromEntries(Object.entries({ cost: a.cost, cached: a.cached, written: a.written, fresh: a.fresh }).filter(([, v]) => v !== undefined))

/** The short summarizer's instructions: what the talk settled, for the main thread and its ledger. */
export function foldPrompt(t: SideTalk): string {
  const said = t.turns.filter((x) => !x.kind).map((x) => `${x.who === 'you' ? 'PERSON' : 'WEEVBOSS'}: ${clip(x.text, 2000)}`).join('\n')
  return `A side talk between a person and their assistant weevboss just closed. Read it and return JSON: summary (one plain sentence, under 25 words, in the talk's language: what was discussed and settled), decisions (what the person decided, each one short sentence; none if nothing was decided), requests (what the person asked weevboss to do that is still to be done after the talk, each with done=true if the talk shows it was already carried out). Never invent: an empty list is the usual answer.${t.quote ? `\n\nIt started on: « ${clip(t.quote, 600)} »` : ''}\n\n${said}` // i18n-ignore: model context, never shown
}

export const FOLD_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    decisions: { type: 'array', items: { type: 'string' } },
    requests: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text', 'done'] } },
  },
  required: ['summary', 'decisions', 'requests'],
}
