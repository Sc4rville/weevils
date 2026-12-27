import { pageLinks } from '../../shared/pages'
import { WeevilEmpty, WeevilLoading } from './loading'
import { LivingLink, livingLink } from './living-link'
import { LinkMark, Marked } from './link-mark'
import { isBareLabel, shortLink } from '../../shared/link-brands'
import { linkText, type PostLink } from '../../shared/post-link.ts'
import { ThemeTryLinks, isTryLink, postThemes, postThemesUnknown, staleApp } from './theme-try'
import { InlineMediaFormats } from './foryou-formats'
import { Decisions } from './foryou-decisions'
import { AnswerLine, useChoose } from './foryou-answer'
import { TalkCardView } from './talk-card'
import { OutboxStatus } from './outbox-status'
import { SaveMediaButton, useLongPressSave } from './save-media'
import { resolveOpen, useForYouOpen } from './foryou-open'
import { busyOf } from './foryou-busy'
import { MockupFrame, mockupOf, sideOf } from './foryou-mockup'
import { compareFrames, type CompareLayout, type FrameBox } from '../../shared/compare-layout.ts'
import { rawEngineeringNotice } from '../../shared/feed-text.ts'
import { closableFeedNotice, feedNoticeKey, noticeKey } from '../../shared/notices.ts'
import { Notice, NoticeClose, useNotice } from './notice'
import { cleanSubject, formatOf, postParts, streamOf, worthShowing, type ForYouFormat } from './foryou-format'
import { olderStream, useForYouOlder } from './foryou-older'
import { short } from './auto-model'
import { shownEvidence } from '../../shared/evidence.ts'
// « For you »: the stream next to weevboss, full screen. One single feed, no sections: every post is one colour block,
// apart from the next, its title on top (src/ui/foryou-format.ts).
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type PanInfo, type Variants } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { ForYouItem, ForYouMedia, ForYouPulse } from '../../shared/foryou.ts'
import { useApp } from './app-context'
import { Line, spring, toAttachment, useAuthors, type Attachment } from './bits'
import { api } from '../api'
import { pasteHandler, useDropTarget } from './file-drop'
import { endVisit, itemSlot, itemWho, useForYou, type ForYouStore } from './foryou-store'
import { forgetEnded } from './talk-ended'
import { markSeen as gestureSeen } from './hints'
import { Icon } from './icons'
import { usePageChrome } from './shell'
import { useCoversLooks, useLooks } from './foryou-looks'
import { useT } from '../i18n'
import M from '../i18n/foryou'
import { celebrateWin } from './celebrate'
import './foryou.css'
import { openOut } from './out-link'

const cssVar = (name: string) => `var(--${name})`
const slot = (name: string) => ({ '--c': cssVar(name) }) as CSSProperties
/** The left edge stays with the page's back gesture (same width as the code viewer's). */
const EDGE = 22
const SCROLL_KEY = 'stream'
const SEEN_AFTER = 1200

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** A light tap under the finger where the device allows it (accept, send). */
const buzz = () => {
  try {
    navigator.vibrate?.(8)
  } catch {
    /* not allowed here */
  }
}

/** A strip that scrolls sideways natively keeps its swipes: the page (swipe right = back) only gets the left edge.
 * Motion listens natively on the page, so only a native bubble-phase stop keeps it out (as askthread.tsx does). */
function useOwnSwipe(ref: RefObject<HTMLElement | null>, on = true) {
  useEffect(() => {
    const el = ref.current
    if (!el || !on) return
    const claim = (e: PointerEvent) => {
      if (e.clientX >= EDGE) e.stopPropagation()
    }
    el.addEventListener('pointerdown', claim)
    return () => el.removeEventListener('pointerdown', claim)
  }, [ref, on])
}

/** Under the eyes: `ratio` of it shows, or it fills that share of the screen when it is taller. Without an observer: yes. */
function useInView(ref: RefObject<Element | null>, ratio = 0.5, on = true): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !on) return
    if (typeof IntersectionObserver === 'undefined') return void setInView(true)
    const io = new IntersectionObserver(
      ([e]) => {
        const fills = !!e.rootBounds && e.intersectionRect.height >= e.rootBounds.height * ratio
        setInView(e.isIntersecting && (e.intersectionRatio >= ratio || fills))
      },
      { threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 1] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, ratio, on])
  return inView
}

// ---------------------------------------------------------------------------
// Pieces shared by the items.

interface CardProps {
  item: ForYouItem
  fy: ForYouStore
}

/** Where a tap on the item goes. */
/** Where the post leads, or undefined when its target is nowhere on this app: then no button is drawn for it. */
function useOpen(item: ForYouItem): (() => void) | undefined {
  const open = useForYouOpen()
  const { snap } = useApp()
  const target = item.work?.open ?? item.open ?? (item.sessionId ? ({ page: 'session', id: item.sessionId } as const) : undefined)
  return target && resolveOpen(target, snap, item.projectId) ? () => void open(target, item.projectId) : undefined
}


const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** The bars of a voice message: always the same for the same item (drawn from its id), between a quarter and full height. */
export function waveOf(id: string, n: number): number[] {
  let h = hash(id) || 1
  return Array.from({ length: n }, (_, i) => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    // Fuller in the middle, like a sentence: a bell under the noise.
    const bell = 0.55 + 0.45 * Math.sin((Math.PI * (i + 0.5)) / n)
    return Math.round((0.25 + 0.75 * (h / 0xffffffff) * bell) * 100) / 100
  })
}

// ---------------------------------------------------------------------------
// Media: each one in its mockup (src/ui/foryou-mockup.tsx), sized to the post; the video plays muted while it is under
// the eyes, a tap opens it alone, with sound.

