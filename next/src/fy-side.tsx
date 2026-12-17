// For you on a wide screen (2026-12-02, docs/next-interaction.md « For you on a computer »): the posts step a little to
// the right, and in the room this frees on their left, the conversation behind the post being read runs as plain
// floating text (no bubble, no box, each speaker's name in bold), fading out at the top, with the app's own box to
// write in at its foot. What you write there goes to that same conversation: the session the post came from, or
// weevboss when the post is its own. Its answer comes into the flow right there. A post with no conversation behind
// it leaves the left empty. A phone, or a pane too narrow (side talks open beside it), keeps For you as it is.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Message, Session } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { withoutMachinePrefix } from '../../shared/machine-prefix.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { Composer as AppComposer, Prose, UserPhotos, sentPhotos, spring, useAuthors, type Attachment } from '../../src/ui/bits.tsx'
import { Reply, StreamedDraft, useWatched } from '../../src/ui/convo/thread.tsx'
import { Presence } from '../../src/ui/convo/presence.tsx'
import { namesVoice } from '../../src/ui/convo/speakers.ts'
import { ForYouSide, PostLimits, postChoices, replyToPost, shortTitle } from '../../src/ui/foryou.tsx'
import { itemSlot, useForYou } from '../../src/ui/foryou-store.ts'
import { useFollow } from '../../src/ui/follow.ts'
import { useThread } from '../../src/ui/thread-load.ts'
import { userCaption, userPhotos, userText } from '../../src/ui/format.ts'
import { Icon } from '../../src/ui/icons.tsx'
import { useLang, useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/foryou.ts'
import BM from '../../src/i18n/bits.ts'
import SR from '../../src/i18n/side-rows.ts'
import { api } from '../../src/api.ts'
import { visible } from './data.ts'
import { stillPending, type Pending } from './pending.ts'

/** From this width of For you's own pane, the conversation sits beside the posts. */
export const WIDE = 1000
/** How much of a conversation the side shows: its latest messages (it scrolls back through them). */
const SHOWN = 30

/** The conversation behind a post: where a word written about it goes (server/foryou.ts reply). box: it takes a
 *  message (a session whose channel is down shows its words only). */
export type Conv = { kind: 'session'; id: string; box: boolean } | { kind: 'boss'; box: true }

export function conversationOf(item: ForYouItem, sessions: readonly Pick<Session, 'id'>[]): Conv | null {
  // A talk is its own conversation, in its card (src/ui/talk-card.tsx): nothing runs beside it.
  if (item.kind === 'mail' || item.kind === 'talk' || item.talk) return null
  if (item.reply === 'boss') return { kind: 'boss', box: true }
  if (item.sessionId && (item.reply === 'session' || sessions.some((s) => s.id === item.sessionId))) return { kind: 'session', id: item.sessionId, box: item.reply === 'session' }
  return null
}
const convKey = (c: Conv) => (c.kind === 'boss' ? 'boss' : `s:${c.id}`)

/** Where the eyes read in the stream, from the scroller's top: near the top of the screen at first, the upper third
 *  while scrolling, and down to the last post once the stream's end comes up (it never reaches the upper third). */
export function readingLine(top: number, height: number, view: number): number {
  const max = Math.max(0, height - view)
  const near = Math.min(top + 24, view * 0.3)
  if (max === 0) return 24
  const left = Math.max(0, max - top)
  const end = view - left - 24
  const t = Math.min(1, Math.max(0, 1 - left / (view * 0.7))) * Math.min(1, top / 48)
  return near + (Math.max(near, end) - near) * t
}

/** The post under the reading line (tops from the scroller's top, in the stream's order), else the last one above it,
 *  else the first. */
export function postAt(posts: readonly { id: string; top: number }[], y: number): string | null {
  let at: string | null = null
  for (const p of posts) {
    if (p.top > y) break
    at = p.id
  }
  return at ?? posts[0]?.id ?? null
}

// ------------------------------------------------------------------ the first word about a post, then the conversation

/** Posts already answered from For you in this tab: the first word about a post goes the For you way (the post quoted
 *  for its session, or given to weevboss as context); the next ones are simply the conversation's own messages. */
const REPLIED = 'weevils-fy-replied'
function replied(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(REPLIED) ?? '[]') as string[]) } catch { return new Set() }
}
function noteReplied(id: string) {
  try { sessionStorage.setItem(REPLIED, JSON.stringify([...replied().add(id)].slice(-200))) } catch { /* no storage */ }
}

