// A proposal page (shared/proposal.ts, docs/LINKS.md « Proposals »): a pitch, a set of options, any choice that is the
// person's, drawn by the app itself in place, never a frame or another tab. Read at a glance: the page's one line of
// why, then each option as one plain line with what it gives, a box to tick and, quietly, what it costs. « Explain »
// unfolds the option right there: what its author wrote, and a box to ask a follow-up, answered by the session that
// wrote the page (a fork of it, server/proposals.ts explain) or by weevboss when that session is gone. One action at
// the bottom: « Build the N I ticked », sent back to whoever asked. Afterwards each option says where it really
// stands (chosen, building, done and verified, not now), read from the ledger and the sessions, never typed by anyone.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SideTalkView } from '../../shared/api.ts'
import type { PageKind } from '../../shared/pages'
import type { ProposalItemView, ProposalView } from '../../shared/proposal'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/proposal'
import { useApp } from './app-context'
import { Collapse, Composer, Prose } from './bits'
import { Icon } from './icons'
import { StreamedDraft } from './convo/thread'
import { WebPage } from './living-link'
import { PageDelete } from './page-delete'
import { Shell } from './shell'
import './proposal.css'

/** The colour of the pages band (next/src/pages.tsx PAGES_SLOT): a proposal page is one of the person's pages. */
const SLOT = 'p10'
const buzz = () => navigator.vibrate?.(8)

/** What this device ticked on a page and has not sent yet: kept across a reload or a trip back. */
const TICKS = (slug: string) => `weevils-proposal-ticks:${slug}`
function readTicks(slug: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(TICKS(slug)) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function saveTicks(slug: string, ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(TICKS(slug), JSON.stringify(ids))
    else localStorage.removeItem(TICKS(slug))
  } catch { /* no storage */ }
}

/** The page's kind as the server knows it: a link written before a page became a proposal still opens it as one. */
let known: Map<string, PageKind> | null = null
let asking: Promise<void> | null = null
function useKnownKind(slug: string, given: PageKind): PageKind | null {
  const [, redraw] = useState(0)
  useEffect(() => {
    if (given === 'proposal' || known) return
    asking ??= fetch('/api/pages', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pages?: { slug: string; kind: PageKind }[] } | null) => { known = new Map((d?.pages ?? []).map((p) => [p.slug, p.kind])) })
      .catch(() => { known = new Map() })
    void asking.then(() => redraw((n) => n + 1))
  }, [given])
  // Not known yet (one read per app load): nothing for that instant rather than a frame that would vanish.
  if (given === 'proposal') return given
  return known ? known.get(slug) ?? given : null
}

/** One of weevils' pages, in the app: a proposal drawn here, any other in its frame (src/ui/living-link.tsx). */
export function PageInApp({ path, title, pageKind }: { path: string; title: string; pageKind: PageKind }) {
  const slug = path.split('/').filter(Boolean).pop() ?? ''
  const kind = useKnownKind(slug, pageKind)
  if (!kind) return null
  return kind === 'proposal' ? <ProposalPage slug={slug} title={title} /> : <WebPage path={path} title={title} pageKind={pageKind} />
}

