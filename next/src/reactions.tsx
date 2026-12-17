// weevboss's thread: a reaction is a request you can follow (docs/next-interaction.md « follow, find, talk aside »).
// The emoji on your message (server/reactions.ts) is a button: a tap opens, right under the message, what is being done
// with it: the request's short title, where it stands as a small four-step bar and one word, the result once there is
// one, and what its session did as short plain lines (each opens on its actions, command and output). The session's own
// words stay in the full conversation, a tap away. A message
// that became requests for several sessions wears one emoji per session (shared/reactions.ts reactionGroups), three at
// most. Read from the request ledger (GET /api/boss/ledger), fetched once and again only when a reaction moves.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Message, Snapshot } from '../../shared/api.ts'
import type { LedgerView } from '../../shared/ledger.ts'
import { REACTIONS, fromSrc, messageReaction, reactionGroups, reactionName, type ReactionGroup } from '../../shared/reactions.ts'
import { api } from '../../src/api.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import { Collapse } from '../../src/ui/bits.tsx'
import { useApp } from '../../src/ui/app-context.tsx'
import { AppLink } from '../../src/ui/living-link.tsx'
import { askLabel } from '../../src/ui/requests.tsx'
import { useFollowFetch } from '../../src/ui/newest.ts'
import { Icon } from '../../src/ui/icons.tsx'
import PM from '../../src/i18n/plain-steps.ts'
import { actionTitle, kindOf, type Kind } from '../../src/ui/plain-steps.ts'

type Row = LedgerView['asks'][number]
type Group = ReactionGroup<Row>

// ------------------------------------------------------------------ the ledger, read once and when a reaction moves

/** A reaction moved less than this after the last read: the next read waits until it is that old. */
const FRESH_MS = 12_000
let ledger: { at: number; asks: Row[] } | null = null
let loading: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const subs = new Set<() => void>()

function loadLedger(): Promise<void> {
  if (loading) return loading
  loading = api.ledger()
    .then((r) => { ledger = { at: Date.now(), asks: r.asks }; subs.forEach((f) => f()) })
    .catch(() => undefined)
    .finally(() => { loading = null })
  return loading
}
/** Read again, now or as soon as the last read is old enough. */
function refreshLedger() {
  clearTimeout(timer)
  const age = ledger ? Date.now() - ledger.at : Infinity
  if (age >= FRESH_MS) void loadLedger()
  else timer = setTimeout(() => void loadLedger(), FRESH_MS - age)
}

/** The ledger's asks, read again each time `moved` changes (the thread's reactions). */
function useLedgerAsks(moved: string): Row[] | null {
  const [, redraw] = useState(0)
  useEffect(() => {
    const f = () => redraw((n) => n + 1)
    subs.add(f)
    return () => void subs.delete(f)
  }, [])
  useEffect(() => { if (moved) refreshLedger() }, [moved])
  return ledger?.asks ?? null
}

// ------------------------------------------------------------------ what each message became

interface Marks {
  /** One per emoji shown on the message (null: no request behind it, the message's own emoji). */
  groups: (Group | null)[]
  emoji: string
}

const statusOf = (snap: Snapshot) => {
  const by = new Map(snap.sessions.map((s) => [s.id, s]))
  return { status: (id: string) => by.get(id)?.status, activeAt: (id: string) => by.get(id)?.lastActivityAt }
}
/** The reactions the ledger makes (an agent's own emoji is none of them, and stays as it is). */
const LEDGER = new Set<string>(Object.values(REACTIONS))

/** For each message you wrote that wears a reaction: its emojis, read live from the ledger and the sessions' state (the
 *  server's emoji may lag a session that has finished). Several only when its requests went to several sessions; an
 *  emoji an agent set by hand stays the only one. */
export function marksOf(messages: Message[], asks: Row[] | null, snap: Snapshot): Map<string, Marks> {
  const out = new Map<string, Marks>()
  const { status, activeAt } = statusOf(snap)
  for (const m of messages) {
    if (m.role !== 'user' || !m.reaction) continue
    const mine = asks?.filter((a) => fromSrc(m.id, a.src)) ?? []
    const ours = LEDGER.has(m.reaction) && mine.length > 0
    // One state per card: a request the ledger closed while its session still works on it (closed from a first
    // commit, the rest still coming) shows as being worked on, never ✅ beside a running step.
    const live = (g: { session?: string; asks: Row[]; reaction: Group['reaction'] }): Group => (g.reaction === '✅' && stillOnIt(g, asks ?? [], status) ? { ...g, reaction: '🛠️' } : g)
    const groups = ours ? reactionGroups(mine, status, 3, activeAt).map(live) : []
    const first = ours ? (messageReaction(mine, status, activeAt) ?? m.reaction) : m.reaction
    const emoji = ours && first === '✅' && groups.some((g) => g.reaction === '🛠️') ? '🛠️' : first
    if (groups.length > 1) out.set(m.id, { groups, emoji })
    else out.set(m.id, { emoji, groups: [mine.length ? live({ asks: mine, reaction: emoji as Group['reaction'], ...(groups[0]?.session ? { session: groups[0].session } : {}) }) : null] })
  }
  return out
}