function MediaTile({ m, link }: { m: ForYouMedia; link?: PostLink }) {
  const t = useT(M)
  const app = useApp()
  const { push } = app
  const tile = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const inView = useInView(tile, 0.6)
  const target = { url: m.url, name: m.name, type: m.type }
  const notOpen = useLongPressSave(tile, target)
  // The size the server read from the file's header, else the one the browser finds once it loads.
  const [size, setSize] = useState<{ w: number; h: number } | null>(m.w && m.h ? { w: m.w, h: m.h } : null)
  const [focus, setFocus] = useState<{ flat: boolean; at: number } | null>(null)
  const sized = (w: number, h: number) => {
    if (w > 0 && h > 0 && (size?.w !== w || size?.h !== h)) setSize({ w, h })
  }
  // A clip padded in grey by its recorder (m.area): its mockup takes the picture's shape, and the clip is drawn larger,
  // from the top-left corner, so the picture alone fills the screen.
  const area = m.type === 'video' && m.area && size ? m.area : null
  const { kind, sr } = mockupOf(m, area?.w ?? size?.w, area?.h ?? size?.h)
  // A before/after drawn by weevils compare: its two frames float on the post, without the picture's ground.
  const pair = kind === 'pair' && !m.mockup && size ? compareFrames(size.w, size.h) : null
  // k: how much wider than the screen the picture's part is drawn so it covers it (the screen's shape may be clamped).
  const k = area ? Math.max(1, sr / (area.h / area.w)) : 1
  const crop = area && size ? { width: `${(k * size.w / area.w) * 100}%`, height: `${(k * size.h / (area.w * sr)) * 100}%`, objectFit: 'fill' as const, objectPosition: '0 0' } : undefined
  // Muted, inline, and only while it is under the eyes. iPhone plays a clip by itself only when it is muted as an
  // attribute too (React sets the property alone) and inline; until it really plays, its poster and play mark show.
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const v = video.current
    if (!v) return
    v.muted = true
    v.defaultMuted = true
    v.setAttribute('muted', '')
    v.setAttribute('playsinline', '')
    v.setAttribute('webkit-playsinline', '')
  }, [])
  useEffect(() => {
    const v = video.current
    if (!v) return
    try {
      if (inView) {
        if (v.preload !== 'auto') v.preload = 'auto'
        void v.play()?.catch(() => setPlaying(false))
      } else v.pause()
    } catch {
      /* no player here */
    }
  }, [inView])
  return (
    <div ref={tile} className={`fy-media fy-mocked save-media-host${pair ? ' fy-paired' : ''}${m.type === 'video' ? ' fy-clip' : ''}${playing ? ' fy-playing' : ''}${inView ? ' fy-inview' : ''}${focus?.flat ? ' fy-flat' : ''}`}>
    <button type="button" className="fy-media-hit" onClickCapture={notOpen} onClick={() => (link ? openPostLink(link, app) : push({ kind: 'media', url: m.url, type: m.type, name: m.name }))} aria-label={link ? t.openLink(linkText(link)) : t.openMedia(m.name)}>
      {pair ? (
        <PairFloat m={m} size={size!} layout={pair.layout} frames={pair.frames} inView={inView} />
      ) : (
        <MockupFrame kind={kind} sr={sr} side={sideOf(m.id)}>
          {m.type === 'video' ? (
            // #t: the first frame shows even where a poster is missing and nothing plays yet (iPhone).
            <video ref={video} src={`${m.url}#t=0.001`} poster={crop ? undefined : m.poster} style={crop} playsInline muted loop preload="metadata" onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => sized(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} />
          ) : (
            <img src={m.url} alt="" loading="lazy" decoding="async" draggable={false} style={focus && kind !== 'phone' ? { objectPosition: `50% ${focus.at}%` } : undefined} onLoad={(e) => { const el = e.currentTarget; sized(el.naturalWidth, el.naturalHeight); setFocus(busyOf(el)) }} />
          )}
        </MockupFrame>
      )}
      {m.type === 'video' && !pair && (
        <span className="fy-media-mark" aria-hidden>
          <Icon name="play" />
        </span>
      )}
    </button>
    <SaveMediaButton target={target} />
    </div>
  )
}

/** A before/after made by weevils compare (shared/compare-layout.ts), floating right on the post's colour: each half
 *  is a window onto its frame of the picture (or of the clip, both halves playing the one file in step), under a bold
 *  « Before » / « After » in the post's own ink. No mockup, no plate: the picture's ground never shows. */
function PairFloat({ m, size, layout, frames, inView }: { m: ForYouMedia; size: { w: number; h: number }; layout: CompareLayout; frames: [FrameBox, FrameBox]; inView: boolean }) {
  const t = useT(M)
  const videos = useRef<(HTMLVideoElement | null)[]>([])
  useEffect(() => {
    const vs = videos.current.filter((v): v is HTMLVideoElement => !!v)
    for (const v of vs) {
      v.muted = true
      v.defaultMuted = true
      v.setAttribute('muted', '')
      v.setAttribute('playsinline', '')
      v.setAttribute('webkit-playsinline', '')
    }
  }, [])
  useEffect(() => {
    const [a, b] = videos.current
    if (!a || !b) return
    try {
      if (inView) {
        for (const v of [a, b]) {
          if (v.preload !== 'auto') v.preload = 'auto'
          void v.play()?.catch(() => {})
        }
      } else for (const v of [a, b]) v.pause()
    } catch {
      /* no player here */
    }
    // The second half follows the first: one file, one moment on both sides.
    const follow = () => {
      if (Math.abs(b.currentTime - a.currentTime) > 0.15) b.currentTime = a.currentTime
    }
    a.addEventListener('timeupdate', follow)
    return () => a.removeEventListener('timeupdate', follow)
  }, [inView])
  const f0 = frames[0]
  return (
    <span className={`fy-pair fy-pair-${layout}`} style={{ '--fa': (f0.w * size.w) / (f0.h * size.h) } as CSSProperties}>
      {frames.map((f, i) => {
        // The whole picture, drawn so that this frame fills the window: wider by 1 / f.w, moved by the frame's corner.
        const place: CSSProperties = { width: `${100 / f.w}%`, aspectRatio: `${size.w} / ${size.h}`, left: `${(-f.x / f.w) * 100}%`, top: `${(-f.y / f.h) * 100}%` }
        return (
          <span key={i} className="fy-pair-half">
            <span className="fy-pair-label">{i ? t.pairAfter : t.pairBefore}</span>
            <span className="fy-pair-frame" style={{ aspectRatio: `${f.w * size.w} / ${f.h * size.h}` }}>
              {m.type === 'video' ? (
                <video ref={(el) => { videos.current[i] = el }} src={`${m.url}#t=0.001`} poster={m.poster} style={place} playsInline muted loop preload="metadata" />
              ) : (
                <img src={m.url} alt="" loading="lazy" decoding="async" draggable={false} style={place} />
              )}
            </span>
          </span>
        )
      })}
    </span>
  )
}