/** Sends what was written beside a post: the first time through the post (server/foryou.ts reply, what its sheet
 *  does), then straight to the conversation, as its own box would (a session's send, weevboss's main). */
export async function sendBeside(item: ForYouItem, conv: Conv, text: string, files: Attachment[], deps: {
  fy: Parameters<typeof replyToPost>[3]
  filesAbout: (title: string) => string
}) {
  if (!replied().has(item.id)) {
    await replyToPost(item, text, files, deps.fy, conv.kind === 'session' ? conv.id : undefined, deps.filesAbout)
    noteReplied(item.id)
  } else if (conv.kind === 'session') await (files.length ? api.attach(conv.id, text, files) : api.send(conv.id, text))
  else await (files.length ? api.mainAttach(text, files) : api.main(text))
}

// ------------------------------------------------------------------ which post is read

/** The post being read: the one under the reading line, followed as the stream scrolls (once it settles). It holds
 *  while you write beside it (its box has words), and a post tapped holds until the stream really moves. */
function usePostInView(body: HTMLElement | null, on: boolean, side: React.RefObject<HTMLElement | null>) {
  const [id, setId] = useState<string | null>(null)
  const idRef = useRef(id)
  idRef.current = id
  const pin = useRef<number | null>(null)
  useEffect(() => {
    if (!body || !on) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const pick = () => {
      if (side.current?.querySelector('form[data-draft="true"]')) return
      if (pin.current !== null) {
        if (Math.abs(body.scrollTop - pin.current) < body.clientHeight * 0.25) return
        pin.current = null
      }
      const box = body.getBoundingClientRect()
      const posts = [...body.querySelectorAll<HTMLElement>('article.fy-post[data-fy]')].map((el) => ({ id: el.dataset.fy ?? '', top: el.getBoundingClientRect().top - box.top }))
      const next = postAt(posts, readingLine(body.scrollTop, body.scrollHeight, body.clientHeight))
      if (next) setId(next)
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(pick, 140)
    }
    pick()
    body.addEventListener('scroll', later, { passive: true })
    // The posts come in after the page: the first one read is picked as soon as there is one. A post that leaves later
    // (answered, dismissed) keeps its conversation beside the stream until the stream is scrolled.
    const mo = new MutationObserver(() => { if (!idRef.current) later() })
    mo.observe(body, { childList: true, subtree: true })
    return () => {
      clearTimeout(timer)
      body.removeEventListener('scroll', later)
      mo.disconnect()
    }
  }, [body, on, side])
  const choose = useCallback((next: string) => {
    pin.current = body?.scrollTop ?? 0
    setId(next)
  }, [body])
  return [id, choose] as const
}

// ------------------------------------------------------------------ the side