/** Its session is working, and on it: nothing else was sent there since (what it does now is still this request). */
export function stillOnIt(g: { session?: string; asks: Row[] }, all: Row[], status: (id: string) => string | undefined): boolean {
  if (!g.session || status(g.session) !== 'working') return false
  const mine = new Set(g.asks.map((a) => a.id))
  const last = Math.max(...g.asks.flatMap((a) => a.dispatches.filter((d) => d.session === g.session).map((d) => d.at)))
  return !all.some((a) => !mine.has(a.id) && a.dispatches.some((d) => d.session === g.session && d.at > last))
}

interface Open { id: string; i: number }
const Ctx = createContext<{ marks: Map<string, Marks>; open: Open | null; toggle: (o: Open) => void } | null>(null)

/**
 * weevboss's thread: its reactions as buttons (`slot`, for bits.tsx ReactionSlot) and the open one's peek under its
 * message (`peek`, for Messages' `after`). `wrap` provides what both read.
 */
export function useThreadReactions(messages: Message[] | null) {
  const { snap } = useApp()
  const list = messages ?? []
  // What moves the reactions: read the ledger again when it does (each emoji of the thread, and the sessions' states).
  const moved = list.filter((m) => m.role === 'user' && m.reaction).map((m) => `${m.id}${m.reaction}`).join('|')
  const asks = useLedgerAsks(moved)
  const marks = useMemo(() => marksOf(list, asks, snap), [list, asks, snap])
  const [open, setOpen] = useState<Open | null>(null)
  const toggle = useCallback((o: Open) => {
    // A tap shows the latest: read the ledger again if it is old.
    refreshLedger()
    setOpen((v) => (v && v.id === o.id && v.i === o.i ? null : o))
  }, [])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [open])
  const value = useMemo(() => ({ marks, open, toggle }), [marks, open, toggle])
  const wrap = useCallback((children: ReactNode) => <Ctx.Provider value={value}>{children}</Ctx.Provider>, [value])
  const slot = useCallback((m: Message) => <ReactionMarks m={m} />, [])
  const peek = useCallback((id: string) => <PeekSlot id={id} />, [])
  return { wrap, slot, peek }
}

// ------------------------------------------------------------------ the emojis

function ReactionMarks({ m }: { m: Message }) {
  const c = useContext(Ctx)
  const t = useT(TM)
  const groups = c?.marks.get(m.id)?.groups ?? [null]
  return (
    <span className="reactions">
      {groups.map((g, i) => {
        const emoji = g?.reaction ?? c?.marks.get(m.id)?.emoji ?? m.reaction ?? ''
        const on = c?.open?.id === m.id && c.open.i === i
        const title = g?.asks[0] ? askLabel(g.asks[0]) : t.state(emoji)
        return (
          <button key={i} type="button" className={`reaction-btn${on ? ' on' : ''}`} aria-expanded={on} aria-label={`${t.peekOf(title)} · ${t.state(emoji)}`}
            onClick={(e) => { e.stopPropagation(); c?.toggle({ id: m.id, i }) }}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span key={emoji} className="reaction-emoji" data-r={reactionName(emoji)} aria-hidden
                initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 22 }}>
                {emoji}
              </motion.span>
            </AnimatePresence>
          </button>
        )
      })}
    </span>
  )
}

// ------------------------------------------------------------------ the peek

function PeekSlot({ id }: { id: string }) {
  const c = useContext(Ctx)
  const shown = c?.open?.id === id
  const g = shown ? c.marks.get(id)?.groups[c.open!.i] : undefined
  const emoji = shown ? c.marks.get(id)?.emoji : undefined
  return (
    <Collapse open={shown}>
      {shown && <Peek g={g ?? null} fallback={emoji} key={`${id}:${c.open!.i}`} />}
    </Collapse>
  )
}