function MediaStrip({ media, link }: { media: ForYouMedia[]; link?: PostLink }) {
  const t = useT(M)
  const strip = useRef<HTMLDivElement>(null)
  const many = media.length > 1
  useOwnSwipe(strip, many)
  return (
    <div ref={strip} className={many ? 'fy-media-strip many' : 'fy-media-strip'} role={many ? 'group' : undefined} aria-label={many ? t.mediaStrip(media.length) : undefined}>
      {media.map((m) => (
        <MediaTile key={m.id} m={m} link={link} />
      ))}
    </div>
  )
}

/** A post's direct link opens where it points: one of this weevils' pages in place, anything else in a new tab. */
export function openPostLink(link: PostLink, app: ReturnType<typeof useApp>) {
  const page = livingLink(link.url)
  if (page) app.push({ kind: 'webpage', path: page.path, title: linkText(link), pageKind: page.kind })
  else openOut(link.url, 'noopener,noreferrer')
}

/** Under a post's title: where what it shows lives, a coloured living link (a site, a preview, a page). */
function PostLinkLine({ link }: { link: PostLink }) {
  const text = linkText(link)
  return (
    <p className="in fy-post-link">
      {livingLink(link.url) ? (
        <LivingLink href={link.url} label={text} />
      ) : (
        <a className="living lk-web" href={link.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
          <Marked mark={<LinkMark href={link.url} />}>{isBareLabel(text, link.url) ? shortLink(link.url) : text}</Marked>
        </a>
      )}
    </p>
  )
}

// ---------------------------------------------------------------------------
// A post (src/ui/foryou-format.ts): one colour block, apart from the next. On top, small, where it comes from and when;
// then its title in bold; then a short text; then the media, inside the same block; at the bottom, what to tap.

/** « 14m », « 3h », « 2d »: when it happened, short. */
function since(at: number, now: number): string {
  return at ? short(Math.max(0, now - at), true) : ''
}

/** Where a post comes from, small: the project (or weevboss, the author), the session it ran in, when. A post that
 *  follows a status and moved since it first came says when it was updated, in the same place: nothing added. */
function Source({ item }: { item: ForYouItem }) {
  const t = useT(M)
  const { snap } = useApp()
  const authors = useAuthors()
  const project = snap.projects.find((p) => p.id === item.projectId)?.name
  const agent = item.who === 'claude' ? 'Claude' : item.who === 'codex' ? 'Codex' : ''
  const who = project ?? (agent || itemWho(item, authors))
  // A result in plain words (item.card) says what is left before it is live here, never the session's working title.
  const sub = item.card ? (item.lead ?? '') : item.kind === 'session' && item.title && cleanSubject(item.title).toLowerCase() !== who.toLowerCase() ? cleanSubject(item.title) : ''
  const ago = since(item.at, Date.now())
  const when = ago && item.follows?.times ? t.updatedAgo(ago) : ago
  return (
    <p className="fy-src">
      <span className="fy-src-who">{who}</span>
      {sub && <span className="fy-src-sub ellipsis">{sub}</span>}
      {when && <span className="fy-src-at">{when}</span>}
    </p>
  )
}

function PostMedia({ item, lead }: { item: ForYouItem; lead?: boolean }) {
  const media = item.resultGroup?.final ? [item.resultGroup.final] : (item.media ?? [])
  const cls = `fy-post-media${lead ? ' lead' : ''}`
  if (item.composition && !item.resultGroup) return <div className={cls}><InlineMediaFormats item={item} /></div>
  if (!media.length) return null
  // A link that only says « try this theme » is the line under the title: a tap on the picture shows the picture.
  const link = isTryLink(item) ? undefined : item.link
  return <div className={cls}>{media.length === 2 ? <div className="fy-two">{media.map((m) => <MediaTile key={m.id} m={m} link={link} />)}</div> : <MediaStrip media={media} link={link} />}</div>
}

/** What a tap on a post does: For you opens its sheet (ForYouPage provides it); the results digest in weevboss's
 *  thread opens where the post leads (src/ui/results.tsx). */
export const SheetCtx = createContext<((item: ForYouItem) => void) | null>(null)

/** Beside the stream on a wide screen (weevils next, next/src/fy-side.tsx): the conversation behind the post in view,
 *  with its own box to write in. A tap on a post it covers goes there (takes: true) rather than to the post's sheet. */
export const ForYouSide = createContext<{ takes: (item: ForYouItem) => boolean; tap: (item: ForYouItem) => void } | null>(null)

/** A post's real choices (its actions, or a visual proposal's first two options): the sheet's steps, and on a wide
 *  screen the links at the end of its conversation. Each one is `fy.act(item.id, id)`. The server keeps two per post,
 *  three on weevils' own question cards (server/foryou.ts MAX_OWN_ACTIONS). */
export function postChoices(item: ForYouItem): { id: string; label: string }[] {
  const vp = item.visualProposal
  return vp && !item.actions?.length ? vp.options.slice(0, 2).map((o) => ({ id: `choice:${o.id}`, label: o.label })) : (item.actions?.slice(0, 3) ?? [])
}

/** Words (and files) written about a post, sent where its reply goes (server/foryou.ts reply): back into the session
 *  it came from, the post quoted on top; otherwise to weevboss, told which post it answers. Rejects on failure (the
 *  caller gives the text back). */
export async function replyToPost(item: ForYouItem, words: string, files: Attachment[], fy: Pick<ForYouStore, 'reply' | 'markSeen'>, sessionId: string | undefined, filesAbout: (title: string) => string) {
  const { title } = postParts(item)
  if (files.length) {
    if (sessionId) await api.attach(sessionId, words ? `> ${title}\n\n${words}` : `> ${title}`, files)
    else await api.mainAttach([words, filesAbout(title)].filter(Boolean).join('\n\n'), files)
    fy.markSeen([item.id])
  } else await fy.reply(item.id, words)
}

function Post({ item, fy, format }: CardProps & { format: ForYouFormat }) {
  const t = useT(M)
  const sheet = useContext(SheetCtx)
  const side = useContext(ForYouSide)
  const parts = useMemo(() => postParts(item), [item])
  const state = item.fixStatus && item.card?.line ? parts.title : ''
  const title = state ? parts.text : parts.title
  const text = state ? item.card?.how : parts.text
  const piece = format === 'piece'
  const [unfolded, setUnfolded] = useState(false)
  // A piece unfolds in place first; then (and for every other post) a tap opens its sheet: what to do next, a word to
  // write. On a wide screen whose side shows the post's conversation, the tap goes to that conversation's box instead.
  const tap = piece && !unfolded ? () => setUnfolded(true) : side?.takes(item) ? () => side.tap(item) : sheet ? () => sheet(item) : undefined
  // A post that announces themes offers each in one tap (theme-try.tsx). One this app does not know: it is older
  // than the server's build, and says so to the part that loads the new one.
  const themes = useMemo(() => postThemes(item), [item])
  const stale = postThemesUnknown(item)
  useEffect(() => { if (stale) staleApp.check?.() }, [stale])
  // What it shows leads: the picture, clip or before/after first, then where it comes from and what it is.
  const visual = format === 'visual'
  return (
    <>
      {visual && <PostMedia item={item} lead />}
      <button type="button" className="in fy-post-head fy-hit" onClick={tap} disabled={!tap} aria-haspopup="dialog">
        <Source item={item} />
        {title && <span className={`fy-post-t${piece ? ' piece' : ''}${item.card?.glow ? ' glow' : ''}`}>{title}</span>}
        {text && <span className={`fy-post-x${piece ? (unfolded ? ' piece open' : ' piece') : ''}`}>{text}</span>}
        {state && <span className="fy-fix-state">{state}</span>}
        {piece && !unfolded && <span className="fy-post-more">{t.readOn}</span>}
      </button>
      {item.link && !isTryLink(item) && <PostLinkLine link={item.link} />}
      <ThemeTryLinks themes={themes} />
      <Decisions item={item} />
      {/* A « needs you » post: its answers, and where to write, right under it (foryou-answer.tsx). */}
      <AnswerLine item={item} write={side?.takes(item) ? () => side.tap(item) : sheet ? () => sheet(item) : undefined} act={(a) => fy.act(item.id, a)} />
      {/* Nothing under it: what was not checked lives in the post opened (PostLimits), never as a line on the card. */}
      <div className="in fy-post-foot" />
    </>
  )
}

/** A post's open limits (its evidence, shared/evidence.ts), word for word, without a repeated « not checked »: what
 *  was said not to work yet. Kept in the post's data, never dropped, and read only once the post is opened. */
export function postLimits(item: Pick<ForYouItem, 'evidence'>): string[] {
  return (shownEvidence(item.evidence)?.limits ?? []).map((l) => l.replace(/^\s*not (?:checked|tested|verified)\s+/i, '')).filter(Boolean)
}

/** In a post opened (its sheet, or its conversation beside the stream on a computer): what is not checked yet, in
 *  plain words, one limit per line. Nothing when there is none. */
export function PostLimits({ item, className = '' }: { item: Pick<ForYouItem, 'evidence'>; className?: string }) {
  const t = useT(M)
  const limits = postLimits(item)
  if (!limits.length) return null
  return (
    <div className={`fy-limits ${className}`.trim()}>
      <p className="fy-limits-t">{t.limitsTitle}</p>
      {limits.map((l) => <p key={l} className="fy-limits-l">{l}</p>)}
    </div>
  )
}

/** A session's title, short enough for the reply box. */
export const shortTitle = (title: string) => { const t = title.replace(/\s+/g, ' ').trim(); return t.length > 32 ? `${t.slice(0, 31).trimEnd()}…` : t }

/** Where « open » goes, said as a person would: the conversation it came from, weevboss's thread, the place it speaks of. */
function openLabel(item: ForYouItem, t: { openConversation: string; openThread: string; tapLook: string }): string {
  const target = item.work?.open ?? item.open ?? (item.sessionId ? { page: 'session' as const } : undefined)
  if (!target) return ''
  return target.page === 'session' ? t.openConversation : target.page === 'boss' ? t.openThread : t.tapLook
}

/** A post, tapped: a sheet slides up in the post's colour with its next step in plain words, a second one when there is
 * a real choice, and a field to tell weevboss what to do about it. Little text, nothing to learn. */
function PostSheet({ item, onClose }: { item: ForYouItem; onClose: () => void }) {
  const t = useT(M)
  const fy = useForYou()
  const { colors, snap } = useApp()
  const authors = useAuthors()
  const open = useOpen(item)
  // A post from a session: the reply goes to that session (server/foryou.ts reply), so the box says whom it talks to.
  const source = item.reply === 'session' && item.sessionId ? snap.sessions.find((s) => s.id === item.sessionId) : undefined
  const say = source ? t.sheetReplyTo(shortTitle(source.title)) : t.sheetWrite
  const calm = useReducedMotion()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const { title } = postParts(item)
  const actions = postChoices(item)
  const where = open ? openLabel(item, t) : ''
  // A session that waits on an answer to tap: those answers first, its conversation after (foryou-answer.tsx).
  const { live, choose } = useChoose(item)
  // Open, it covers the list: the cards under it count no time (foryou-looks.ts).
  useCoversLooks()
  const openStep = open && where ? [{ key: 'open', label: where, run: () => { onClose(); open() } }] : []
  const steps: { key: string; label: string; run: () => void }[] = actions.length
    ? actions.map((a) => ({ key: a.id, label: a.label, run: () => { buzz(); void fy.act(item.id, a.id); onClose() } }))
    : live ? [...live.choices.map((c) => ({ key: `choice:${c.id}`, label: c.label, run: () => { void choose(c.id); onClose() } })), ...openStep]
    : openStep
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [onClose])
  // Files pasted or dropped from the computer go with the reply, to the same place a reply goes (server/foryou.ts reply):
  // the session the post came from, the post quoted on top; otherwise weevboss, told which post it answers. A mail has
  // no way to carry them, so its box takes none.
  const [files, setFiles] = useState<Attachment[]>([])
  const [fileErr, setFileErr] = useState('')
  const takesFiles = item.kind !== 'mail'
  const box = useRef<HTMLFormElement>(null)
  const take = (list: File[]) => {
    setFileErr('')
    void Promise.all(list.map(toAttachment)).then((got) => setFiles((f) => [...f, ...got])).catch((e: Error) => setFileErr(e.message))
  }
  useDropTarget(box, take, takesFiles && !sending)
  const send = async () => {
    const words = text.trim()
    if ((!words && !files.length) || sending) return
    setSending(true)
    buzz()
    try {
      await replyToPost(item, words, files, fy, source?.id, t.sheetFilesAbout)
      onClose()
    } catch {
      setSending(false)
    }
  }
  return (
    <motion.div className="fy-sheet-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: calm ? 0 : 0.18 }} onClick={onClose}>
      <motion.div
        className={`band fy-sheet${item.workstream?.kind === 'self-improvement' ? ' recursive-identity' : ''}`}
        data-fy-sheet={item.id}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={itemSlot(item, colors, authors)}
        initial={calm ? { opacity: 0 } : { y: '100%' }}
        animate={calm ? { opacity: 1 } : { y: 0 }}
        exit={calm ? { opacity: 0 } : { y: '100%' }}
        transition={spring}
        drag={calm ? false : 'y'}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.8 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 90 || info.velocity.y > 500) onClose()
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="in fy-sheet-in">
          <span className="fy-sheet-grip" aria-hidden />
          <p className="fy-sheet-t">{title}</p>
          <PostLimits item={item} />
          {steps.map((s, i) => (
            <button key={s.key} type="button" className={i ? 'fy-sheet-go quiet' : 'fy-sheet-go'} onClick={s.run} disabled={fy.acting(item.id)} data-look={s.key === 'open' ? 'open' : 'action'}>
              <span>{s.label}</span>
              <span className="fy-sheet-go-ic" aria-hidden>
                <Icon name="arrow" dir="right" />
              </span>
            </button>
          ))}
          {(files.length > 0 || fileErr) && (
            <div className="meta attach-line fy-sheet-files">
              {files.length > 0 && (
                <>
                  <span className="attach-thumbs" aria-hidden>
                    {files.map((f, i) => f.type.startsWith('image/') ? <img key={i} src={`data:${f.type};base64,${f.data}`} alt="" /> : <span key={i} className="attach-file ellipsis">{f.name}</span>)}
                  </span>
                  <button type="button" className="link small" onClick={() => setFiles([])}>{t.sheetRemoveFiles}</button>
                </>
              )}
              {fileErr && <span>{fileErr}</span>}
            </div>
          )}
          <form ref={box} className="fy-sheet-say" data-look="field" onSubmit={(e) => { e.preventDefault(); void send() }}>
            <input value={text} onChange={(e) => setText(e.target.value)} onPaste={takesFiles ? pasteHandler(take, () => setFileErr(t.sheetDragInstead)) : undefined} placeholder={say} aria-label={say} enterKeyHint="send" />
            <button type="submit" className="fy-sheet-send" disabled={(!text.trim() && !files.length) || sending} aria-label={source ? say : t.sheetSend}>
              <Icon name="arrow" dir="up" />
            </button>
          </form>
        </div>
      </motion.div>
    </motion.div>
  )
}