/** For you's page with, on a wide pane, the conversation behind the post being read on its left. */
export function ForYouBeside({ pane, on, children }: { pane: HTMLElement | null; on: boolean; children: ReactNode }) {
  const { snap } = useApp()
  const fy = useForYou()
  const side = useRef<HTMLDivElement>(null)
  const [body, setBody] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setBody(pane?.querySelector<HTMLElement>('.fy-body') ?? null), [pane, on])
  const [id, choose] = usePostInView(body, on, side)
  // The post as last seen: it may have left the stream (answered from here), its conversation stays beside it.
  const [held, setHeld] = useState<ForYouItem | null>(null)
  const found = id ? fy.items.find((i) => i.id === id) : undefined
  useEffect(() => { if (found) setHeld(found) }, [found])
  const item = found ?? (held?.id === id ? held : null)
  const conv = on && item ? conversationOf(item, snap.sessions) : null
  // The post last tapped: opened, its conversation also says what was not checked yet (PostLimits), as its sheet does.
  const [opened, setOpened] = useState<string | null>(null)
  // A tap on a post's head: its conversation comes beside it, the box ready to write in (as soon as it is there).
  const value = useMemo(() => (on ? {
    takes: (i: ForYouItem) => !!conversationOf(i, snap.sessions)?.box,
    tap: (i: ForYouItem) => {
      const c = conversationOf(i, snap.sessions)
      choose(i.id)
      setOpened(i.id)
      if (!c) return
      let n = 0
      const focus = () => {
        const box = side.current?.querySelector<HTMLTextAreaElement>(`.fy-side[data-conv="${CSS.escape(convKey(c))}"] textarea`)
        if (box) box.focus({ preventScroll: true })
        else if (n++ < 30) requestAnimationFrame(focus)
      }
      requestAnimationFrame(focus)
    },
  } : null), [on, snap.sessions, choose])
  return (
    <ForYouSide.Provider value={value}>
      {children}
      <div ref={side} className="fy-side-host" aria-hidden={!conv || undefined}>
        <AnimatePresence initial={false}>
          {conv && item && <SideColumn key={convKey(conv)} item={item} conv={conv} opened={opened === item.id} alt={!!body?.querySelector(`[data-fy="${CSS.escape(item.id)}"].fy-alt`)} />}
        </AnimatePresence>
      </div>
    </ForYouSide.Provider>
  )
}

/** One conversation beside the stream, in a tone of the post's own colour. A mouse drag in it (selecting words) is
 *  never the sideways swipe between weevboss and For you. */
function SideColumn({ item, conv, opened, alt }: { item: ForYouItem; conv: Conv; opened: boolean; alt: boolean }) {
  const { colors } = useApp()
  const authors = useAuthors()
  const calm = useReducedMotion()
  const recursive = item.workstream?.kind === 'self-improvement'
  const el = useRef<HTMLElement>(null)
  // The conversation wears exactly its post's colour (2026-12-17): one source, the post as the theme paints it (each
  // theme has its own surface for a post: glass, paper, a tint), copied onto this column rather than worked out twice.
  useLayoutEffect(() => {
    const side = el.current
    if (!side) return
    const wear = () => {
      const post = document.querySelector<HTMLElement>(`[data-fy="${CSS.escape(item.id)}"]`)
      if (!post) return void (side.style.backgroundColor = side.style.backgroundImage = '')
      const cs = getComputedStyle(post)
      side.style.backgroundColor = cs.backgroundColor
      side.style.backgroundImage = cs.backgroundImage
    }
    wear()
    // A theme picked, its dark half, a post that alternates its shade: worn again.
    const seen = new MutationObserver(wear)
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
    const post = document.querySelector(`[data-fy="${CSS.escape(item.id)}"]`)
    if (post) seen.observe(post, { attributes: true, attributeFilter: ['class', 'style'] })
    const dark = matchMedia('(prefers-color-scheme: dark)')
    dark.addEventListener('change', wear)
    return () => { seen.disconnect(); dark.removeEventListener('change', wear) }
  }, [item.id, alt])
  return (
    <motion.section ref={el} className={`fy-side band${alt ? ' fy-alt' : ''}${recursive ? ' recursive-identity' : ''}`} style={itemSlot(item, colors, authors)} aria-label={item.title ?? ''} data-conv={convKey(conv)}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: calm ? 0 : 0.28 }}
      onPointerDown={(e) => { if (e.pointerType === 'mouse') e.stopPropagation() }}>
      <div className="fy-side-conv">
        {conv.kind === 'boss' ? <BossSide item={item} opened={opened} /> : <SessionSide item={item} conv={conv} opened={opened} />}
      </div>
    </motion.section>
  )
}

function BossSide({ item, opened }: { item: ForYouItem; opened: boolean }) {
  const { snap, back } = useApp()
  const t = useT(M)
  return (
    <Conversation item={item} opened={opened} conv={{ kind: 'boss', box: true }} title="weevboss" open={back} author="weevboss" messages={snap.main}
      working={snap.mainWorking} draft={snap.mainDraft} stoppable={!!snap.stops} placeholder={t.sheetWrite} />
  )
}