/** When a group's session got it: the first time one of its asks was sent there. Until: the next time another request
 *  went to that same session (what it did after that is someone else's). */
function windowOf(g: Group, all: Row[] | null): { since: number; until: number } {
  const mine = new Set(g.asks.map((a) => a.id))
  const since = Math.min(...g.asks.flatMap((a) => a.dispatches.filter((d) => d.session === g.session).map((d) => d.at)))
  const later = (all ?? []).filter((a) => !mine.has(a.id)).flatMap((a) => a.dispatches.filter((d) => d.session === g.session && d.at > since).map((d) => d.at))
  return { since, until: later.length ? Math.min(...later) : Infinity }
}

/** The four steps a request goes through, and where each reaction stands on them (❓ and 🤷 wear their own colour). */
const STAGE: Record<string, number> = { '👀': 1, '📤': 2, '🛠️': 3, '❓': 3, '☑️': 4, '✅': 4, '💬': 4, '🤷': 0 }

function StateBar({ emoji }: { emoji: string }) {
  const t = useT(TM)
  const at = STAGE[emoji] ?? 0
  const tone = emoji === '❓' ? ' ask' : emoji === '🤷' ? ' off' : emoji === '☑️' ? ' check' : at === 4 ? ' done' : ''
  return (
    <span className={`rq-state${tone}`}>
      <span className="rq-bar" aria-hidden>{[1, 2, 3, 4].map((i) => <i key={i} className={i < at || (i === at && at === 4 && emoji !== '☑️') ? 'on' : i === at ? 'now' : ''} />)}</span>
      <span className="rq-word">{t.state(emoji)}</span>
    </span>
  )
}

function Peek({ g, fallback }: { g: Group | null; fallback?: string }) {
  const t = useT(TM)
  const { snap } = useApp()
  const emoji = g?.reaction ?? fallback ?? ''
  const asks = g?.asks ?? []
  const first = asks[0]
  const s = g?.session ? snap.sessions.find((x) => x.id === g.session) : undefined
  const stopped = emoji === '✅' || emoji === '💬' || emoji === '☑️'
  // The result: what the session said back, and the commit that shows it (the newest of each, across the group).
  const ds = asks.flatMap((a) => a.dispatches.filter((d) => !g?.session || d.session === g.session))
  const report = [...ds].sort((a, b) => (b.reportAt ?? 0) - (a.reportAt ?? 0)).find((d) => d.report)?.report
  const evidence = ds.map((d) => d.evidence).filter(Boolean).at(-1)
  return (
    <div className="rq-peek" role="region" aria-label={first ? askLabel(first) : t.state(emoji)}>
      {first && (
        <div className="rq-head">
          <span className="rq-title">{askLabel(first)}</span>
          {asks.length > 1 && <span className="rq-more">+{asks.length - 1}</span>}
        </div>
      )}
      <StateBar emoji={emoji} />
      {emoji === '❓' && s?.attention && <p className="rq-result rq-clamp">{s.attention}</p>}
      {stopped && report && <Result text={report} commit={evidence} />}
      {g?.session && s && emoji !== '📤' && <Steps g={g} folded={stopped} working={s.status === 'working'} fallback={stopped && !report} />}
      {s && <p className="rq-links"><AppLink href={`/#s=${s.id}`} label={emoji === '❓' ? t.answer : t.open} /></p>}
    </div>
  )
}

/** The result, three lines at most until a tap; its commit in small under it. */
function Result({ text, commit }: { text: string; commit?: string }) {
  const [all, setAll] = useState(false)
  return (
    <div className="rq-result">
      <p className={all ? '' : 'rq-clamp'} onClick={() => setAll((v) => !v)}>{text}</p>
      {commit && <code className="rq-commit">{commit}</code>}
    </div>
  )
}

/** What says most about a stretch of work, first: a change beats a check, a check beats a read; a bare command last. */
const WEIGHT: Kind[] = ['write', 'edit', 'test', 'build', 'install', 'git', 'web', 'delegate', 'look', 'ask', 'search', 'read', 'plan', 'skill', 'message', 'wait', 'run', 'other']
/** A stretch's line: its two weightiest kinds of action, in the plain-steps words (« Editing the code, running tests »). */
function stretchLine(run: Message[], w: Record<string, unknown>): string {
  const word = (k: Kind) => String(k === 'read' || k === 'search' ? w.readMany : k === 'edit' ? w.editMany : k === 'write' ? w.writeMany : k === 'run' ? w.run : w[k] ?? w.other)
  const kinds = [...new Set(run.map(kindOf))].sort((a, b) => WEIGHT.indexOf(a) - WEIGHT.indexOf(b))
  const ideas = [...new Set(kinds.map(word))].slice(0, 2)
  return ideas.map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l)).join(', ')
}