/** The band: its format and tone only (an alert stays calm: never inverted, never red). */
const bandClass = (item: ForYouItem, format: ForYouFormat) => `band fy-f-${format} fy-t-${item.tone === 'alert' ? 'question' : item.tone}${item.seen ? '' : ' fy-unseen'}${item.workstream?.kind === 'self-improvement' ? ' recursive-identity' : ''}`

/** One post of the stream. compact: a thin strip (one line), nothing to tap inside. Hidden when it has no format. */
export function ForYouItemView({ item, compact: asked, alt }: { item: ForYouItem; compact?: boolean; alt?: boolean }) {
  // A card settled since (done, lapsed: server/foryou-settle.ts) is one quiet line, whatever it said before.
  const compact = asked || !!item.settled
  const fy = useForYou()
  const { hidden, dismiss } = useNotice(feedNoticeKey(item))
  const { colors, snap } = useApp()
  const authors = useAuthors()
  const style = itemSlot(item, colors, authors)
  const band = useRef<HTMLElement>(null)
  const inView = useInView(band, 0.5, !compact)
  const { markSeen } = fy
  // A real win this card announces: celebrated once, when it comes into view (ui/celebrate.ts).
  useEffect(() => {
    if (!compact && inView && !item.seen) celebrateWin(item.win, band.current, Date.now(), 12 * 3600_000)
  }, [compact, inView, item.win, item.seen])
  // Seen once it stayed under the eyes a moment (any device then knows).
  useEffect(() => {
    if (compact || item.seen || !inView) return
    const timer = setTimeout(() => markSeen([item.id]), SEEN_AFTER)
    return () => clearTimeout(timer)
  }, [compact, item.id, item.seen, inView, markSeen])

  const format = formatOf(item)
  const closable = closableFeedNotice(item)
  // A talk is its own card (talk-card.tsx): the whole conversation lives in it, nothing opens.
  if (format === 'talk' && item.talk && !compact) return <TalkCardView item={item} alt={alt} />
  if (!format || hidden || rawEngineeringNotice(item.id, item.text) || !worthShowing(item)) return null
  const links = pageLinks([item.text, item.body, item.moreText, item.title].filter(Boolean).join('\n'), [location.host, snap.config.publicHost])
  if (compact) {
    return (
      <div className={`${bandClass(item, format)} fy-strip${closable ? ' notice-shell' : ''}`} style={style} data-fy={item.id}>
        {closable && <NoticeClose about={item.title ?? item.text} onClose={() => { dismiss(); void fy.dismiss(item.id) }} />}
        <div className="in fy-strip-in">
          <span className="fy-strip-text ellipsis">{postParts(item).title}{links.map((link) => <span key={link.href}> · <LivingLink {...link} /></span>)}</span>
        </div>
      </div>
    )
  }
  const err = fy.error(item.id)
  return (
    <article ref={band} className={`${bandClass(item, format)} fy-item fy-post${alt ? ' fy-alt' : ''}${closable ? ' notice-shell' : ''}${inView ? ' fy-inview' : ''}`} style={style} data-fy={item.id} data-fy-format={format}>
      {closable && <NoticeClose about={item.title ?? item.text} onClose={() => { dismiss(); void fy.dismiss(item.id) }} />}
      <Post item={item} fy={fy} format={format} />
      {!!links.length && <div className="in fy-page-links">{links.map((link) => <p key={link.href}><LivingLink {...link} /></p>)}</div>}
      <OutboxStatus scope={`/api/foryou/${encodeURIComponent(item.id)}/`} eventId={feedNoticeKey(item)} />
      {err && (
        <Notice eventId={noticeKey('error:foryou', location.pathname, location.hash, err)} className="fy-err" role="alert">
          <div className="in meta">{err}</div>
        </Notice>
      )}
    </article>
  )
}

