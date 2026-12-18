// weevboss's conversation in weevils next. Every display rule is the app's: its message list (bits.tsx Messages: tool
// steps with their titles, briefs one tap from their spoken line, living links, diagrams, the window of recent
// messages), its scroll-follow (follow.ts useFollow), its working line, its composer and words (i18n). Added on top,
// only what is weevboss's own: its setup buttons, its reactions, find. How the thread moves (your message leaving the box,
// words coming in, a reply taking the place of its draft, what arrived while you read above) is the shared layer's,
// the same in a session and a side talk (src/ui/convo/, docs/conversation-life.md).
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { inlineThread } from './inline-data.ts'
import { InlineAnswers } from './inline-answers.tsx'
import { OutboxStatus } from '../../src/ui/outbox-status.tsx'
import { Chip, KeyChip, SetupChips, SetupComposer, SyncLine, useFlow, useWelcome, withoutStandIn } from '../../src/ui/setup.tsx'
import type { ChipId } from '../../src/ui/format.ts'
import type { Brick } from '../../shared/setup.ts'
import { AnimatePresence, motion } from 'motion/react'
import type { Message, ReplyTo } from '../../shared/api.ts'
import { Composer as AppComposer, Messages, Prose, ReactionSlot, ReplyQuote, sentPhotos, type Attachment } from '../../src/ui/bits.tsx'
import { StreamedDraft, held } from '../../src/ui/convo/thread.tsx'
import { Done, Presence, useTurnEnd } from '../../src/ui/convo/presence.tsx'
import { FollowDown, lastBand } from '../../src/ui/followdown.tsx'
import { draftQuote } from '../../src/ui/reply-quote.ts'
import { useThreadReactions } from './reactions.tsx'
import { FindBar } from './find.tsx'
import { PagePeek, peeksOf } from './page-peek.tsx'
import { NewResultsLine, ResultsDigest, useNewResults } from '../../src/ui/results.tsx'
// Pictures weevboss writes in its words (```status, ```meter, ```timeline, ```compare, ```cards): src/ui/blocks.tsx.
import '../../src/ui/blocks.tsx'
import { ownHosts } from '../../src/ui/own-hosts.ts'
import { flash, useFollow } from '../../src/ui/follow.ts'
import { useOlderMessages } from '../../src/ui/older-messages.ts'
import { threadSource } from '../../src/ui/askthread.tsx'
import { Ctx } from '../../src/ui/app-context.tsx'
import { visible } from './data.ts'
import { attachmentUrl, userCaption, userPhotos } from '../../src/ui/format.ts'
import { stillPending, words, type Pending } from './pending.ts'
import { LabList, LabSwitch, useLab } from './lab.tsx'
import { useReplySuggestions } from './suggest.ts'
import { api } from '../../src/api.ts'
import { useT } from '../../src/i18n/index.ts'
import LM from '../../src/i18n/lab.ts'
import { Weevil } from '../../src/ui/weevil.tsx'
import { WeevilEmpty, WeevilLoading } from '../../src/ui/loading.tsx'

/** weevboss's setup buttons, as in the app's weevboss band (bands.tsx): on the last message that carries each one,
 *  in its sentence ([[setup:x]]) or under it; a secret asked for is always a button. */
function bossChips(main: Message[]) {
  const lastWith = new Map<string, string>()
  for (const m of main) for (const c of m.chips ?? []) lastWith.set(c, m.id)
  return {
    after: (id: string) => {
      const m = main.find((x) => x.id === id)
      const list = (m?.chips ?? []).filter((c) => lastWith.get(c) === id && !m?.text.includes(`[[setup:${c}]]`))
      return list.length ? <SetupChips chips={list} /> : null
    },
    chip: (b: ChipId, id: string) => (b.startsWith('key:') ? <KeyChip name={b.slice(4)} /> : lastWith.get(b) === id ? <Chip brick={b as Brick} inline /> : null),
  }
}


/** Room left of the reading column, under the side rail: a reply's quote sits there, beside it, on a wide screen (the
 *  column never gets taller); too narrow, it stays beside the author's name. Its width in px, or 0. */
function useGutter(scroll: React.RefObject<HTMLDivElement | null>) {
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = scroll.current
    const thread = el?.querySelector<HTMLElement>('.nx-thread')
    if (!el || !thread || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const gutter = thread.getBoundingClientRect().left - el.getBoundingClientRect().left
      // The rail's buttons (56px) and a gap on each side stay clear.
      const room = Math.min(240, Math.floor(gutter - 56 - 2 * 16))
      setW(room >= 150 ? room : 0)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(thread)
    return () => ro.disconnect()
  }, [scroll])
  return w
}

