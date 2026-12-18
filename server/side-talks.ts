import { inlineEvidence } from './inline-runtime.ts'
// Side talks (docs/next-interaction.md « side talks: weevboss in parallel »): each one is weevboss itself, running beside
// its main thread. A message there is one more weevboss turn (server/boss-turns.ts fork): the same model, the same view
// built the same way (so its long prefix comes from the prompt cache), with the talk so far and what every other
// instance is doing in its « right now ». Routed turns use the same read-only transports as inline questions.
// The legacy single-engine path remains separate. Its words stay in the talk, never
// in the main thread. Closed, it folds back: one summary line in the request log, its decisions and requests in the
// ledger with their origin (side talk), and the main weevboss sees the line in its « right now » for a day.
import fs from 'node:fs'
import { validSideQuota, InlinePending, type InlineOperation } from './inline-operation.ts'
import path from 'node:path'
import crypto from 'node:crypto'
import type { BossRouteRequest, ConfirmedQuotaObservation } from './boss-provider-routing.ts'
import type { BossRequestIdentity } from './boss-operations.ts'
import { redactText } from './weevbook/redact.ts'
import type { Tool } from '../shared/api.ts'
import type { Message, SideTalkView } from '../shared/api.ts'
import { sinceWhen } from './user-time.ts'
import { withoutOpenSecret } from '../shared/secrets.ts'

export interface InlineIntake { root: string; acceptedAt: number; preferred: Tool; identity: BossRequestIdentity; limits: { maxAttempts: number; timeoutMs: number } }
export interface SideTurn {
  intake?: InlineIntake
  operation?: string
  origin?: 'device'
  author?: 'user'
  who: 'you' | 'boss'
  text: string
  at: number
  /** failed: no answer came; stopped: the person stopped it (its words so far, if any, kept). */
  kind?: 'failed' | 'stopped'
  /** What the answer cost (USD, as Claude Code reports it) and how long it took. */
  cost?: number
  ms?: number
  /** First nonempty streamed words, measured from dispatch (not completion). */
  firstResponseMs?: number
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
  inline?: { root: string }
  operations?: InlineOperation[]
  wait?: SideTalkView['wait']
  suspended?: true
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
export interface ForkAnswer {
  reads?: import('./inline-state.ts').InlineStateRead[]; text: string; exit?: import('./side-turn-failure.ts').ProviderExit; cost?: number; ms?: number; cached?: number; written?: number; fresh?: number; /** Tokens written as the answer. */ out?: number }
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
  const manual = !talk.inline && talk.operations?.some(op => op.manual)
  // Failed/stopped exchanges remain in the UI. Never represent them to a new engine as outstanding instructions.
  const said = talk.turns.filter((x, i) => !x.kind && !(manual && x.who === 'you' && talk.turns[i + 1]?.kind)).slice(0, -1).slice(-16)
  return [
    talk.inline ? 'This is a direct question in the same visible weevboss thread. You are the same weevboss, answering beneath this exact question while the main task continues with its own owner.' : `This is a side talk with the person, « ${talkTitle(talk)} »: you are weevboss, one more instance of you running beside your main thread at the same time. Everything you see is the same as in your main thread; your words here go to this side talk only, never to the main thread.`, // i18n-ignore: model context, never shown
    talk.inline ? 'Answer first, briefly and concretely, in the person’s language. Use the fixed weevils_state read_state tool for current main progress; check its freshness. Other supported read-only tools may verify files or the web. Do not narrate checks or announce a plan. Give the reason or a concrete example when useful.' : 'Answer here, short and concrete, in the language the person writes in (the app locale does not decide it here). When they ask about something, look it up first with the weevils commands (weevils decisions, weevils asks, weevils read <session>, weevils sessions, a page, a commit) and answer on what you found, with the app links you would give in the main thread.', // i18n-ignore: model context, never shown
    ...(talk.inline ? ['This is an automatic inline question in your main visible thread. Read and explain only. Never act, send messages, approve, delegate or change anything. Give a useful explanation in two to five plain sentences: the answer, why it matters here, and a concrete example when helpful. Verify fresh state before claiming current facts. If uncertain, say what you could verify.'] : []), // i18n-ignore: model context
    ...(talk.inline || manual ? [] : ['Act only when the person asks for it here, with the usual weevils commands: the server takes the actions of every instance one at a time and refuses the same send twice, and your « right now » says what the other instances are doing. When the talk closes, what was settled here goes back to your main thread and its ledger by itself.']), // i18n-ignore: model context, never shown
    quoteLine(talk, 'in your thread'),
    said.length ? `The talk so far:\n${said.map((x) => `${x.who === 'you' ? 'the person' : 'you'}: ${clip(x.text, 1500)}`).join('\n')}` : '', // i18n-ignore: model context, never shown
  ].filter(Boolean).join('\n\n') + `\n\nThe person, now: ${text}`
}