// ---------------------------------------------------------------------------
// The page.

const slide: Variants = { enter: { x: '100%' }, shown: { x: 0 }, leave: { x: '100%' } }

/** A full-screen page like Shell's: slides in from the right, swipe right = back. */
function usePageMotion() {
  const { back } = useApp()
  return {
    variants: slide,
    initial: 'enter',
    animate: 'shown',
    exit: 'leave',
    transition: spring,
    drag: 'x' as const,
    dragDirectionLock: true,
    dragConstraints: { left: 0, right: 0 },
    dragElastic: { left: 0, right: 0.9 },
    dragSnapToOrigin: true,
    onDragEnd: (_: unknown, info: PanInfo) => {
      if (info.offset.x > 110 || info.velocity.x > 600) {
        gestureSeen('g-back')
        back()
      }
    },
  }
}

/** A figure of the line: when it changes, the old number rolls out upwards and the new one rolls in from below. */
function Tick({ text }: { text: string }) {
  const m = /^(\d+)([\s\S]*)$/.exec(text)
  if (!m) return <span className="fy-tick">{text}</span>
  return (
    <span className="fy-tick">
      <span className="fy-tick-n tab">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span key={m[1]} initial={{ y: '85%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-85%', opacity: 0 }} transition={spring}>
            {m[1]}
          </motion.span>
        </AnimatePresence>
      </span>
      {m[2]}
    </span>
  )
}