/** One line per stretch of work between two things the session said: what it was doing, in a few plain words. */
interface Step { id: string; line: string; acts: Message[] }
export function stepsOf(msgs: Message[], w: Record<string, unknown>): Step[] {
  const out: Step[] = []
  let run: Message[] = []
  const flush = () => {
    if (!run.length) return
    const line = stretchLine(run, w)
    const last = out.at(-1)
    // The same line twice in a row is one stretch of work.
    if (last && last.line === line) last.acts.push(...run)
    else out.push({ id: run[0].id, line, acts: run })
    run = []
  }
  for (const m of msgs) {
    if (m.role === 'event') run.push(m)
    else flush()
  }
  flush()
  return out
}

/** Steps shown at once while it works; the earlier ones one tap away. */
const SHOWN = 5

/** What the session did for this request, as short plain lines: each opens on its actions (command and output). While
 *  it works, the live line spins at the bottom. Stopped, the lines fold under one toggle; with no report, the session's
 *  last words stand as the result. */
function Steps({ g, folded, working, fallback }: { g: Group; folded: boolean; working: boolean; fallback: boolean }) {
  const t = useT(TM)
  const w = useT(PM)
  const { snap } = useApp()
  const id = g.session!
  const [msgs, setMsgs] = useState<Message[] | null>(null)
  const [open, setOpen] = useState(!folded)
  const [earlier, setEarlier] = useState(false)
  useFollowFetch(id, snap.version, () => api.session(id), (d) => setMsgs(d.messages))
  const { since, until } = windowOf(g, ledger?.asks ?? null)
  // The live line only while the session still works on this request; after it, its steps are all finished.
  const live = working && until === Infinity
  // The brief that sent it is the request itself (its title says it): the session's own work only.
  const mine = useMemo(() => (msgs ?? []).filter((m) => m.at >= since - 2_000 && m.at < until && m.role !== 'user' && m.role !== 'orchestrator'), [msgs, since, until])
  const steps = useMemo(() => stepsOf(mine, w), [mine, w])
  const said = fallback ? [...mine].reverse().find((m) => m.role === 'assistant')?.text : undefined
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (el && live) el.scrollTop = el.scrollHeight
  }, [steps.length, open, live])
  if (!msgs) return null
  const hidden = earlier ? 0 : Math.max(0, steps.length - SHOWN)
  const list = (
    <div className="rq-steps" ref={box}>
      {hidden > 0 && <button type="button" className="rq-earlier" onClick={() => setEarlier(true)}>{t.earlier(hidden)}</button>}
      {steps.slice(hidden).map((st, i, all) => <StepLine key={st.id} step={st} live={live && i === all.length - 1} />)}
    </div>
  )
  return (
    <>
      {said && <Result text={said} />}
      {!steps.length ? null : !folded ? list : (
        <>
          <button type="button" className="rq-fold" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <Icon name="chevron" dir={open ? 'down' : 'right'} /> {t.steps(steps.length)}
          </button>
          <Collapse open={open}>{open && list}</Collapse>
        </>
      )}
    </>
  )
}

function StepLine({ step, live }: { step: Step; live: boolean }) {
  const w = useT(PM)
  return (
    <details className="rq-step">
      <summary>
        {live ? <span className="spin fluo"><Icon name="star" /></span> : <i className="rq-dot" aria-hidden />}
        <span className="text">{step.line}</span>
        {step.acts.length > 1 && <span className="rq-n">{step.acts.length}</span>}
      </summary>
      <div className="rq-acts">
        {step.acts.map((a) => (
          <details key={a.id} className="step-action">
            <summary className="step-head"><span className="text">{actionTitle(a, w)}</span></summary>
            <div className="step-raw">
              {a.toolDetails?.commands.length ? a.toolDetails.commands.map((c, i) => <pre key={i}>{c}</pre>) : <pre>{a.text}</pre>}
              {a.toolDetails?.output && <><div className="meta">{w.aResult}</div><pre>{a.toolDetails.output}</pre></>}
            </div>
          </details>
        ))}
      </div>
    </details>
  )
}