/** The page, fresh: read at once, then again as the app's snapshot moves (an item's session working, a commit landed). */
function useProposal(slug: string): { view: ProposalView | null; gone: boolean; set: (v: ProposalView) => void } {
  const { snap } = useApp()
  const [view, setView] = useState<ProposalView | null>(null)
  const [gone, setGone] = useState(false)
  const last = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revision = useRef(0)
  const applied = useRef(0)
  const load = useCallback(() => {
    const read = ++revision.current
    last.current = Date.now()
    api.proposal(slug).then((v) => {
      if (read <= applied.current) return
      applied.current = read
      setView(v)
      setGone(false)
    }, (e: { status?: number }) => {
      if (read === revision.current && e?.status === 404) {
        applied.current = read
        setGone(true)
      }
    })
  }, [slug])
  useEffect(() => {
    // At most once a second, the last change always read.
    const wait = 1000 - (Date.now() - last.current)
    if (wait <= 0) return void load()
    if (!timer.current) timer.current = setTimeout(() => { timer.current = null; load() }, wait)
  }, [snap.now, load]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return { view, gone, set: v => { applied.current = ++revision.current; setView(v) } }
}

const hhmm = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function ProposalPage({ slug, title }: { slug: string; title: string }) {
  const t = useT(M)
  const { snap, push } = useApp()
  const { view, gone, set } = useProposal(slug)
  const [ticked, setTicked] = useState<string[]>(() => readTicks(slug))
  const [open, setOpen] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState('')
  // Only what can still be chosen stays ticked (sent, or under way since on another device: not ticked any more).
  const tickable = (i: ProposalItemView) => i.state === 'proposed' || i.state === 'declined'
  const picked = view ? ticked.filter((id) => view.items.some((i) => i.id === id && tickable(i))) : ticked
  useEffect(() => saveTicks(slug, picked), [slug, picked.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => {
    buzz()
    setErr('')
    setTicked((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))
  }
  const send = async () => {
    if (!picked.length || sending) return
    buzz()
    setSending(true)
    setErr('')
    try {
      set(await api.proposalSend(slug, picked))
      setTicked([])
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const talks = useMemo(() => new Map([...(snap.sideTalks ?? []), ...(snap.sessionTalks ?? [])].map((x) => [x.id, x])), [snap.sideTalks, snap.sessionTalks])
  const who = view ? (view.from.label === 'weevboss' ? t.boss : `« ${view.from.label} »`) : ''
  const foot = view && (
    <div className="pp-foot">
      {err && <p className="pp-err" role="alert">{err}</p>}
      {picked.length ? (
        <button type="button" className="pp-build" onClick={() => void send()} disabled={sending}>{sending ? t.sending : t.build(picked.length)}</button>
      ) : (
        <p className="pp-hint">{view.sent ? t.sentTo(view.sent.to === 'boss' ? t.boss : who, hhmm(view.sent.at)) : t.goesAhead(view.items.find((i) => i.recommended)?.title ?? '')}</p>
      )}
    </div>
  )
  return (
    <Shell slot={SLOT} kicker={t.kicker} title={view?.title ?? title} scrollHeading foot={foot} actions={<PageDelete slug={slug} />}>
      <div className="in pp">
        {gone && <p className="pp-why">{t.gone}</p>}
        {view && (
          <>
            <p className="pp-why">{view.why}</p>
            <p className="pp-from">
              {view.from.session ? <button type="button" onClick={() => push({ kind: 'session', id: view.from.session! })}>{t.from(who, view.items.length)}</button> : t.from(who, view.items.length)}
            </p>
            <ul className="pp-cards">
              {view.items.map((i) => (
                <Item key={i.id} slug={slug} item={i} ticked={picked.includes(i.id)} onTick={() => toggle(i.id)} unfolded={open.includes(i.id)}
                  onFold={() => setOpen((v) => (v.includes(i.id) ? v.filter((x) => x !== i.id) : [...v, i.id]))}
                  talk={i.talk ? talks.get(i.talk) : undefined} toBoss={view.sent?.to === 'boss'} />
              ))}
            </ul>
          </>
        )}
      </div>
    </Shell>
  )
}

/** One option, one card: the recommended one says so, a tap picks it (no box to tick, no « ? »); under it, quietly,
 *  where it stands and a word to know more. */
function Item({ slug, item: i, ticked, onTick, unfolded, onFold, talk, toBoss }: {
  slug: string
  item: ProposalItemView
  ticked: boolean
  onTick: () => void
  unfolded: boolean
  onFold: () => void
  talk?: SideTalkView
  toBoss: boolean
}) {
  const t = useT(M)
  const { push } = useApp()
  const canTick = i.state === 'proposed' || i.state === 'declined'
  const checked = canTick ? ticked : i.state !== 'proposed'
  // Asked here and not back yet from the server: shown at once.
  const [asked, setAsked] = useState<{ text: string; at: number }[]>([])
  const [askErr, setAskErr] = useState('')
  const started = useRef(false)
  const ask = useCallback(async (text?: string) => {
    setAskErr('')
    if (text) setAsked((v) => [...v, { text, at: Date.now() }])
    try {
      await api.proposalExplain(slug, i.id, text)
    } catch (e) {
      setAskErr((e as Error).message)
      if (text) setAsked((v) => v.filter((x) => x.text !== text))
    }
  }, [slug, i.id])
  const fold = () => {
    onFold()
    // Nothing written about it: the first unfolding asks for the explanation.
    if (!unfolded && !i.details && !i.talk && !started.current) {
      started.current = true
      void ask()
    }
  }
  const state = i.state === 'proposed' ? null : (
    <StateLine item={i} toBoss={toBoss} open={i.session ? () => push({ kind: 'session', id: i.session! }) : undefined} />
  )
  const more = !!i.details || i.state === 'proposed' || !!i.talk
  return (
    <li className={`pp-card s-${i.state}${checked ? ' on' : ''}${i.live ? ' live' : ''}`}>
      {/* The whole card is the choice: a tap picks it, again unpicks it. Picked, it takes the ink (src/ui/proposal.css). */}
      <button type="button" className="pp-pick" aria-pressed={checked} aria-disabled={!canTick} aria-label={t.tick(i.title)} onClick={canTick ? onTick : fold}>
        {i.recommended && <span className="pp-rec">{t.recommended}</span>}
        <span className="pp-title">{i.title}</span>
        <span className="pp-what">{i.what}</span>
        {i.state === 'proposed' && i.cost && <span className="pp-cost">{i.cost}</span>}
        <span className="pp-mark" aria-hidden><Icon name="check" /></span>
      </button>
      {(state || more) && (
        <p className="pp-meta">
          {state}
          {more && <button type="button" className="pp-explain" aria-expanded={unfolded} onClick={fold}>{unfolded ? t.hide : t.explain}</button>}
        </p>
      )}
      <Collapse open={unfolded}>
        <div className="pp-fold">
          {state && i.cost && <p className="pp-cost-full">{i.cost}</p>}
          {i.details && <Prose text={i.details} />}
          <Talk talk={talk} words={i.talkWords} asked={asked} waiting={!i.details && !talk && started.current && !askErr} />
          {askErr && <p className="pp-err" role="alert">{askErr}</p>}
          <div className="pp-ask">
            <Composer placeholder={t.ask} label={t.ask} draftKey={`proposal:${slug}:${i.id}`} onSend={(text) => void ask(text)} sayErrors />
          </div>
        </div>
      </Collapse>
    </li>
  )
}

/** Where a chosen option stands, in plain words; the session doing it opens with a tap. */
function StateLine({ item: i, toBoss, open }: { item: ProposalItemView; toBoss: boolean; open?: () => void }) {
  const t = useT(M)
  // Older servers labelled every failed attempt as attention, even after a retry.
  const legacy = i.state === 'building' && !i.live && i.attention !== 'question'
  const head = i.live ? t.state(i.state) : legacy ? t.state('review') :
    i.attention === 'question' ? t.needsYou : i.attention === 'failed' ? t.followUp : t.state(i.state)
  const rest = legacy || (i.live && i.attention) ? '' :
    i.attention === 'question' ? i.note || t.reply :
    i.state === 'chosen' ? (toBoss ? t.withBoss : t.waiting)
    : i.state === 'done' ? [i.commit ? t.verified(i.commit) : '', i.note ?? ''].filter(Boolean).join(' · ')
    : i.note ?? ''
  const words = (
    <>
      {i.live && <span className="pp-pulse on" aria-hidden />}
      <strong>{head}</strong>
      {rest && <span className="pp-note"> · {rest}</span>}
    </>
  )
  return open ? <button type="button" className={`pp-state${i.attention && !legacy && !i.live ? ' attention' : ''}`} onClick={open}>{words}</button> : <span className="pp-state">{words}</span>
}

/** The explanation: the answers and your follow-ups. Its first message carries the page around the option and is never
 *  shown; when a follow-up of yours opened it, your words are (`words`). */
function Talk({ talk, words, asked, waiting }: { talk?: SideTalkView; words?: string; asked: { text: string; at: number }[]; waiting: boolean }) {
  const t = useT(M)
  const all = talk?.turns ?? []
  const shown = all.slice(all[0]?.who === 'you' ? 1 : 0)
  const turns = words && all[0]?.who === 'you' ? [{ ...all[0], text: words }, ...shown] : shown
  // Yours until the server shows it back.
  const mine = asked.filter((a) => !all.some((x) => x.who === 'you' && x.at >= a.at - 60_000 && x.text.includes(a.text)))
  const working = !!talk?.working || waiting || mine.length > 0
  return (
    <div className="pp-talk" aria-live="polite">
      {turns.map((x, n) => x.who === 'you'
        ? <p key={n} className="pp-q">{x.text}</p>
        : x.kind === 'failed' && !x.text ? <p key={n} className="pp-dim">{t.noAnswer}</p>
        : <div key={n} className="pp-a"><Prose text={x.text} /></div>)}
      {mine.map((a) => <p key={a.at} className="pp-q">{a.text}</p>)}
      {/* Its answer as it is written, read from the open stream like every draft (convo/drafts.ts). */}
      {working && talk?.draft && (
        <StreamedDraft k={`side:${talk.id}`} snap={talk.draft} conv={`side:${talk.id}`} frame={(words) => <div className="pp-a">{words}</div>}>
          {(part) => <Prose text={part} />}
        </StreamedDraft>
      )}
      {working && (talk?.draft ? null : <p className="pp-dim pp-thinking"><span className="pp-dots" aria-hidden><i /><i /><i /></span>{talk?.doing ?? t.thinking}</p>)}
    </div>
  )
}