/** The line: what is turning right now. The only thing always alive: a star spins per working agent, figures roll when they change. */
export function ForYouPulse({ pulse }: { pulse: ForYouPulse }) {
  const t = useT(M)
  const stars = Math.min(pulse.working, 6)
  const parts: [string, string][] = []
  if (pulse.working > 0) parts.push(['working', t.pulseWorking(pulse.working)])
  if (pulse.delivered > 0) parts.push(['delivered', t.pulseDelivered(pulse.delivered)])
  if (pulse.waiting > 0) parts.push(['waiting', t.pulseWaiting(pulse.waiting)])
  if (pulse.auto > 0) parts.push(['auto', t.pulseAuto(pulse.auto)])
  return (
    <div className="band fy-pulse" role="group" aria-label={t.pulseLabel}>
      <div className="in fy-pulse-in">
        {stars > 0 && (
          <span className="fy-stars" aria-hidden>
            {Array.from({ length: stars }, (_, i) => (
              <span key={i} className="spin fluo" style={{ animationDelay: `${-i * 0.43}s` }}>
                <Icon name="star" />
              </span>
            ))}
          </span>
        )}
        <span className="fy-pulse-text">
          {parts.length
            ? parts.map(([key, text], i) => (
                <span key={key} className="fy-pulse-part">
                  <Tick text={text} />
                  {i < parts.length - 1 && ' · '}
                </span>
              ))
            : t.pulseQuiet}
        </span>
      </div>
    </div>
  )
}