export function Chat({ id, messages: thread, working: busy, draft, draftReplyTo, author, placeholder, label, empty, loading, send, everything = false, stoppable = true, queued = false, queue }: {
  id: string | null
  messages: Message[] | null
  working: boolean
  /** The words being written, before the message lands (weevboss's thread: the server streams them). */
  draft?: string
  /** The message those words answer (the running turn's): quoted while messages of yours wait under it. */
  draftReplyTo?: ReplyTo
  author: string
  placeholder: string
  label: string
  empty?: string
  loading?: boolean
  send: (text: string, files?: Attachment[]) => Promise<unknown>
  /** Every message, never the window of recent ones (a search in the thread is open). */
  everything?: boolean
  /** Its server can stop the turn under way (false: an older weevilsd, no stop sign). */
  stoppable?: boolean
  /** A personal message waits behind the current turn (Snapshot.mainWaiting). */
  queued?: boolean
  /** Your messages the server has and the thread does not yet (Snapshot.mainWaiting): those that wait behind the turn
   *  under way (Message.queued) and the one being read now. */
  queue?: Message[]
}) {
  // The name over a reply: none in weevboss's own thread (only weevboss talks there).
  const who = id === null && author === 'weevboss' ? '' : author
  const scroll = useRef<HTMLDivElement>(null)
  // The first run is this conversation and nothing else, as in the app (setup.tsx): a new install lands here (weevboss's
  // screen is next's first one), the hello is asked for and shown being written, never preceded by its stand-in line;
  // a setup's questions take the place of the field, one at a time, masked for a secret.
  const greeting = useWelcome()
  const flow = useFlow()
  // Scrolling back brings the older part, page by page (src/ui/older-messages.ts): the snapshot only has the last 40.
  const { messages: fullThread, older } = useOlderMessages(id, thread, !greeting)
  const messages = useMemo(() => (fullThread ? withoutStandIn(fullThread, greeting) : fullThread), [fullThread, greeting])
  const working = busy || greeting
  const shown = useMemo(() => (messages ?? []).filter(visible).slice(-60), [messages])
  // weevboss's thread: each reaction opens what is being done with that message, under it (reactions.tsx).
  const rx = useThreadReactions(id === null ? messages : null)
  // weevboss's thread: find (find.tsx), always at its bottom right; searching or stepping back shows the whole thread.
  const [finding, setFinding] = useState(false)
  const threadEl = useCallback(() => scroll.current?.querySelector<HTMLElement>('.nx-thread') ?? null, [])
  // weevboss's thread: a passage selected is asked about with the messages around it, and « explain » opens a side
  // talk where weevboss answers (askthread.tsx threadSource, select.tsx).
  const inlineTalks = useContext(Ctx)?.snap.sideTalks
  const inlineKnown = useMemo(() => id === null ? (inlineTalks ?? []).filter((x) => x.inline).flatMap((x) => x.turns.filter((t) => t.who === 'you').map((t) => ({ id: t.key ?? '', role: 'user' as const, text: t.text, at: t.at }))) : [], [inlineTalks, id])
  const mainSearch = useContext(Ctx)?.snap.mainSearch
  const mainDoing = useContext(Ctx)?.snap.mainDoing
  const me = useContext(Ctx)?.snap.config.userName || 'user'
  const source = useRef({ messages: [] as Message[], info: { title: 'weevboss', tool: 'weevboss' }, me })
  source.current = { messages: id===null?inlineThread(messages??[],inlineTalks??[]):messages??[], info: { title: 'weevboss', tool: 'weevboss' }, me }
  useEffect(() => {
    const el = id === null ? threadEl() : null
    return el ? threadSource(el, () => source.current) : undefined
  }, [id, threadEl])
  const boss = (main: Message[]) => {
    const chips = bossChips(main)
    // The page a reply links, shown under it (page-peek.tsx): on the newest replies only.
    const peeks = peeksOf(main, ownHosts())
    return { ...chips, after: (mid: string) => <><InlineAnswers root={mid} />{rx.peek(mid)}{chips.after(mid)}{peeks.has(mid) && <PagePeek path={peeks.get(mid)!} />}</> }
  }
  const [pending, setPending] = useState<Pending[]>([])
  // The thread and, after it, what the server holds of yours that is not in it yet (it waits behind the turn under
  // way, or is being read): a stand-in gives its place to the server's copy, whichever of the two comes first.
  const known = useMemo(() => (messages && queue?.length ? [...messages, ...held(queue)] : messages), [messages, queue])
  // Your message, once the server has it, takes the place of its stand-in without moving again.
  useLayoutEffect(() => {
    if (!pending.length) return
    const left = stillPending(pending, [...(known ?? []), ...inlineKnown])
    if (left.length !== pending.length) setPending(left)
  }, [known, inlineKnown]) // eslint-disable-line react-hooks/exhaustive-deps
  // Your messages on their way are in the thread like the others, at its end (bits.tsx Messages draws a stand-in and
  // lets the server's copy take its place without a move).
  // Read against the thread in the same paint: the copy arrives and its stand-in leaves together, never both on screen.
  const withMine = useMemo(() => {
    const onWay = known && pending.length ? stillPending(pending, [...known, ...inlineKnown]) : []
    return known && onWay.length ? [...known, ...onWay.map((p) => ({ id: `pending-${p.key}`, role: 'user' as const, text: p.text, at: p.at ?? 0, photos: p.photos, accepted: p.accepted, behind: p.behind }))] : known
  }, [known, pending, inlineKnown])
  const last = shown.at(-1)
  // While the digest of new results is unfolded, the thread holds still on it (what arrives is said by the down sign).
  const [digest, setDigest] = useState<{ id: string }[] | null>(null)
  const follow = useFollow(scroll, true, 120, `${last?.id}:${last?.text.length}:${pending.length}:${working}:${draft?.length ?? 0}:${inlineTalks?.filter((x) => x.inline).map((x) => `${x.turns.length}:${x.draft?.length ?? 0}`).join("|")}`, !!digest)
  useEffect(() => setPending([]), [id])
  const waiting = working || pending.length > 0
  // A long turn that ends while you look says so for a moment, where the line at work was (convo/presence.tsx).
  const turn = useTurnEnd(working)
  const draftQ = draftQuote(messages ?? [], draftReplyTo, pending.length)
  const quoteW = useGutter(scroll)
  // weevboss's thread: what came back and was not seen yet (src/ui/results.tsx), counted on a line over the thread; a
  // tap unfolds it at the thread's end, the ones it held then, so a card seen does not slip away under the finger.
  const fresh = useNewResults()
  const digestEl = useRef<HTMLDivElement>(null)
  const toggleDigest = () => setDigest((d) => (d ? null : fresh.map((i) => ({ id: i.id }))))
  useEffect(() => {
    if (!digest) return
    // After the thread's own follow has settled on its end: the digest's start comes to the top.
    const t = setTimeout(() => digestEl.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 150)
    return () => clearTimeout(t)
  }, [digest])

  // The onboarding lab, when this instance runs it (next/src/lab.tsx): on weevboss's screen only.
  const lab = useLab()
  const remarking = id === null && lab.on
  const lt = useT(LM)
  const findRow = id === null && !(flow && !remarking)
  const goDown = () => {
    follow.toEnd()
    // Once the glide has landed: « here it is ».
    window.setTimeout(() => flash(lastBand(scroll.current)), 520)
  }

  // weevboss's thread: replies it suggests, inside the empty box (./suggest.ts), when this install has them on.
  const replies = useReplySuggestions(id === null && !remarking && !flow ? messages : null, working || pending.length > 0, id === null)

  const submit = async (text: string, files?: Attachment[]) => {
    if (remarking) {
      // A remark about the onboarding, with what the screen shows: never a newcomer's message.
      const context = shown.slice(-10).map((m) => `${m.role === 'user' ? 'newcomer' : 'weevboss'}: ${m.text}`)
      await api.labRemark(text, context, files?.map((f) => ({ name: f.name, type: f.type, data: f.data })))
      return
    }
    if (id === null) replies.onSent(text)
    const key = crypto.randomUUID()
    // A capture comes as its path in the library and what it shows (held-capture.ts): the stand-in shows it as the thread
    // will, its picture and your words only.
    const typed = userCaption(text)
    const photos = [...userPhotos(text).map((p) => ({ url: attachmentUrl(p), name: p.split('/').at(-1) ?? '' })), ...sentPhotos(files ?? [])]
    const seen = new Set([...(known ?? []), ...inlineKnown].filter((m) => m.role === 'user').map((m) => m.id))
    const waited = (queue ?? []).filter((m) => m.role === 'user').map((m) => words(m.text))
    if (typed || photos.length) setPending((p) => [...p, { key, text: typed, photos, known: seen, waited, at: Date.now(), behind: busy }])
    navigator.vibrate?.(8)
    follow.toEnd()
    try {
      await send(text, files)
      // The server has it: its bubble is whole, even before the thread shows the server's own copy.
      setPending((p) => p.map((x) => (x.key === key ? { ...x, accepted: true } : x)))
    } catch (e) {
      setPending((p) => p.filter((x) => x.key !== key))
      throw e
    }
  }

  // The stop of this conversation's turn under way: the stop sign in the box, and « send now » on a message that waits
  // (the runtime then reads what waited: docs/conversation-life.md).
  const stopTurn = busy && stoppable && !remarking ? () => (id === null ? api.mainStop() : api.key(id, 'esc').then(() => undefined)) : undefined
  // Its words as they are written, between the thread and your messages that are not in it yet (Messages' `draft`).
  // Not held by any exit animation: the reply takes this place in the same paint and carries on from the same word
  // (src/ui/convo/live.tsx). As fresh as the open stream brings them, a few words at a time (src/ui/convo/drafts.ts):
  // only this bubble is drawn again as they come, never the thread.
  const draftSlot = waiting ? (
    <StreamedDraft k={id === null ? 'main' : `chat:${id}`} snap={draft} conv={id ?? 'main'} frame={(words) => (
      <div className="msg band draft">
        {/* weevboss's own thread (id null): no name over its reply, as on its finished messages. */}
        <div className="in">{draftQ ? <span className="who-line">{who && <span className="who">{who}</span>}<ReplyQuote quote={draftQ} /></span> : who && <span className="who">{who}</span>}{words}</div>
      </div>
    )}>
      {(part) => <Prose text={part} />}
    </StreamedDraft>
  ) : null

  return (
    <>
      {id === null && <NewResultsLine count={fresh.length} open={!!digest} onToggle={toggleDigest} />}
      <div className="nx-scroll" ref={scroll}>
        <div className={quoteW ? 'nx-thread gutter' : 'nx-thread'} style={quoteW ? ({ '--quote-w': `${quoteW}px` } as React.CSSProperties) : undefined}>
          {loading && <WeevilLoading kind="messages" />}
          {!loading && !working && shown.length === 0 && !pending.length && empty && <WeevilEmpty label={empty} />}
          {id === null && greeting && !loading && !shown.length && !pending.length && <Weevil walking className="wv-welcome" />}
          {messages && rx.wrap(
            <ReactionSlot.Provider value={id === null ? rx.slot : null}>
              <Messages messages={withMine ?? messages} author={author} working={working} everything={everything || finding} older={older} {...(id === null ? boss(messages) : {})}
                onNow={stopTurn} draft={draftSlot} />
            </ReactionSlot.Provider>,
          )}
          {id === null && digest && (
            <div ref={digestEl} className="msg band nx-digest"><div className="in"><ResultsDigest list={digest} /></div></div>
          )}
          {id === null && <SyncLine />}
          {/* The line at work keeps its place at the foot of the thread, someone working or not: nothing in the thread
              moves when a turn starts or ends. */}
          <div className="nx-working working nx-presence">
            {/* Only while it really works: a message on its way says so itself (lighter until the server has it). */}
            <AnimatePresence initial={false} mode="wait">
              {working ? (
                <motion.div key="working" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}>
                  <Presence search={id === null && busy ? mainSearch : undefined} doing={id === null && busy ? mainDoing : undefined} author={author} writing={!!draft} queued={queued} />
                </motion.div>
              ) : turn.done ? (
                <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                  <Done tookMs={turn.tookMs} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
          <OutboxStatus scope={id === null ? '/api/main' : `/api/sessions/${encodeURIComponent(id)}/`} />
        </div>
      </div>
      {/* Something arrived under what you read: in weevboss's thread the find row's back sign turns into a down arrow
          over the box (never over the thread's words); elsewhere said at the foot of the thread. One tap glides down. */}
      {!findRow && <div className="nx-more"><FollowDown show={follow.behind} body={scroll} toEnd={follow.toEnd} /></div>}
      {/* A setup question owns the box (setup.tsx SetupComposer): no find signs over it meanwhile. */}
      {findRow && <div className="nx-find-row"><FindBar thread={threadEl} onActive={setFinding} down={{ show: follow.behind, go: goDown }} /></div>}
      <div className={`nx-composer${remarking ? ' lab-on' : ''}`}>
        {remarking && lab.state && <LabList state={lab.state} />}
        <div className="lab-field">
        {id === null && lab.state && <LabSwitch on={lab.on} busy={lab.busy} toggle={lab.toggle} />}
        {flow && id === null && !remarking ? <SetupComposer /> : (
        <AppComposer multiline voice voiceSends={id === null} sayErrors draftKey={remarking ? 'lab:remark' : `session:${id ?? '__main'}`} placeholder={remarking ? lt.remark : placeholder} label={remarking ? lt.remark : label}
          captureTo={{ to: id ?? 'weevboss', feedback: id === null }}
          onSend={(text) => submit(text).then(() => undefined)} onAttach={(text, files) => submit(text, files).then(() => undefined)}
          onStop={stopTurn} suggest={id === null && !remarking ? replies.suggest : undefined} lens={id === null && !remarking ? replies.lens : undefined} />
        )}
        </div>
      </div>
    </>
  )
}