function SessionSide({ item, conv, opened }: { item: ForYouItem; conv: Extract<Conv, { kind: 'session' }>; opened: boolean }) {
  const { snap, push } = useApp()
  const lang = useLang()
  const t = useT(M)
  const tr = useT(SR)
  const { detail } = useThread(conv.id, `${snap.version}:${lang}`)
  const s = snap.sessions.find((x) => x.id === conv.id) ?? detail?.session
  const title = s?.title || tr.untitled
  return (
    <Conversation item={item} opened={opened} conv={conv} title={title} open={() => push({ kind: 'session', id: conv.id })} author={s?.tool ?? 'claude'}
      messages={detail?.messages ?? null} working={s ? (s.turnWorking ?? s.status === 'working') : false} stoppable placeholder={t.sheetReplyTo(shortTitle(title))} />
  )
}

/** Its name on top (a tap opens it whole), its latest words as floating text, the post's own choices, then the box. */
function Conversation({ item, opened, conv, title, open, author, messages, working, draft, stoppable, placeholder }: {
  item: ForYouItem; opened: boolean; conv: Conv; title: string; open: () => void; author: string; messages: Message[] | null
  working: boolean; draft?: string; stoppable: boolean; placeholder: string
}) {
  const t = useT(M)
  const fy = useForYou()
  const flow = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => (messages ?? []).filter(visible).slice(-SHOWN), [messages])
  const [pending, setPending] = useState<Pending[]>([])
  useLayoutEffect(() => {
    if (!pending.length) return
    const left = stillPending(pending, messages ?? [])
    if (left.length !== pending.length) setPending(left)
  }, [messages]) // eslint-disable-line react-hooks/exhaustive-deps
  const last = shown.at(-1)
  const follow = useFollow(flow, true, 120, `${last?.id}:${last?.text.length}:${pending.length}:${working}:${draft?.length ?? 0}`)
  const waiting = working || pending.length > 0
  // The thread's own life, as everywhere (src/ui/convo/, docs/conversation-life.md): a reply's words come in, its
  // draft is read from the open stream, the line at work keeps its place.
  const cameLater = useWatched()
  const convKey = conv.kind === 'boss' ? 'main' : conv.id
  const choices = postChoices(item)
  const submit = async (text: string, files: Attachment[] = []) => {
    const key = crypto.randomUUID()
    const typed = userCaption(text)
    const photos = sentPhotos(files)
    const known = new Set((messages ?? []).filter((m) => m.role === 'user').map((m) => m.id))
    if (typed || photos.length) setPending((p) => [...p, { key, text: typed, photos, known }])
    navigator.vibrate?.(8)
    follow.toEnd()
    try {
      await sendBeside(item, conv, text, files, { fy, filesAbout: t.sheetFilesAbout })
    } catch (e) {
      setPending((p) => p.filter((x) => x.key !== key))
      throw e
    }
  }
  const stop = () => (conv.kind === 'boss' ? api.mainStop() : api.key(conv.id, 'esc').then(() => undefined))
  return (
    <>
      <button type="button" className="fy-side-head" onClick={open}>
        <span className="fy-side-title ellipsis">{title}</span>
        <Icon name="chevron" dir="right" />
      </button>
      <div className="fy-side-flow" ref={flow}>
        <div className="fy-side-words">
          <AnimatePresence initial={false}>
            {shown.map((m, i) => (
              <motion.div key={m.id} className={`fy-side-m${m.role === 'user' ? ' me' : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
                <Said m={m} named={namesVoice(voiceOf(m), i ? voiceOf(shown[i - 1]) : undefined)} author={author} session={conv.kind === 'session' ? conv.id : undefined} conv={convKey} watched={cameLater(m.id)} />
              </motion.div>
            ))}
            {pending.map((p, i) => (
              <motion.div key={p.key} className="fy-side-m me" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0 } }} transition={spring}>
                {!i && namesVoice('you', shown.length ? voiceOf(shown[shown.length - 1]) : undefined) && <Who name={null} />}
                {p.text && <p className="fy-side-said">{p.text}</p>}
                <UserPhotos sent={p.photos} />
              </motion.div>
            ))}
          </AnimatePresence>
          {waiting && (
            <StreamedDraft k={convKey === 'main' ? 'main' : `chat:${convKey}`} snap={draft} conv={convKey} frame={(words) => <div className="fy-side-m">{namesVoice('agent', pending.length ? 'you' : shown.length ? voiceOf(shown[shown.length - 1]) : undefined) && <Who name={author} />}{words}</div>}>
              {(part) => <Prose text={part} />}
            </StreamedDraft>
          )}
          {/* Its place is kept while nobody works: a turn that starts or ends moves nothing. */}
          <div className={`fy-side-m fy-side-working working${working ? '' : ' at-rest'}`} aria-hidden={!working || undefined}>
            {working ? <Presence author={author} writing={!!draft} /> : <span className="who presence">{'\u00a0'}</span>}
          </div>
          {opened && <PostLimits item={item} className="fy-side-limits" />}
          {choices.length > 0 && (
            <p className="fy-side-choices">
              {choices.map((c) => (
                <button key={c.id} type="button" className="living lk-do" disabled={fy.acting(item.id)} onClick={() => { navigator.vibrate?.(8); void fy.act(item.id, c.id) }}>{c.label}</button>
              ))}
            </p>
          )}
        </div>
      </div>
      {conv.box && (
        <div className="nx-composer fy-side-box">
          <AppComposer multiline voice voiceSends={conv.kind === 'boss'} sayErrors draftKey={`session:${conv.kind === 'boss' ? '__main' : conv.id}`} placeholder={placeholder} label={placeholder}
            onSend={(text) => submit(text).then(() => undefined)} onAttach={(text, files) => submit(text, files).then(() => undefined)}
            onStop={working && stoppable ? stop : undefined} />
        </div>
      )}
    </>
  )
}

/** A message's voice for naming (convo/speakers.ts): a name only where it changes, never this thread's agent after you. */
const voiceOf = (m: Message) => (m.role === 'user' ? 'you' : m.role === 'orchestrator' ? `o:${m.author ?? ''}` : m.devil ? 'devil' : 'agent')

/** A speaker's name, in bold above its words: « you » for the person (null). */
function Who({ name }: { name: string | null }) {
  const t = useT(BM)
  return <span className="fy-side-who">{name ?? t.you}</span>
}

/** One message as floating text: the person's words plain (the post they answer quoted on top is left out: the
 *  post is right there in the stream), an agent's with their structure (the app's Prose), a brief by its spoken line. */
function Said({ m, named, author, session, conv, watched }: { m: Message; named: boolean; author: string; session?: string; conv: string; watched: boolean }) {
  const authorOf = useAuthors()
  // Another model's answer is written straight into the thread: it grows while that model works.
  const growingDevil = useApp().snap.devil?.working
  if (m.role === 'user') {
    const caption = userCaption(m.text)
    const quoted = /^>\s?([^\n]*)\n\n([\s\S]*)$/.exec(caption)
    return (
      <>
        {named && <Who name={null} />}
        {(quoted ? quoted[2] : caption) && <p className="fy-side-said">{quoted ? quoted[2] : caption}</p>}
        <UserPhotos files={userPhotos(m.text)} session={session} />
      </>
    )
  }
  if (m.role === 'orchestrator') {
    const said = m.say ?? userText(withoutMachinePrefix(m.text))
    return (
      <>
        {named && <Who name={authorOf(m.author).name} />}
        <Prose text={said.length > 420 ? `${said.slice(0, 419).trimEnd()}…` : said} />
      </>
    )
  }
  return (
    <>
      {named && <Who name={author} />}
      <Reply id={m.id} text={withoutMachinePrefix(m.text)} at={m.at} conv={conv} watched={watched} growing={!!m.devil && !!growingDevil} stream={m.devil ? `devil:${m.id}` : undefined}>
        {(part) => <Prose text={part} />}
      </Reply>
    </>
  )
}