/** How long the word flashed where an acted item was stays, before the next ones close the gap (seconds). */
const LEFT_HOLD = 0.62

/** An item's place in the stream. It comes in once with the house spring. Acted on, it leaves sideways (launched, sent:
 * to the right; refused, dismissed: to the left), a word flashes where it was, then the next ones close the gap. */
function Slot({ item, index, alt, opening: atOpening }: { item: ForYouItem; index: number; alt: boolean; opening: boolean }) {
  const t = useT(M)
  // Decided once, when it comes in: a slot that came in with the page keeps that entrance for good (were its target to
  // change at the next render, Motion would send « y » back to where it started and every band would sit 22 px low).
  const [opening] = useState(atOpening)
  const { leaving, leftAs } = useForYou()
  const calm = useReducedMotion()
  const present = useIsPresent()
  const id = item.id
  const variants = useMemo<{ slot: Variants; body: Variants }>(
    () => ({
      slot: {
        gone: () =>
          leaving(id)
            ? { height: 0, transition: { height: calm ? { duration: 0, delay: LEFT_HOLD } : { ...spring, delay: LEFT_HOLD } } }
            : { opacity: 0, height: 0 },
      },
      body: {
        gone: () => {
          const d = leaving(id)
          if (!d) return {}
          // Reduced motion: it fades where it is. Otherwise a spring a little softer than the house one: the way out is seen.
          return calm ? { opacity: 0, transition: { duration: 0.18 } } : { x: d > 0 ? '100%' : '-100%', transition: { type: 'spring', stiffness: 240, damping: 30, mass: 0.9 } }
        },
      },
    }),
    [id, leaving, calm],
  )
  const left = present ? undefined : leftAs(id)
  // Opening the page: the first six come in one after the other, the next ones as they reach the screen (once).
  const later = !calm && opening && index >= 6
  return (
    <motion.div
      className="clip fy-slot"
      variants={variants.slot}
      initial={calm ? false : opening ? { opacity: 0, y: 8 } : { opacity: 0, height: 0 }}
      animate={later ? undefined : opening ? { opacity: 1, y: 0 } : { opacity: 1, height: 'auto' }}
      whileInView={later ? { opacity: 1, y: 0 } : undefined}
      viewport={later ? { once: true, amount: 0.05 } : undefined}
      exit="gone"
      transition={calm ? { duration: 0 } : opening ? { duration: .24, ease: [.23, 1, .32, 1], delay: later ? 0 : index * .026 } : spring}
    >
      {left && (
        <div className={`band invert fy-left fy-left-${leaving(id) < 0 ? 'l' : 'r'}`} role="status">
          <div className="in fy-left-in">
            <Icon name={left === 'dismissed' ? 'close' : 'check'} /> {left === 'launched' ? t.launched : left === 'sent' ? t.sent : t.dismissed}
          </div>
        </div>
      )}
      <motion.div className="fy-slot-body" variants={variants.body}>
        <ForYouItemView item={item} alt={alt} />
      </motion.div>
    </motion.div>
  )
}

/** Posts touch: the colour change alone tells one from the next. Two neighbours in the same colour: the second takes
 * its colour a step deeper (or lighter), so the edge always shows, in every theme. */
export function altsOf(items: ForYouItem[], colorOf: (i: ForYouItem) => string): boolean[] {
  const out: boolean[] = []
  items.forEach((it, i) => out.push(i > 0 && colorOf(it) === colorOf(items[i - 1]) && !out[i - 1]))
  return out
}

function Stream({ items }: { items: ForYouItem[] }) {
  const t = useT(M)
  const [expanded, setExpanded] = useState(false)
  // Group only untouched onboarding questions. Active conversations and choices always stay in the stream.
  const optional = items.some((i) => i.tone === 'result' && !i.outcome && !i.quiet)
    ? items.filter((i) => i.talk?.kind === 'first' && i.talk.state === 'open' && !i.talk.opened && !i.talk.lines.length)
    : []
  const folded = new Set(expanded ? [] : optional.slice(1))
  const visible = folded.size ? items.filter((i) => !folded.has(i)) : items
  const opening = useRef(true)
  useEffect(() => {
    // The first real batch can arrive after the loading scene. Keep its final height from the first paint.
    if (items.length) opening.current = false
  }, [items.length])
  const { colors } = useApp()
  const authors = useAuthors()
  // A talk stands on the page's own ground (talks.css), whatever its project's colour: so does a post of weevboss's.
  const alts = altsOf(visible, (i) => (i.talk ? 'var(--agent)' : String((itemSlot(i, colors, authors) as Record<string, unknown>)['--c'] ?? '')))
  return (
    <AnimatePresence>
      {visible.map((it, i) => {
        if (it === optional[0] && !expanded) return (
          <Line key="setup-questions" className="fy-setup" go={null} value={<Icon name="chevron" dir="down" />} onClick={() => setExpanded(true)}>
            {t.setupQuestions(optional.length)}
          </Line>
        )
        return <Slot key={it.id} item={it} index={i} alt={alts[i]} opening={opening.current} />
      })}
    </AnimatePresence>
  )
}

