// weevboss's thread: a reaction is a request you can follow (docs/next-interaction.md « follow, find, talk aside »).
// The emoji on your message (server/reactions.ts) is a button: a tap opens, right under the message, what is being done
// with it: the request's short title and where it stands, then what its session did for it, in the thread's own plain
// steps (each opens on its command and output). Done, the result comes first and the steps fold under it. A message
// that became requests for several sessions wears one emoji per session (shared/reactions.ts reactionGroups), three at
// most. Read from the request ledger (GET /api/boss/ledger), fetched once and again only when a reaction moves.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Message, Snapshot } from '../../shared/api.ts'
import type { LedgerView } from '../../shared/ledger.ts'
import { fromSrc, messageReaction, reactionGroups, type ReactionGroup } from '../../shared/reactions.ts'
import { api } from '../../src/api.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import { Collapse, Messages } from '../../src/ui/bits.tsx'
import { useApp } from '../../src/ui/app-context.tsx'
import { AppLink } from '../../src/ui/living-link.tsx'
import { askLabel } from '../../src/ui/requests.tsx'
import { useFollowFetch } from '../../src/ui/newest.ts'
import { Icon } from '../../src/ui/icons.tsx'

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
  const by = new Map(snap.sessions.map((s) => [s.id, s.status]))
  return (id: string) => by.get(id)
}

/** For each message you wrote that wears a reaction: its emojis. Several only when its requests went to several
 *  sessions and its reaction is the ledger's own (an emoji an agent set by hand stays the only one). */
export function marksOf(messages: Message[], asks: Row[] | null, snap: Snapshot): Map<string, Marks> {
  const out = new Map<string, Marks>()
  const status = statusOf(snap)
  for (const m of messages) {
    if (m.role !== 'user' || !m.reaction) continue
    const mine = asks?.filter((a) => fromSrc(m.id, a.src)) ?? []
    const groups = reactionGroups(mine, status)
    const ledgers = messageReaction(mine, status) === m.reaction
    if (groups.length > 1 && ledgers) out.set(m.id, { groups, emoji: m.reaction })
    else out.set(m.id, { emoji: m.reaction, groups: [mine.length ? { asks: mine, reaction: m.reaction as Group['reaction'], ...(groups.length === 1 && groups[0].session ? { session: groups[0].session } : {}) } : null] })
  }
  return out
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
        const emoji = g?.reaction ?? m.reaction ?? ''
        const on = c?.open?.id === m.id && c.open.i === i
        const title = g?.asks[0] ? askLabel(g.asks[0]) : t.state(emoji)
        return (
          <button key={i} type="button" className={`reaction-btn${on ? ' on' : ''}`} aria-expanded={on} aria-label={`${t.peekOf(title)} · ${t.state(emoji)}`}
            onClick={(e) => { e.stopPropagation(); c?.toggle({ id: m.id, i }) }}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span key={emoji} className="reaction-emoji" aria-hidden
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

function Peek({ g, fallback }: { g: Group | null; fallback?: string }) {
  const t = useT(TM)
  const { snap } = useApp()
  const emoji = g?.reaction ?? fallback ?? ''
  const asks = g?.asks ?? []
  const first = asks[0]
  const s = g?.session ? snap.sessions.find((x) => x.id === g.session) : undefined
  const done = emoji === '✅' || emoji === '💬'
  // The result: what the session said back, and the commit that shows it (the newest of each, across the group).
  const ds = asks.flatMap((a) => a.dispatches.filter((d) => !g?.session || d.session === g.session))
  const report = [...ds].sort((a, b) => (b.reportAt ?? 0) - (a.reportAt ?? 0)).find((d) => d.report)?.report
  const evidence = ds.map((d) => d.evidence).filter(Boolean).at(-1)
  const note = asks.map((a) => a.note).filter(Boolean).at(-1)
  return (
    <div className="rq-peek" role="region" aria-label={first ? askLabel(first) : t.state(emoji)}>
      <div className="rq-head">
        <span className="rq-title">{first ? askLabel(first) : t.state(emoji)}</span>
        {asks.length > 1 && <span className="rq-more"> {t.more(asks.length - 1)}</span>}
        {first && <span className="rq-state"> · {t.state(emoji)}</span>}
      </div>
      {done && (report || evidence) && (
        <div className="rq-result">
          {report && <p>{report}</p>}
          {evidence && <p className="meta">{t.commit(evidence)}</p>}
        </div>
      )}
      {g?.session && s ? (
        <Trace g={g} folded={done} working={s.status === 'working'} />
      ) : (
        // Never sent to a session: answered right in the thread, or still being read; a session since gone: its note.
        // (Answered in the thread: the answer is right under the message, its line says so; nothing more.)
        !done && (first || emoji === '👀') && <p className="rq-note">{note ?? t.reading}</p>
      )}
      {g?.session && s && (
        <p className="rq-links"><AppLink href={`/#s=${s.id}`} label={emoji === '❓' ? t.answer : t.open} /></p>
      )}
    </div>
  )
}

/** What the session did for this request, in the thread's own plain steps: its words and, a tap on them, the actions
 *  that led there (each opens on its command and output). While it works, the live step stays in view at the bottom. */
function Trace({ g, folded, working }: { g: Group; folded: boolean; working: boolean }) {
  const t = useT(TM)
  const { snap } = useApp()
  const id = g.session!
  const [msgs, setMsgs] = useState<Message[] | null>(null)
  const [open, setOpen] = useState(!folded)
  useFollowFetch(id, snap.version, () => api.session(id), (d) => setMsgs(d.messages))
  const { since, until } = windowOf(g, ledger?.asks ?? null)
  // The brief that sent it is the request itself (its title says it): the session's own work only.
  const mine = useMemo(() => (msgs ?? []).filter((m) => m.at >= since - 2_000 && m.at < until && m.role !== 'user' && m.role !== 'orchestrator').slice(-60), [msgs, since, until])
  const said = mine.filter((m) => m.role === 'assistant').length
  const box = useRef<HTMLDivElement>(null)
  // Live: the newest step stays in view, unless you scrolled up to read.
  const stuck = useRef(true)
  useLayoutEffect(() => {
    const el = box.current
    if (el && stuck.current) el.scrollTop = el.scrollHeight
  }, [mine.length, open])
  const tool = snap.sessions.find((x) => x.id === id)?.tool ?? 'claude'
  const body = !msgs ? <p className="rq-note meta">{t.loading}</p> : !mine.length ? <p className="rq-note">{t.nothingYet}</p> : (
    <div className="rq-trace" ref={box} onScroll={(e) => { const el = e.currentTarget; stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
      <Messages messages={mine} author={tool} working={working} session plain />
    </div>
  )
  if (!folded) return body
  return (
    <>
      <button type="button" className="rq-fold" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="chevron" dir={open ? 'down' : 'right'} /> {t.did(said)}
      </button>
      <Collapse open={open}>{open && body}</Collapse>
    </>
  )
}