/** What a side turn hands back while it runs. */
export interface ForkHooks {
  /** Inline operation mutations are accepted only while SideTalks owns this exact run. */
  operation?: InlineOperation
  owns?: () => boolean
  persistInline?: () => void
  /** The person's message alone (the brief wraps it): what it needs is decided on it (server/boss-live.ts turnWeight). */
  said: string
  /** Owned child lifecycle evidence, including close after cancellation/timeout; never an answer callback. */
  closed?: (exit: import('./side-turn-failure.ts').ProviderExit) => void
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
  /** Only the boss's own manual conversations participate. Session forks have a different owner. */
  manualPreferred?: () => Tool | undefined
  waitFor?: (op: InlineOperation) => SideTalkView['wait']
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
    // Only legacy forks without a durable owner use this startup timer.
    if (this.talks.some((x) => !x.inline && !x.operations && !x.closedAt && !x.running && x.turns.some((t) => t.waiting))) {
      setTimeout(() => { for (const x of this.talks) if (!x.inline && !x.operations && !x.closedAt && !x.running && x.turns.some((t) => t.waiting)) this.run(x.id) }, d.resumeAfter ?? 5000).unref?.()
    }
  }

  /** Preserve claimed work across restarts without re-sending a possibly accepted input. */
  private afterRestart(x: SideTalk): SideTalk {
    if (!x.inline && !x.operations && !x.session && !x.page && this.d.manualPreferred?.() && !x.runningDevil) {
      // Old conversations have no transport claim. Keep the history without reviving an earlier attempt.
      if (x.running || x.turns.some(t => t.waiting && !t.devil)) {
        return { ...x, running: undefined, runningSince: undefined, wait: { kind: 'interrupted', causes: [] },
          turns: x.turns.map(t => t.devil ? t : { ...t, waiting: undefined }) }
      }
    }
    if (!x.running) return x
    if (x.inline || x.operations && !x.runningDevil) {
      const op = x.operations?.find(o => o.dispatchId === x.running)
      const base = { ...x, running: undefined, runningSince: undefined, runningDevil: undefined }
      if (!op) {
        // Never attach an unrecognised running claim to a newer queued question.
        return { ...base, suspended:true, wait:{ kind:'interrupted', causes:[] },
          turns:x.turns.map(turn => ({ ...turn, waiting:undefined })) }
      }
      if (op.state === 'completed') {
        const last = op.attempts.at(-1)
        if (last && !x.turns.some((t) => t.operation === op.id && t.who === 'boss')) {
          base.turns = [...x.turns, { who: 'boss', text: last.visiblePartial??last.partial, at: op.completedAt??last.exit?.at??this.now(), operation: op.id }]
        }
        return base
      }
      // A transport may have launched before a crash without acknowledging it. Never silently replay it.
      if (op.state !== 'revoked') {
        if (op.attempts.some((a) => ['prepared', 'launching', 'started'].includes(a.state))) {
          op.state = 'uncertain'
          for (const a of op.attempts) if (['prepared', 'launching', 'started'].includes(a.state)) a.state = 'uncertain'
        }
      }
      if (op.manual && op.state === 'uncertain') {
        return { ...base, wait: {kind:'interrupted',causes:[]}, turns: this.shownTurns(x).map(t =>
          t.who === 'you' && op.requests.some(q => q.key === t.key) ? { ...t, waiting: undefined } : t) }
      }
      return { ...base, suspended: true, turns: this.shownTurns(x).map((t) => t.who === 'you' && op.requests.some((q) => q.key === t.key) ? { ...t, waiting: true } : t) }
    }
    const lastBoss = x.turns.map((t) => t.who).lastIndexOf('boss')
    const open = x.turns.map((t, i) => (i > lastBoss && t.who === 'you' && !t.kind ? i : -1)).filter((i) => i >= 0)
    const base = { ...x, running: undefined, runningSince: undefined, runningDevil: undefined }
    if (x.closedAt || !open.length || open.some((i) => x.turns[i].retried)) {
      return { ...base, turns: [...x.turns.map((t) => ({ ...t, waiting: undefined })), { who: 'boss' as const, text: '', at: this.now(), kind: 'failed' as const }] }
    }
    return { ...base, turns: x.turns.map((t, i) => (open.includes(i) ? { ...t, waiting: true, retried: true } : t)) }
  }

  private now() { return this.d.now?.() ?? Date.now() }

  private save(durable = false) {
    // Any rewrite of this shared file must preserve the durability of accepted inline handoffs.
    durable ||= this.talks.some(t => !!t.inline || !!t.operations)
    const cut = this.now() - KEEP_MS
    this.talks = this.talks.filter((x) => !!x.inline || !x.closedAt || x.closedAt > cut)
    const previous=this.talks.map(t=>[t,t.turns] as const)
    try {
      for(const t of this.talks)if(t.operations)t.turns=this.shownTurns(t)
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.talks, null, 1), { mode: 0o600 })
    if (durable) { const fd = fs.openSync(`${this.file}.tmp`, 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
    fs.renameSync(`${this.file}.tmp`, this.file)
    if (durable) { const fd = fs.openSync(path.dirname(this.file), 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
    } catch(error) {for(const [t,turns] of previous)t.turns=turns;throw error}
    this.d.changed()
  }

  /** Completion was already committed by the operation owner; normalize its one visible answer atomically. */
  private shownTurns(t:SideTalk):SideTurn[] {
    const turns=[...t.turns]
    for(const op of t.operations??[]){
      const a=op.attempts.at(-1)
      if(op.state==='completed'&&a?.state==='completed'&&a.exit?.event==='close'&&a.exit.code===0&&!turns.some(turn=>turn.who==='boss'&&turn.operation===op.id)){
        turns.push({who:'boss',operation:op.id,text:(a.visiblePartial??a.partial).replace(/\[\[[a-z:-]+\]\]/gi,'').trim(),at:op.completedAt??a.exit.at})
      }
    }
    return turns
  }

  get(id: string) { return this.talks.find((x) => x.id === id) }
  /** A Claude Code session id that is one of the talks' turns (signed weevboss, kept out of the session lists). */
  isRun(id: string | undefined) { return !!id && this.talks.some((x) => x.running === id || x.operations?.some(o=>o.attempts.some(a=>a.nativeId===id&&a.transportBegun&&!a.exit))) }

  /** Keep original direct-user ids and text; retries never create another group or turn. */
  inlineCapacity(key: string, reserved = 0): boolean {
    return this.talks.some((x) => x.inline && x.turns.some((t) => t.key === key)) ||
      this.talks.reduce((n,x)=>n+(x.inline?(x.operations?.filter(o=>['pending','running','uncertain'].includes(o.state)).length??x.turns.filter(t=>t.waiting).length):0),0) + reserved < 12
  }

  /** Called by the shared runtime owner after new verified availability/policy evidence. No timer/retry loop. */
  private resumedAt = 0
  resumeInline(now = Date.now(), force = false): void {
    if(!force && now-this.resumedAt<5000)return
    this.resumedAt=now
    for (const t of this.talks) {
      if ((!t.inline && !t.operations) || t.closedAt || t.running || !t.turns.some(q => q.waiting)) continue
      const op = t.operations?.find(o => o.state === 'pending' || !o.manual && o.state === 'uncertain')
      if (op?.state === 'uncertain') continue
      t.suspended = undefined
      try { this.run(t.id) } catch { t.suspended=true; console.error('[inline] persistence unavailable; operation held') }
    }
  }

  recentInline(): boolean {
    return this.talks.some((x) => x.inline && !x.closedAt && this.now() - (x.turns.at(-1)?.at ?? x.at) < 300_000)
  }

  inlineSay(text: string, key: string, followup: boolean, intake?: InlineIntake): SideTalk {
    const existing = this.talks.find((x) => x.inline && x.turns.some((t) => t.key === key))
    if (existing) { this.save(true); return existing }
    const latest = this.talks.filter((x) => x.inline && !x.closedAt).sort((a,b) => (b.turns.findLast(t=>t.who==='you')?.at??b.at)-(a.turns.findLast(t=>t.who==='you')?.at??a.at))[0]
    const root = intake?.root ?? (followup && latest ? latest.inline!.root : key)
    const talk = this.talks.find((x) => x.inline?.root === root) ?? this.createTalk({ inline: { root } })
    return this.say(talk.id,text,key,false,intake)
  }
  inlineOperation(id: string): InlineOperation | undefined { return this.talks.flatMap(t=>t.operations??[]).find(o=>o.id===id) }
  ownsInlineRoute(request: BossRouteRequest): boolean {
    const op=this.inlineOperation(request.operationId)
    if(!op || !op.identity || request.origin!=='device' || JSON.stringify(request.author)!==JSON.stringify(op.identity.author) || request.acceptedAt!==op.acceptedAt || request.preferred!==op.preferred || JSON.stringify(request.allowedProviders)!==JSON.stringify(op.identity.allowedProviders??[op.preferred]) || request.pinnedProvider!==op.identity.pinnedProvider || JSON.stringify(request.restrictions)!==JSON.stringify(op.identity.restrictions??[]) || op.state==='revoked' || `${op.generation}:${op.dispatchId}`!==request.owner.generation || (op.cancelGeneration??0)!==request.owner.cancelGeneration || op.inputRevision!==request.inputRevision || op.contextRevision!==request.contextRevision || request.owner.id!==(op.manual?'side:':'inline:')+op.root)return false
    const owner=this.talks.find(t=>t.operations?.includes(op))
    if(!owner || (op.manual ? owner.id !== op.root || owner.inline : owner.inline?.root !== op.root))return false
    if(owner.closedAt||owner?.running!==op.dispatchId||request.runId!==op.identity.runId||request.owner.cancelled||request.owner.inFlight||request.switchAuthorization.kind==='explicit')return false
    const attempt=op.attempts.at(-1)
    if(attempt && ['prepared','launching','started'].includes(attempt.state) && attempt.request)return JSON.stringify(attempt.request)===JSON.stringify(request)
    if(request.fallbackUsed!==op.fallbackUsed)return false
    const publication=attempt?.quotaPublication
    const expectedSource=attempt&&publication?{attemptRef:attempt.id,tool:attempt.engine,accountKey:attempt.account,machine:attempt.machine,generation:attempt.accountGeneration??'',stopped:attempt.exit?.event==='close',quota:inlineEvidence(publication.observation)}:undefined
    if(JSON.stringify(request.source)!==JSON.stringify(expectedSource))return false
    if(publication && !this.ownsInlineObservation(inlineEvidence(publication.observation)))return false
    if(expectedSource&&(!attempt?.nativeId||attempt.exit?.nativeId!==attempt.nativeId||attempt.exit.attemptRef!==attempt.id||attempt.exit.generation!==attempt.accountGeneration||publication?.status!=='applied'))return false
    return op.state==='pending' && request.requestIds.join('\0')===op.requests.map(q=>q.key).join('\0')
  }
  ownsInlineObservation(observation: ConfirmedQuotaObservation): boolean {
    const op=this.inlineOperation(observation.operationId),a=op?.attempts.find(a=>a.id===observation.attemptRef),o=a?.quotaPublication?.observation
    if (!op || !a?.binding || !o || !validSideQuota(o) || !a.failure || a.failure.at !== o.failure.at ||
        a.failure.scope !== o.failure.scope || a.failure.reason !== 'quota' || a.nativeId !== o.nativeId ||
        o.operationId !== op.id || o.root !== op.root || o.attemptRef !== a.id || o.tool !== a.engine ||
        o.accountKey !== a.binding.accountKey || o.machine !== a.binding.machine || o.accountGeneration !== a.binding.generation ||
        o.tool !== a.binding.tool || JSON.stringify(o.requestKeys) !== JSON.stringify(op.requests.map(q => q.key))) return false
    return JSON.stringify(inlineEvidence(o)) === JSON.stringify(observation)
  }

  /** Bounded context projection of durable exchanges, never invented provider transcript entries or new requests. */
  inlineContext(excludeRoot?:string):string {
    const records=this.talks.filter(t=>t.inline&&t.inline.root!==excludeRoot).flatMap(t=>(t.operations??[]).map(op=>({t,op}))).sort((a,b)=>(a.op.acceptedAt??a.t.at)-(b.op.acceptedAt??b.t.at))
    const blocks:string[]=[];let size=0
    const excerpt=(text:string,n:number)=>redactText(text.slice(0,n))+(text.length>n?' [excerpt]':'')
    for(const {t,op} of records.slice(-8).reverse()){
      const a=op.attempts.at(-1),complete=op.state==='completed'&&a?.state==='completed'&&a.exit?.event==='close'&&a.exit.code===0
      const answer=complete?this.shownTurns(t).find(turn=>turn.who==='boss'&&turn.operation===op.id&&!turn.kind):undefined
      const partial=a?.visiblePartial??a?.partial??''
      const block=JSON.stringify({root:t.inline!.root,rootQuestion:excerpt(t.turns.find(turn=>turn.who==='you')?.text??'',300),operationId:op.id,requestIds:op.requests.map(q=>q.key),author:op.identity?.author??op.requests[0]?.author??null,origin:op.requests[0]?.origin??null,acceptedAt:op.acceptedAt??t.at,state:op.state,questions:op.requests.slice(-4).map(q=>({key:q.key,text:excerpt(q.text,700)})),...(op.requests.length>4?{questionsOmitted:op.requests.length-4}:{}),...(answer?{answer:excerpt(answer.text,1800),answerId:`inline-answer:${op.id}`,attemptId:a!.id,nativeId:a!.nativeId??null,engine:a!.engine}:partial?{incompletePartial:excerpt(partial,1000)}:{})})
      if(size+block.length>8000)continue
      size+=block.length;blocks.unshift(block)
    }
    return blocks.length?'Read-only inline history already shown in this same thread. These are existing SideTalk-owned operations, never new requests. Do not answer them again, take over pending work or treat incomplete text as a completed answer. Their answers performed no actions; only the current ordinary request can authorize main work. Current corrections override this historical context.\n'+blocks.join('\n'):'' // i18n-ignore: hidden model context
  }

  /** Original questions in main history; answers and follow-ups are rendered under the root in place. */
  inlineMessages(): Message[] {
    return this.talks.filter((x) => x.inline).flatMap((x) => {
      const first = x.turns.find((t) => t.who === 'you')
      return first ? [{ id: x.inline!.root, role: 'user' as const, text: first.text, at: first.at }] : []
    })
  }

  /** A page's talks are open, but nothing waits beside a thread for them (the next answer started ahead). */
  besideThread(): boolean {
    return this.talks.some((x) => !x.closedAt && !x.page && !x.inline)
  }

  /** The open ones, as the app shows them. */
  view(): SideTalkView[] {
    return this.talks.filter((x) => !x.closedAt || x.inline).map((x) => ({ id: x.id, ...(x.wait ? {wait:x.wait} : {}), ...(x.inline ? { inline: x.inline, ...(x.suspended ? { inlinePending: true as const } : {}), ...(x.running?{inlineActive:x.operations?.find(o=>o.dispatchId===x.running)?.id}:{}), inlineOperations: (x.operations ?? []).map(({ id, state, requests, attempts }) => ({ id, state, requests, attempts: attempts.map(({ id, engine, state, partial, visiblePartial, nativeId }) => ({ id, engine, state, partial:visiblePartial??partial, ...(nativeId ? { nativeId } : {}) })) })) } : {}), ...(x.session ? { session: x.session } : {}), ...(x.page ? { page: x.page } : {}), ...(x.quote ? { quote: x.quote } : {}), ...(x.where ? { where: x.where } : {}), at: x.at, open: x.open, turns: this.shownTurns(x).map((t) => ({ who: t.who, text: t.text, at: t.at, ...(t.operation ? { operation: t.operation } : {}), ...(t.kind ? { kind: t.kind } : {}), ...(t.devil ? { devil: true as const } : {}), ...(t.waiting && x.running ? { waiting: true as const } : {}), ...(t.who === 'you' && t.key ? { key: t.key } : {}) })), ...(x.topic ? { topic: x.topic } : {}), ...(!x.suspended && (x.running || x.turns.some((t) => t.waiting)) ? { working: true, doing: (x.running ? this.d.doing?.(x.running) : undefined) ?? this.doings.get(x.id), ...(this.drafts.get(x.id) ? { draft: withoutOpenSecret(this.drafts.get(x.id)!) } : {}) } : {}) }))
  }

  create(o: { quote?: string; where?: string; session?: string; page?: string; explain?: boolean }): SideTalk {
    // Public/manual creation cannot claim internal inline ownership, even with extra JSON fields.
    return this.createTalk({quote:o.quote,where:o.where,session:o.session,page:o.page,explain:o.explain})
  }
  private createTalk(o: { inline?: { root: string }; quote?: string; where?: string; session?: string; page?: string; explain?: boolean }): SideTalk {
    // At most MAX_OPEN beside one thread (weevboss's, or one session's). A page's talks are the page's: never counted,
    // never closed to make room.
    const open = this.talks.filter((x) => !x.inline && !x.closedAt && x.session === o.session && !x.page)
    if (!o.inline && !o.page && open.length >= MAX_OPEN) {
      // Four already: the oldest one that is not answering folds back first.
      const oldest = open.filter((x) => !x.running && !x.turns.some(q => q.waiting)).sort((a, b) => a.at - b.at)[0]
      if (oldest) void this.close(oldest.id)
    }
    const page = typeof o.page === 'string' && /^[a-z0-9-]{1,80}\/[a-z0-9-]{1,60}$/.test(o.page) ? o.page : undefined
    const t: SideTalk = { id: crypto.randomUUID(), ...(o.inline ? { inline: o.inline } : {}), ...(o.session ? { session: o.session } : {}), ...(page ? { page } : {}), turns: [], at: this.now(), open: true, ...(o.quote?.trim() ? { quote: clip(flat(o.quote), 1200) } : {}), ...(o.where?.trim() ? { where: clip(flat(o.where), 120) } : {}), ...(o.explain && o.quote?.trim() ? { explain: true as const } : {}) }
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
  say(id: string, text: string, key?: string, devil = false, intake?: InlineIntake): SideTalk {
    const t = this.get(id)
    const q = text.trim()
    if (!t || t.closedAt) throw new Error('no such side talk') // i18n-ignore
    if (!q) throw new Error('empty message') // i18n-ignore
    if (key && (t.turns.some(x => x.key === key) || t.operations?.some(o => o.requests.some(r => r.key === key)))) {
      if (t.operations) this.save(true)
      return t
    }
    const manual = !t.inline && !t.session && !t.page && !devil ? this.d.manualPreferred?.() : undefined
    if (manual) {
      key ||= crypto.randomUUID()
      intake = { root: t.id, acceptedAt: this.now(), preferred: manual,
        identity: { author: {role:'user', id:'user'}, allowedProviders:['claude','codex'] },
        limits: { maxAttempts: 2, timeoutMs: 120_000 } }
    }
    const routed = !!t.inline || !!manual
    t.turns = [...t.turns, { who: 'you' as const, text: routed ? text : clip(q, 8000),
      ...(routed ? { origin: 'device' as const, author: 'user' as const, ...(intake ? {intake} : {}) } : {}),
      at: intake?.acceptedAt ?? this.now(), waiting: true, ...(key ? { key: routed ? key : clip(key, 80) } : {}),
      ...(devil ? { devil: true as const } : {}) }].slice(routed || t.operations ? 0 : -MAX_TURNS)
    if(routed){
      const op: InlineOperation={id:crypto.randomUUID(),root:t.inline?.root ?? t.id,...(manual ? {manual:true as const} : {}),requests:[{key:key!,text,origin:'device',author:'user'}],state:'pending',attempts:[],fallbackUsed:false,
        ...(intake?{acceptedAt:intake.acceptedAt,preferred:intake.preferred,identity:structuredClone(intake.identity),generation:crypto.randomUUID(),cancelGeneration:0,inputRevision:crypto.createHash('sha256').update(JSON.stringify([{key,text}])).digest('hex'),contextRevision:'pending',limits:intake.limits}:{})}
      t.operations=[...(t.operations??[]),op]
      this.save(true) // acceptance includes the operation even while this group is suspended/answering
    }
    if (t.running || t.suspended) { if(!routed)this.save() }
    else this.run(id)
    return t
  }

  /** One weevboss turn answering every message of yours that waits (one, usually; a few said while the last answer was
   *  written are read together). */
  private run(id: string) {
    const t = this.get(id)
    if (!t || t.closedAt || t.running || t.suspended) return
    const first = t.turns.find(x => x.waiting)
    if (!first) return
    const existing = t.operations?.find(o => o.requests.some(q => q.key === first.key))
    const hold = (wait: NonNullable<SideTalkView['wait']>) => {
      t.suspended = true
      if (JSON.stringify(t.wait) === JSON.stringify(wait)) return
      t.wait = wait
      this.save(true)
    }
    if (existing) {
      if (t.operations?.some(op => op.attempts.some(a => a.transportBegun && !a.exit))) {
        return hold({ kind:'interrupted', causes:[] })
      }
      // A pending publication still needs its idempotent ACK even if neither engine can run.
      const source = existing.attempts.at(-1)
      if ((existing.manual || existing.preferred && this.d.waitFor) && (!source || source.quotaPublication?.status === 'applied')) {
        const wait = this.d.waitFor?.(existing)
        if (wait) return hold(wait)
      }
      if (this.talks.filter(x => x.operations && (x.running ||
        x.operations.some(o => o.attempts.some(a => !a.exit && a.transportBegun)))).length >= 2)
        return hold({ kind:'capacity', causes:[] })
    }
    t.wait = undefined
    const waiting = t.turns.filter(x => x.waiting && (!existing || existing.requests.some(q => q.key === x.key)))
    const devil = !!waiting[0]?.devil && !!this.d.devil
    const asked = waiting.filter((_, i) => waiting.slice(0, i + 1).every((y) => !!y.devil === !!waiting[0].devil))
    if (!asked.length) return
    const resumed = asked.some((x) => x.retried)
    const operation: InlineOperation | undefined = existing ?? (t.inline ? {
      id: crypto.randomUUID(), root: t.inline.root,
      requests: asked.map((x) => ({ key: x.key!, text: x.text, origin: 'device' as const, author: 'user' as const })),
      state: 'pending', attempts: [], fallbackUsed: false,
    } : undefined)
    if (operation && !existing) t.operations = [...(t.operations ?? []), operation]
    // They take their place in the talk now, after whatever was answered while they waited: the talk reads in the
    // order things were answered (a message that waits is shown apart, at its end).
    t.turns = [...t.turns.filter((x) => !asked.includes(x)), ...asked.map((x) => ({ ...x, waiting: undefined }))]
    const q = asked.map((x) => x.text).join('\n\n')
    // What the brief reads: the talk without these messages, then them as one (a brief puts the last turn apart).
    const seen: SideTalk = { ...t, turns: [...t.turns.slice(0, -asked.length).filter(x => !x.waiting), { who: 'you', text: q, at: asked.at(-1)!.at }] }
    const said = resumed ? `${q}\n\n(Your answer to this was cut off by a restart of weevils: check what you already did before doing it again.)` : q // i18n-ignore: model context, never shown
    let run: string = crypto.randomUUID()
    if(operation)operation.dispatchId=run
    t.running = run
    t.runningSince = this.now()
    t.runningDevil = devil ? true : undefined
    try { this.save() } catch(error) {
      t.running=undefined;t.runningSince=undefined;t.suspended=true
      t.turns=t.turns.map(turn=>asked.some(q=>q.key===turn.key&&turn.who==='you')?{...turn,waiting:true}:turn)
      throw error
    }
    const t0 = this.now()
    let firstResponseMs: number | undefined
    const hooks: ForkHooks = {
      said: q,
      ...(operation ? {
        operation,
        owns: () => this.get(id)?.running === run && !this.get(id)?.closedAt && operation.state !== 'revoked',
        persistInline: () => { if(this.get(id)?.operations?.includes(operation)&&operation.dispatchId===run)this.save(true);else throw new InlinePending(true) },
      } : {}),
      draft: (words) => {
        if (words.trim() && firstResponseMs === undefined) {
          firstResponseMs = this.now() - t0
          if (t.inline) console.log(`[inline question] ${t.inline.root} first words ${firstResponseMs} ms`)
        }
        this.draft(id, run, words)
      },
      doing: (what) => {
        if (this.get(id)?.running !== run || this.doings.get(id) === what) return
        this.doings.set(id, what)
        this.d.changed()
      },
      stoppable: (stop) => { if (this.get(id)?.running === run && !this.get(id)?.closedAt) this.stoppers.set(id, stop); else stop() },
      started: (real) => {
        const now = this.get(id)
        if (!now || now.running !== run || real === run) return
        now.running = run = real
        this.save()
      },
    }
    const mark = { ...(operation ? { operation: operation.id } : {}), ...(devil ? { devil: true as const } : {}) }
    let asking: Promise<ForkAnswer>
    try { asking=devil?this.d.devil!({...seen,turns:seen.turns.slice(0,-1)},q,hooks):this.d.fork(seen,(this.d.brief??forkBrief)(seen,said),run,hooks) } catch(error) { asking=Promise.reject(error) }
    void asking
      .then((a) => {
        if (this.get(id)?.running !== run || t.closedAt) return
        if (operation) operation.state = 'completed'
        // The main thread's markers (a setup chip, a win) mean nothing here: plain words only.
        const text = devil ? a.text.trim() : a.text.replace(/\[\[[a-z:-]+\]\]/gi, '').trim()
        this.answer(id, run, { who: 'boss', firstResponseMs, text, at: this.now(), ms: a.ms ?? this.now() - t0, ...(text ? {} : { kind: 'failed' as const }), ...pick(a), ...mark })
      })
      .catch((e) => {
        if (operation && (e instanceof InlinePending || operation.manual)) {
          if (this.get(id)?.running !== run || t.closedAt) return
          if (operation.state !== 'uncertain') operation.state = 'pending'
          if (operation.manual || operation.preferred && this.d.waitFor) t.wait = this.d.waitFor?.(operation)
          if (operation.manual) {
            const last = operation.attempts.at(-1)
            t.wait ??= { kind:'unconfirmed', causes:[] }
            if (operation.state === 'uncertain' || (last?.exit && (e?.uncertain ||
                last.quotaPublication?.status === 'stale' || last.quotaPublication?.status === 'unscoped' ||
                operation.fallbackUsed || t.wait.kind === 'consent' || t.wait.kind === 'restricted'))) {
              operation.state = 'uncertain'
            }
          }
          t.running = undefined
          t.runningSince = undefined
          const finished = operation.manual && operation.state === 'uncertain'
          t.suspended = finished ? undefined : true
          if (!finished) t.turns = t.turns.map((turn) => asked.some((q) => q.key === turn.key && turn.who === 'you') ? { ...turn, waiting: true } : turn)
          // A pending UI does not prove child quiescence. Keep cancellation capability for an unclosed source.
          if (!operation?.attempts.some((a) => !a.exit && ['launching', 'started', 'quota', 'uncertain', 'revoked'].includes(a.state))) this.stoppers.delete(id)
          this.drafts.delete(id)
          this.drafting.delete(id)
          this.d.drafted?.(id, undefined)
          this.save()
          if (finished) this.schedule(id)
          for (const other of this.talks) if (other.operations && other.id !== id && other.turns.some((x) => x.waiting)) this.schedule(other.id)
          return
        }
        console.error(`[side talk] ${id.slice(0, 8)}: ${(e as Error).message}`)
        this.answer(id, run, { who: 'boss', text: t.inline ? this.drafts.get(id) ?? '' : '', at: this.now(), kind: 'failed', ...mark })
      }).catch(() => {
        if(!operation || operation.dispatchId!==run || (t.running && t.running!==run))return
        if(operation && operation.state!=='revoked')operation.state='uncertain'
        t.running=undefined;t.runningSince=undefined;t.suspended=true
        try { this.stoppers.get(id)?.() } catch { /* keep cancellation capability */ }
        try { this.save(true) } catch { console.error('[inline] state persistence unavailable; operation held') }
      })
  }

  private schedule(id:string) {
    // When a slot opens, only a capacity hold can be lifted by another talk finishing.
    const queued = this.get(id)
    if (queued?.wait?.kind === 'capacity') queued.suspended = undefined
    try { this.run(id) } catch { const t=this.get(id);if(t)t.suspended=true;console.error('[inline] persistence unavailable; operation held') }
  }

  /** The words of an answer being written: shown in the talk as they come, at most every 150 ms. */
  private draft(id: string, run: string, words: string) {
    const t = this.get(id)
    if (!t || t.running !== run) return
    const text = words.replace(/\[\[[a-z:-]+\]\]/gi, '').trim()
    if (this.drafts.get(id) === text) return
    if (!text && t.operations) {
      this.drafts.delete(id)
      this.drafting.delete(id)
      this.d.drafted?.(id, undefined)
      this.d.changed()
      return
    }
    if (!text) return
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
    const ownedStop=this.stoppers.get(id)
    try {
    const t = this.get(id)
    if (t?.inline) {
      for(const op of t.operations??[])if(op.state!=='completed'){
        op.cancelGeneration=(op.cancelGeneration??0)+1;op.state='revoked'
        for(const a of op.attempts)if(!['completed','quota'].includes(a.state))a.state='revoked'
      }
      t.running=undefined;t.runningSince=undefined;t.suspended=true
      t.turns=t.turns.map(turn=>({...turn,waiting:undefined}))
      this.drafts.delete(id);this.drafting.delete(id)
      this.save(true)
      return
    }
    if (t?.operations && !t.runningDevil) {
      const op = t.operations.find(o => t.running ? o.dispatchId === t.running : o.state === 'pending')
      if (!op || op.state === 'completed') return
      op.cancelGeneration = (op.cancelGeneration ?? 0) + 1
      op.state = 'revoked'
      const a = op.attempts.at(-1)
      if (a && a.state !== 'quota') a.state = 'revoked'
      t.suspended = undefined
      t.wait = undefined
      t.turns = t.turns.map(x => op.requests.some(q => q.key === x.key) ? { ...x, waiting: undefined } : x)
      if (t.running) this.answer(id, t.running, {who:'boss', operation:op.id, text:a?.visiblePartial ?? '', at:this.now(), kind:'stopped'})
      else {
        t.turns.push({who:'boss', operation:op.id, text:a?.visiblePartial ?? '', at:this.now(), kind:'stopped'})
        this.save(true)
        this.schedule(id)
      }
      return
    }
    if (!t?.running) return
    const words = this.drafts.get(id) ?? ''
    // A stop cuts the answer under way, nothing else: what you said meanwhile is never lost, it is answered next, at
    // once (answer() runs it). This is also what « send now » on a waiting message does.
    this.answer(id, t.running, { who: 'boss', text: words, at: this.now(), kind: 'stopped', ...(t.inline ? { operation: t.operations?.at(-1)?.id } : {}), ...(t.runningDevil ? { devil: true as const } : {}) })

    } finally { try { ownedStop?.() } catch { /* no durable stop or close claim */ } }
  }

  private answer(id: string, run: string, turn: SideTurn) {
    const t = this.get(id)
    if (!t || t.running !== run) return
    if (!t.operations?.some((op) => op.attempts.some((a) => !a.exit && ['launching', 'started', 'quota', 'uncertain', 'revoked'].includes(a.state)))) this.stoppers.delete(id)
    if (this.drafts.delete(id)) this.d.drafted?.(id, undefined)
    this.drafting.delete(id)
    this.doings.delete(id)
    t.running = undefined
    t.runningSince = undefined
    t.runningDevil = undefined
    const before=t.turns
    const existing=turn.operation?t.turns.findIndex(x=>x.who==='boss'&&x.operation===turn.operation):-1
    t.turns = existing>=0?t.turns.map((x,i)=>i===existing?turn:x):[...t.turns, turn].slice(t.operations ? 0 : -MAX_TURNS)
    if (!t.inline && turn.who === 'boss' && !turn.kind) this.retopic(id)
    this.d.ready?.()
    if (turn.cost !== undefined) console.log(`[side talk] ${id.slice(0, 8)} · ${turn.ms} ms · $${turn.cost.toFixed(4)} · cache ${turn.cached ?? 0} read, ${turn.written ?? 0} written, ${turn.fresh ?? 0} fresh`)
    try { this.save() } catch(error) {
      t.turns=before;t.suspended=true
      const op=t.operations?.find(o => o.id === turn.operation)
      if(op&&op.state!=='revoked'&&op.state!=='completed')op.state='uncertain'
      try { this.stoppers.get(id)?.() } catch { /* retain exact owned cancellation */ }
      try { this.save(true) } catch { console.error('[inline] completion persistence unavailable; operation held') }
      return
    }
    // Said while this answer was written: answered now.
    this.schedule(id)
    for (const other of this.talks) if (other.operations && other.id !== id && other.turns.some((x) => x.waiting)) this.schedule(other.id)
  }

  /** Closed: it folds back into the main thread (summary, decisions, requests), then leaves the app. */
  async close(id: string): Promise<void> {
    const t = this.get(id)
    if (!t || t.closedAt) return
    if (t.inline || t.operations) {
      for (const op of t.operations ?? []) if (op.state !== 'completed') {
        op.cancelGeneration=(op.cancelGeneration??0)+1
        op.state = 'revoked'
        for (const a of op.attempts) if (!['completed', 'quota'].includes(a.state)) a.state = 'revoked'
      }
      const stop = this.stoppers.get(id)
      t.closedAt = this.now() // revoke ownership before invoking or awaiting any external work
      t.open = false
      t.running = undefined
      t.runningSince = undefined
      t.suspended = undefined
      t.turns = t.turns.map((turn) => ({ ...turn, waiting: undefined }))
      this.drafts.delete(id)
      this.drafting.delete(id)
      if (!t.operations?.some((op) => op.attempts.some((a) => !a.exit && ['launching', 'started', 'quota', 'uncertain', 'revoked'].includes(a.state)))) this.stoppers.delete(id)
      this.d.drafted?.(id, undefined)
      try { this.save(true) } finally { try { stop?.() } catch { /* keep stopper until close proof */ } }
      if (t.inline) return
    } else {
      t.closedAt = this.now()
      t.open = false
      this.save()
    }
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
    const inlineRecent=this.talks.filter(x=>x.inline&&!x.closedAt&&x.turns.length).sort((a,b)=>(b.turns.at(-1)?.at??b.at)-(a.turns.at(-1)?.at??a.at)).slice(0,8)
    const open = this.talks.filter((x) => !x.closedAt && x.turns.length && (!x.inline || x.running || inlineRecent.includes(x)))
    const closed = this.talks.filter((x) => x.closedAt && x.summary && now - x.closedAt < SEEN_MS)
    if (!open.length && !closed.length) return ''
    const lines = [
      ...open.map((x) => {
        const doing = x.running ? this.d.doing?.(x.running) : undefined
        return `- ${x.inline ? `Read-only inline exchange: ${this.shownTurns(x).slice(-6).map((t) => `${t.who}: ${clip(t.text, 1500)}`).join(" / ")} ` : ""}« ${talkTitle(x)} »: ${x.running ? `answering now${doing ? `, ${doing}` : ''}` : `open, last word ${sinceWhen(x.turns.at(-1)!.at, now)}`}` // i18n-ignore: model context, never shown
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