/** « Pour toi » in full screen. who: the participant isolated at opening (else the one chosen last time). */
const feedScroll = new Map<string, number>()
export function ForYouPage(_: { who?: string } = {}) {
  const t = useT(M)
  const { back } = useApp()
  const fy = useForYou()
  const page = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  usePageChrome('agent', page)
  const move = usePageMotion()
  const { showFresh, setReading } = fy
  useLayoutEffect(() => {
    // Opening the page is a fresh look: what waited comes in, in the server's order.
    showFresh()
    heading.current?.focus({ preventScroll: true })
    const y = feedScroll.get(SCROLL_KEY) ?? 0
    if (body.current) body.current.scrollTop = y
    setReading(y > 48)
    return () => setReading(false)
  }, [showFresh, setReading])
  // The visit ends with the page: a talk that ended under the person's eyes stayed until now (talk-ended.ts).
  useEffect(() => () => { forgetEnded(); endVisit() }, [])

  const toTop = (smooth: boolean) => body.current?.scrollTo?.({ top: 0, behavior: smooth && !reduced() ? 'smooth' : 'auto' })
  // One single stream: no filter, no section; only items that have a layout, at most STREAM_CAP of them.
  const shown = useMemo(() => streamOf(fy.items), [fy.items])
  // Near its end, the posts kept as history come in below, as far back as they go (foryou-older.ts).
  const older = useForYouOlder(body, fy.feed?.items)
  const history = useMemo(() => olderStream(fy.items, older.items, shown), [fy.items, older.items, shown])
  const stream = useMemo(() => (history.length ? [...shown, ...history] : shown), [shown, history])
  // What stays in view and what is tapped, kept on this machine only (foryou-looks.ts).
  useLooks(page, stream)
  const [sheet, setSheet] = useState<ForYouItem | null>(null)
  const closeSheet = useCallback(() => setSheet(null), [])

  return (
    <motion.div ref={page} className="page fy-page" style={slot('agent')} {...move} role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="page-head band tone fy-top">
        <div className="in fy-top-in">
          <button className="back" onClick={back} aria-label={t.back}>
            <span aria-hidden>
              <Icon name="chevron" dir="left" />
            </span>
          </button>
          <div className="fy-words">
            <h1 ref={heading} tabIndex={-1} className="word on">
              {t.title}
            </h1>
          </div>
        </div>
      </div>
      <div ref={body} className="page-body fy-body" data-scroll onScroll={(e) => { feedScroll.set(SCROLL_KEY, e.currentTarget.scrollTop); setReading(e.currentTarget.scrollTop > 48) }}>
        <AnimatePresence initial={false}>
          {fy.fresh > 0 && (
            <Notice key="fresh-notice" eventId={noticeKey('fresh-items', fy.feed?.items.map(feedNoticeKey))}>
            <motion.button
              key="fresh"
              className="band invert fy-fresh"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={spring}
              onClick={() => {
                showFresh()
                toTop(true)
              }}
            >
              <span className="in fy-fresh-in">
                <Icon name="arrow" /> {t.fresh(fy.fresh)}
              </span>
            </motion.button>
            </Notice>
          )}
        </AnimatePresence>
        <SheetCtx.Provider value={setSheet}>
          <Stream items={stream} />
        </SheetCtx.Provider>
        {/* Keep the scene until the first visible batch, including any posts loaded from history. */}
        {!stream.length && (!fy.feed || older.more) && <WeevilLoading kind="feed" />}
        {!stream.length && fy.feed && !older.more && (
          <WeevilEmpty className="fy-end fy-quiet" label={t.empty} />
        )}
        <div className="fill" />
      </div>
      <AnimatePresence>{sheet && <PostSheet key={sheet.id} item={sheet} onClose={closeSheet} />}</AnimatePresence>
    </motion.div>
  )
}

/** One media of the stream, alone and whole, on the page's colour (never black). Back: the chevron or a swipe right. */
export function MediaPage({ url, type, name, set }: { url: string; type: 'image' | 'video'; name: string; set?: { url: string; name: string }[] }) {
  const t = useT(M)
  const { back } = useApp()
  const page = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const picture = useRef<HTMLImageElement>(null)
  const reel = useRef<HTMLDivElement>(null)
  // Several photos sent together: one reel, a swipe from one to the next, opened on the one tapped.
  const many = type === 'image' && !!set && set.length > 1 ? set : null
  const [at, setAt] = useState(() => Math.max(0, many?.findIndex((p) => p.url === url) ?? 0))
  const shown = many ? many[at] ?? many[0] : { url, name }
  // A file that is no longer there (moved, cleaned up): one calm line on the page's colour, never the browser's broken
  // picture or an empty black player.
  const [broken, setBroken] = useState(false)
  useLayoutEffect(() => {
    const el = reel.current
    if (el) el.scrollLeft = at * el.clientWidth
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  usePageChrome('agent', page)
  const move = usePageMotion()
  // A long press on the photo saves it, as the system's own callout would (the host turns that callout off). A video
  // keeps its long presses for the player's bar.
  useLongPressSave(many ? reel : picture, { url: shown.url, name: shown.name, type })
  // The player's own bar (scrubbing) keeps its drags; so does the reel (its swipe goes to the next photo).
  useOwnSwipe(video, type === 'video')
  useOwnSwipe(reel, !!many)
  return (
    <motion.div ref={page} className="page fy-viewer" style={slot('agent')} {...move} role="dialog" aria-modal="true" aria-label={name}>
      <div className="fy-viewer-top">
        <button className="ch" onClick={back} aria-label={t.back}>
          <Icon name="chevron" dir="left" />
        </button>
      </div>
      <div className="fy-stage save-media-host">
        {broken ? <p className="fy-viewer-gone" role="status">{t.mediaGone}</p>
          : type === 'video' ? <video ref={video} src={url} controls autoPlay playsInline loop aria-label={name} onError={() => setBroken(true)} />
          : many ? (
            <div ref={reel} className="fy-reel" onScroll={(e) => { const el = e.currentTarget; setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))) }}>
              {many.map((p) => <img key={p.url} src={p.url} alt={p.name} draggable={false} />)}
            </div>
          ) : <img ref={picture} src={url} alt={name} draggable={false} onError={() => setBroken(true)} />}
        {!broken && <SaveMediaButton target={{ url: shown.url, name: shown.name, type }} />}
      </div>
    </motion.div>
  )
}