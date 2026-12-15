// A talk in For you (shared/talks.ts, docs/talks.md): one card of the stream that is the whole conversation. No tap
// opens anything. From top to bottom: who signs it and about which project, with the mental age dial on the same
// line (talk-age.tsx); the announcement, told at the person's mental age (a big headline, a standfirst with its key
// words in bold); the kind's own art (a milestone's number, an idea's quote, a fork's two paths…); the thread once
// there is one; and the field, always there, a quiet line of the page with its caret: you just type. The card grows
// downward with the text and with each line, and the stream follows (talk-follow.ts).
// The thread moves like every thread of the app (src/ui/convo/, docs/conversation-life.md): your line leaves the field
// as the square bubble, the team's words come in as they are written, the line at work says someone is on it.
// The look is the editorial one: the page's own ground, the role's colour as one precise accent (talks.css).
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ROLE_SLOT, clampAge, talkDraftKey, tellingDraftKey, type Talk, type TalkCard, type TalkOption, type TalkPicture, type TalkRole, type TalkTelling } from '../../shared/talks.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { intlLocale, useT } from '../i18n'
import M from '../i18n/talks'
import { useApp } from './app-context'
import { Composer, Prose } from './bits'
import { syncDraft, useDraft } from './convo/drafts'
import { Words } from './convo/live'
import { Presence } from './convo/presence'
import { Draft, Mine, Reply, StreamedDraft, useWatched } from './convo/thread'
import { dictationState } from './dictation'
import { focusBoss } from './follow'
import { useForYou } from './foryou-store'
import { Icon } from './icons'
import { AgeDial, AgeToggle } from './talk-age'
import { useEndInView } from './talk-follow'
import { actInTalk, askTelling, awaitsAnswer, chooseInTalk, clearTalkError, freshTalk, laterTalk, pairStandIns, sayInTalk, seenTalk, settleTalk, streamTalk, tellingBusy, tellingFailed, tellingOf, tookBack, useAge, useTalkLocal, useTalksRev, warmTalk, type TalkLocal } from './talk-store'
import './living-link'
import './talks.css'

type T = ReturnType<typeof useT<typeof M.en>>

/** A card counts as seen once it stayed under the eyes this long (the stream's own timing, foryou.tsx). */
const SEEN_AFTER = 1200
/** A card asks for its telling once it stayed in view this long. */
const TELL_AFTER = 350

/** The role's name, in the app's language. */
export function roleName(t: T, role: TalkRole): string {
  return { ceo: t.roleCeo, product: t.roleProduct, support: t.roleSupport, growth: t.roleGrowth, critic: t.roleCritic, finance: t.roleFinance, ops: t.roleOps, you: t.roleYou }[role]
}
/** The role's colour: its slot of the theme's palette, so it reads on every theme. */
export const roleColor = (role: TalkRole) => `var(--p${ROLE_SLOT[role] ?? 11})`
export const roleStyle = (role: TalkRole) => ({ '--c': roleColor(role) }) as CSSProperties

const shortDate = (at: number) => new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' }).format(new Date(at))
const longDate = (at: number) => new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(at))

// ------------------------------------------------------------------ the kinds' art

/** The small drawings: flat shapes in ink, no picture needed. */
export function TalkDrawing({ p }: { p: TalkPicture }) {
  switch (p.type) {
    case 'machines':
      return (
        <div className="tk-draw tk-machines" role="img" aria-label={p.machines.map((m) => `${m.name} ${Math.round(m.load * 100)} %`).join(', ')}>
          {p.machines.slice(0, 4).map((m) => (
            <div key={m.name} className={`tk-machine${m.heavy ? ' heavy' : ''}`}>
              <div className="tk-machine-box"><span style={{ height: `${Math.max(4, Math.min(100, m.load * 100))}%` }} /></div>
              <span className="tk-machine-name">{m.name}</span>
            </div>
          ))}
        </div>
      )
    case 'engines': {
      return (
        <div className="tk-draw tk-engines" role="img" aria-label={p.engines.map((e) => `${e.name} ${e.out}`).join(', ')}>
          {p.engines.slice(0, 3).map((e) => (
            <div key={e.name} className="tk-engine">
              <span className="tk-engine-name">{e.name}</span>
              <span className="tk-engine-marks">{Array.from({ length: Math.min(12, e.out) }, (_, i) => <i key={i} />)}</span>
            </div>
          ))}
        </div>
      )
    }
    case 'worth': {
      const most = Math.max(p.spent.value, p.out.value, 1)
      return (
        <div className="tk-draw tk-worth">
          {[p.spent, p.out].map((b, i) => (
            <div key={i} className={`tk-bar${i ? ' out' : ''}`}>
              <span className="tk-bar-fill" style={{ width: `${Math.max(3, (b.value / most) * 100)}%` }} />
              <span className="tk-bar-words"><b>{b.value}</b> {b.label}</span>
            </div>
          ))}
        </div>
      )
    }
    case 'pile':
      return (
        <div className="tk-draw tk-pile" role="img" aria-label={`${p.count} ${p.label}`}>
          {Array.from({ length: Math.min(48, p.count) }, (_, i) => <i key={i} />)}
        </div>
      )
    case 'next':
      return null
  }
}

/** A choice of the card: a living link while it can still be taken, its plain words once the person spoke. */
function Choice({ o, live, busy, pick }: { o: TalkOption; live: boolean; busy: boolean; pick: (o: TalkOption) => void }) {
  if (!live) return <b className="tk-chosen">{o.label}</b>
  return <button type="button" className={`living lk-do${busy ? ' busy' : ''}`} disabled={busy} onClick={() => pick(o)}>{o.label}</button>
}

/** What stands over the headline: a briefing's masthead, a milestone's number, an idea's quote, what a pushback
 *  answers. */
function Above({ card, t }: { card: TalkCard; t: T }) {
  switch (card.kind) {
    case 'briefing':
      return <p className="tk-mast"><b>{t.briefing}</b><span>{longDate(card.at)}</span></p>
    case 'milestone':
      return card.figure ? <p className="tk-figure"><b>{card.figure.value}</b><span>{card.figure.label}</span></p> : null
    case 'idea':
      return card.quote ? (
        <blockquote className="tk-quote">
          <p>{card.quote.text}</p>
          <footer><b>{t.roleYou}</b>{t.onDate(shortDate(card.quote.at))}</footer>
        </blockquote>
      ) : null
    case 'pushback':
      // What the team pushes back on, in plain words (« You said the Mac install is ready. »): never a bare stance.
      return card.against ? <p className="tk-against">{card.against}</p> : null
    default:
      return null
  }
}

/** What stands under the announcement: a briefing's figures, a fork's two paths, the step after what shipped, an
 *  agreement's drawing and options, the small drawings. */
function Below({ card, live, busy, pick }: { card: TalkCard; live: boolean; busy: boolean; pick: (o: TalkOption) => void }) {
  const options = card.options ?? []
  switch (card.kind) {
    case 'briefing':
      return (
        <>
          {!!card.figures?.length && <div className="tk-figures">{card.figures.slice(0, 3).map((f) => <p key={f.label}><b>{f.value}</b><span>{f.label}</span></p>)}</div>}
          <Options options={options} live={live} busy={busy} pick={pick} />
        </>
      )
    case 'fork':
      return options.length >= 2 ? (
        <div className="tk-paths">
          {options.slice(0, 2).map((o) => (
            // The whole path is the target: the label's hit area covers the lines around it (talks.css .tk-path).
            <div key={o.id} className="tk-path">
              {o.eyebrow && <span className="tk-path-n">{o.eyebrow}</span>}
              <Choice o={o} live={live} busy={busy} pick={pick} />
              {o.detail && <span>{o.detail}</span>}
            </div>
          ))}
        </div>
      ) : null
    case 'next':
      return (
        <>
          {card.picture?.type === 'next' && (
            <p className="tk-next">
              <span className="tk-next-from"><Icon name="check" /> {card.picture.from}</span>
              <span className="tk-next-line" aria-hidden />
              <span className="tk-next-to">{card.picture.to ?? '?'}</span>
            </p>
          )}
          <Options options={options} live={live} busy={busy} pick={pick} />
        </>
      )
    default:
      return (
        <>
          {card.picture && <TalkDrawing p={card.picture} />}
          <Options options={options} live={live} busy={busy} pick={pick} />
        </>
      )
  }
}

/** The options of an agreement (or of any talk that offers some), one under the other. Once the person spoke they
 *  are gone: the thread took over. */
function Options({ options, live, busy, pick }: { options: TalkOption[]; live: boolean; busy: boolean; pick: (o: TalkOption) => void }) {
  if (!options.length || !live) return null
  return (
    <ul className="tk-acts tk-options">
      {options.slice(0, 4).map((o) => (
        <li key={o.id}>
          <Choice o={o} live busy={busy} pick={pick} />
          {o.detail && <span>{o.detail}</span>}
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------ the announcement, told at an age

/** A telling as one text, the way its words travel while it is written: the headline, a blank line, the text. */
export const tellingText = (t: Pick<TalkTelling, 'headline' | 'text'>) => `${t.headline}\n\n${t.text}`
/** The other way round, for as much of it as is there. */
export function splitTelling(s: string): { headline: string; text: string } {
  const at = s.indexOf('\n')
  const headline = (at < 0 ? s : s.slice(0, at)).replace(/^#+\s*/, '').replace(/\*\*/g, '').trim()
  return { headline, text: at < 0 ? '' : s.slice(at + 1).trim() }
}

/** A headline over this many characters is set a size down; over the second, a toddler's telling is not set huge. */
const HEAD_LONG = 72
const HEAD_WORDY = 26

/** The headline and the standfirst. `old`: the text it replaces, kept (stepped back) until the new one has its
 *  first words, so the card never folds while it is told again. */
function Told({ headline, text, old }: { headline: string; text: string; old?: string }) {
  return (
    <>
      <h2 className={`tk-head${headline.length > HEAD_LONG ? ' long' : ''}${headline.length > HEAD_WORDY ? ' wordy' : ''}`}><Words s={headline} /></h2>
      {text ? <div className="tk-tell"><Prose text={text} /></div> : old ? <div className="tk-tell tk-old"><Prose text={old} /></div> : null}
    </>
  )
}

/** What the card says: the talk told at the person's age when it is written, its plain headline and dek until then.
 *  While a telling is being written (asked by this card: `busy`), the words step back, then the new ones come in as
 *  they are written (the stream's key `telling:<talk id>`), and the telling itself carries on from the same word. */
function Announcement({ talk, age, have, busy, back, onWriting }: {
  talk: Talk; age: number; have: TalkTelling | undefined; busy: boolean
  /** The words shown are about to be replaced. */
  back: boolean
  /** The first words of the telling at this age show (or, undefined, none is being written any more): the card sets
   *  its type for that age from then, while the old words are stepped back, never when the last word lands. */
  onWriting: (age: number | undefined) => void
}) {
  const key = tellingDraftKey(talk.id)
  // The last telling shown: it stays, stepped back, while the next one is on its way.
  const [last, setLast] = useState<TalkTelling | undefined>(have ?? talk.telling)
  if (have && have !== last) setLast(have)
  const shown = have ?? last
  const written = useDraft(key, busy && !have ? '' : undefined)
  const coming = written ? age : undefined
  useLayoutEffect(() => { onWriting(coming) }, [coming, onWriting])
  // The tellings whose words came in under the person's eyes: they carry on from their draft, the others are just there.
  const watched = useRef(new Set<number>())
  if (busy) watched.current.add(age)
  const box = useRef<HTMLDivElement>(null)
  // While it is told again the block keeps at least its height: nothing under it jumps up and down with the words.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.minHeight = busy ? `${el.offsetHeight}px` : ''
  }, [busy])
  const plain = { headline: talk.headline, text: talk.dek ?? '' }
  const old = shown ?? plain
  return (
    <div ref={box} className={`tk-told${back && !written ? ' tk-stepped' : ''}`} aria-live="polite" aria-busy={busy || undefined}>
      {written ? (
        <Draft text={written} conv={key}>{(part) => { const p = splitTelling(part); return <Told headline={p.headline || old.headline} text={p.text} old={old.text} /> }}</Draft>
      ) : have ? (
        <Reply key={`${talk.id}:${age}`} id={`telling:${talk.id}:${age}`} text={tellingText(have)} at={0} conv={key} watched={watched.current.has(age)}>
          {(part) => { const p = splitTelling(part); return <Told headline={p.headline} text={p.text} /> }}
        </Reply>
      ) : <Told headline={old.headline} text={old.text} />}
    </div>
  )
}

// ------------------------------------------------------------------ the thread

const Dots = () => <span className="tk-dots" aria-hidden><i /><i /><i /></span>

/** The line at work under the answer being written. Its own component: the words arriving redraw this line and the
 *  draft above it, never the thread. */
function AtWork({ id, role, snap, doing, since, t }: { id: string; role: string; snap: string; /** What the team is on, when the talk says it (« Reading discounts.ts »). */ doing?: string; since: number; t: T }) {
  const writing = !!useDraft(talkDraftKey(id), snap)
  return (
    <div className="tk-at life-arrive">
      <Presence author={role} words={doing?.trim() || (writing ? t.writing : t.thinking)} writing={writing} since={since || null} mark={<Dots />} />
    </div>
  )
}

/** The ways out the team offers under its last line: an action for weevboss, the session already on it, weevboss
 *  itself. */
function Exits({ item, talk, busy, t }: { item: ForYouItem; talk: Talk; busy: TalkLocal['acting']; t: T }) {
  const app = useApp()
  const x = talk.exits
  if (!x || talk.state !== 'open' || !(x.action || x.session || x.boss)) return null
  const off = !!busy
  return (
    <p className="tk-acts">
      {x.action && <button type="button" className={`living lk-do${busy === 'action' ? ' busy' : ''}`} disabled={off} onClick={() => void actInTalk(item, { to: 'action', text: x.action })}>{x.action}</button>}
      {x.session && <button type="button" className="living lk-open" onClick={() => app.push({ kind: 'session', id: x.session!.id })}>{t.continueIn(x.session.name)}</button>}
      {x.boss && <button type="button" className={`living lk-open${busy === 'boss' ? ' busy' : ''}`} data-look="action" disabled={off} onClick={() => void actInTalk(item, { to: 'boss' })}>{t.takeToBoss}</button>}
    </p>
  )
}

/** The thread inside the card: the person's lines as the app's own square bubble, the team's as plain text with the
 *  role's name running into the first words, the answer as it is written, the line at work. */
/** A thread found again with more lines than this folds all but its last few (FOLD_KEEP) behind « Earlier ». */
const FOLD_OVER = 6
const FOLD_KEEP = 4

const Thread = memo(function Thread({ item, talk, local, thinking }: { item: ForYouItem; talk: Talk; local: TalkLocal; thinking: boolean }) {
  const t = useT(M)
  const cameLater = useWatched()
  const conv = talkDraftKey(talk.id)
  const { waiting, alias } = pairStandIns(talk.lines, local.pending, local.alias)
  const lastTeam = talk.lines.reduce((at, l, i) => (l.who === 'team' ? i : at), -1)
  const exits = <Exits item={item} talk={talk} busy={local.acting} t={t} />
  const lastWho = waiting.length ? 'you' : talk.lines.at(-1)?.who
  // A long talk found again (its lines were there when the card was drawn) shows its last few; the rest waits behind
  // one quiet link. What is said while the person is here never folds.
  const [folded, setFolded] = useState(() => (talk.lines.length > FOLD_OVER ? talk.lines.length - FOLD_KEEP : 0))
  // When the stream says the team is writing, since when; when a line of this device is on its way, since it left.
  const [since, setSince] = useState(0)
  useEffect(() => { setSince(thinking ? local.since || Date.now() : 0) }, [thinking, local.since])
  if (!talk.lines.length && !waiting.length && !thinking) return talk.exits ? <div className="tk-thread tk-bare">{exits}</div> : null
  // One list for the lines and the stand-ins: a stand-in's bubble stays the same bubble when the server's copy takes
  // its key.
  const turns: ReactNode[] = talk.lines.map((l, i) => {
    const key = alias[l.id] ?? l.id
    const came = cameLater(key)
    if (l.who === 'you') return <Mine key={key} className="nx-talk-turn you" flies={came}><p>{l.text}</p></Mine>
    const role = l.role ?? talk.role
    const before = talk.lines[i - 1]
    const named = !before || before.who !== 'team' || (before.role ?? talk.role) !== role
    return (
      <div key={key} className={`tk-turn team${named ? '' : ' more'}`}>
        {named && <span className="tk-who">{roleName(t, role)}</span>}
        <Reply id={l.id} text={l.text} at={came ? Date.now() : 0} conv={conv} watched={came}>{(part) => <Prose text={part} />}</Reply>
        {i === lastTeam && exits}
      </div>
    )
  })
  // The lines on their way: there at once, a touch lighter until the server has them.
  for (const p of waiting) { cameLater(p.key); turns.push(<Mine key={p.key} className="nx-talk-turn you sending" flies><p>{p.text}</p></Mine>) }
  return (
    <div className="tk-thread">
      {folded > 0 && <button type="button" className="tk-earlier living lk-open" onClick={() => setFolded(0)}>{t.earlier}</button>}
      {folded > 0 ? turns.slice(folded) : turns}
      {lastTeam < 0 && talk.lines.length > 0 && exits}
      {/* The answer as it is written, then the line itself takes its place and carries on from the same word. */}
      {thinking && (
        <StreamedDraft k={conv} snap={talk.writing ?? ''} conv={conv}
          frame={(words) => <div className={`tk-turn team draft${lastWho === 'team' ? ' more' : ''}`}>{lastWho !== 'team' && <span className="tk-who">{roleName(t, talk.role)}</span>}{words}</div>}>
          {(part) => <Prose text={part} />}
        </StreamedDraft>
      )}
      {thinking && <AtWork id={talk.id} role={roleName(t, talk.role)} snap={talk.writing ?? ''} doing={talk.doing} since={since} t={t} />}
    </div>
  )
})

// ------------------------------------------------------------------ the field

/** Where the person last put a finger or the mouse down, and when. A field that took the focus by itself (a computer
 *  readies the box in front, right after the click that opened the page) is not yet someone about to write: only a
 *  tap in the field itself is. */
let tapped: { at: number; on: EventTarget | null } = { at: 0, on: null }
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => void (tapped = { at: Date.now(), on: e.target }), true)

/** The field: the app's own box to write in (the same dictation, the same keys), dressed as a quiet line of the page.
 *  What is sent shows at once in the thread; a line that did not get through comes back here. */
function Field({ item, id, back }: { item: ForYouItem; id: string; back: TalkLocal['back'] }) {
  const t = useT(M)
  // Once per focus: the model that will answer may be started ahead. A focus that does not follow a tap in the field
  // (taken by the box itself, or reached with Tab) waits for the first key.
  const warmed = useRef(false)
  const warm = () => { if (!warmed.current) { warmed.current = true; warmTalk(id) } }
  // Words given back after a failed send go into the box once (the box keeps them from there).
  useEffect(() => { if (back) tookBack(id) }, [back, id])
  return (
    <div className="tk-field"
      onFocus={(e) => { if (!(e.target instanceof HTMLTextAreaElement)) return; warmed.current = false; if (Date.now() - tapped.at < 1500 && tapped.on instanceof Node && e.currentTarget.contains(tapped.on)) warm() }}
      onInput={() => { warm(); clearTalkError(id) }}>
      <Composer multiline voice voiceSends sayErrors className="tk-box" draftKey={`talk:${id}`} placeholder="" label={t.writeHere}
        draft={back ? { text: back.text, n: back.n } : undefined}
        onSend={(text) => { void sayInTalk(item, { text, via: dictationState() === 'off' ? 'text' : 'voice' }) }} />
    </div>
  )
}

// ------------------------------------------------------------------ the card

/** Where the card is on screen: `near` as soon as a part of it shows (it may ask for what it lacks), `under` once
 *  half of it is under the eyes, or it fills half the screen (it is being read). Without an observer: both. */
function useSight(ref: React.RefObject<Element | null>): { near: boolean; under: boolean } {
  const [sight, setSight] = useState({ near: false, under: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') return void setSight({ near: true, under: true })
    const io = new IntersectionObserver(([e]) => {
      const fills = !!e.rootBounds && e.intersectionRect.height >= e.rootBounds.height * 0.5
      const next = { near: e.isIntersecting, under: e.isIntersecting && (e.intersectionRatio >= 0.5 || fills) }
      setSight((s) => (s.near === next.near && s.under === next.under ? s : next))
    }, { threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return sight
}

/** The card in the stream. `alt`: the post above stands on the same ground, this one takes it a step deeper. */
export function TalkCardView({ item, alt }: { item: ForYouItem; alt?: boolean }) {
  const t = useT(M)
  const { snap } = useApp()
  const { markSeen } = useForYou()
  // A server from before the talk rode whole in its item sends the card alone: a talk with no line yet.
  const base = useMemo<Talk>(() => (Array.isArray(item.talk!.lines) ? item.talk! : { ...item.talk!, lines: [] }), [item.talk])
  const local = useTalkLocal(base.id)
  const talk = freshTalk(base, local.talk)
  const id = talk.id
  const open = talk.state === 'open'
  const ref = useRef<HTMLElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const ageBtn = useRef<HTMLButtonElement>(null)
  const dialId = useId()
  const [dial, setDial] = useState(false)
  const { near, under } = useSight(ref)

  // What the stream brought: the device drops what it held ahead of it, notes the telling and the person's age.
  useEffect(() => { streamTalk(base) }, [base])

  // Seen once it stayed under the eyes a moment, like every post; the server is told the talk was looked at (a next
  // move's proposal is written then, under the person's eyes).
  const { opened } = talk
  useEffect(() => {
    if (!under || !open) return
    const timer = setTimeout(() => {
      if (!item.seen) markSeen([item.id])
      seenTalk({ id, opened, state: 'open' } as Talk)
    }, SEEN_AFTER)
    return () => clearTimeout(timer)
  }, [under, open, item.id, item.seen, id, opened, markSeen])

  // The answer being written: the stream's deltas travel under the talk's key, which no snapshot knows; the card keeps
  // the draft store in step with what the talk says, and ends the draft when its line has landed. A line landing is
  // the end of its draft whatever else is on its way (a second line sent, a call still open): the server sends
  // nothing when a draft ends, and the same words must never show twice, as the line and as its draft.
  const thinking = open && (!!talk.thinking || awaitsAnswer(talk.lines, local.flights))
  const writing = talk.writing
  const teamLast = talk.lines.reduce<string | undefined>((at, l) => (l.who === 'team' ? l.id : at), undefined)
  const landed = useRef(teamLast)
  useLayoutEffect(() => {
    const key = talkDraftKey(id)
    if (landed.current !== teamLast) { landed.current = teamLast; syncDraft(key, undefined) }
    syncDraft(key, thinking ? writing ?? '' : undefined)
  }, [id, thinking, writing, teamLast])

  // The mental age, and the talk told at it: asked once the card is in view and the finger has let go of the dial.
  const { age, moving, touched } = useAge()
  useTalksRev()
  const have = tellingOf(id, age) ?? (talk.telling && clampAge(talk.telling.age) === age ? talk.telling : undefined)
  const busy = !have && tellingBusy(id, age)
  // (A card only passing by, while the stream settles or scrolls fast, asks for nothing.)
  useEffect(() => {
    if (!near || !open || moving || have) return
    const timer = setTimeout(() => askTelling(id, age), TELL_AFTER)
    return () => clearTimeout(timer)
  }, [near, open, moving, have, id, age])
  // The age the words on the card were told at (none: its plain headline).
  const [toldAt, setToldAt] = useState<number | undefined>(have?.age ?? talk.telling?.age)
  if (have && have.age !== toldAt) setToldAt(have.age)
  // The age whose words are coming in, from their first one: the type is set for it from then on.
  const [comingAt, setComingAt] = useState<number>()
  const setAt = comingAt ?? toldAt
  // The words step back while the dial is on another age, and from the choice until the telling asked for shows:
  // one step back, held (never back to full ink between the release and the call). A telling that could not be
  // written leaves the words as they were.
  const back = open && age !== toldAt && (moving || (touched && !have && !tellingFailed(id, age)))

  const toggleDial = () => { if (!dial) warmTalk(id); setDial((v) => !v) }
  const closeDial = (focus?: boolean) => { setDial(false); if (focus) ageBtn.current?.focus({ preventScroll: true }) }

  // With a mouse, a drag in the card selects its text; the page's swipe (back) keeps the finger.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const own = (e: PointerEvent) => { if (e.pointerType === 'mouse') e.stopPropagation() }
    el.addEventListener('pointerdown', own)
    return () => el.removeEventListener('pointerdown', own)
  }, [])

  const spoke = talk.lines.some((l) => l.who === 'you') || local.pending.length > 0
  const lines = talk.lines.length + local.pending.length
  useEndInView(ref, foot, open, `${lines}:${thinking}:${local.error}`)

  const project = talk.projectId ? snap.projects.find((p) => p.id === talk.projectId)?.name ?? talk.projectId : ''
  const pick = (o: TalkOption) => void chooseInTalk(item, o)
  const hold = local.wrapping || !!local.acting
  const cls = ['band', 'fy-item', 'fy-post', 'tk-card', `tk-k-${talk.kind}`, alt && 'fy-alt', dial && 'dial-open', setAt !== undefined && setAt <= 2 && 'age-low', setAt !== undefined && setAt >= 13 && 'age-high', !open && 'tk-over']
  let end: ReactNode = null
  if (!open) {
    const o = talk.outcome
    // What a yes started is said in the words that were sent (the action weevboss now holds), unless they are the
    // person's own last line, which sits right above (an order in their words, or the action they tapped): never the
    // same words twice. Then where it went.
    const last = [...talk.lines].reverse().find((l) => l.who === 'you')
    end = o?.boss || o?.sent
      ? <>{o.sent && last?.text.trim() !== o.sent.trim() && <b className="tk-ended-what">{o.sent}</b>}<button type="button" className="living lk-open" onClick={() => focusBoss()}>{o.boss ? t.bossTakesIt : t.sentToBoss}</button></>
      : <span>{t.wrappedUp}</span>
  }
  return (
    <article ref={ref} className={cls.filter(Boolean).join(' ')} style={roleStyle(talk.role)} data-fy={item.id} data-fy-format="talk">
      <div className="in tk-in">
        <div className="tk-top">
          <p className="tk-kicker"><b>{roleName(t, talk.role)}</b>{project && <span> · {project}</span>}</p>
          {open && <AgeToggle at={ageBtn} open={dial} dial={dialId} onToggle={toggleDial} />}
        </div>
        {open && dial && <AgeDial id={dialId} onClose={closeDial} />}
        <Above card={talk} t={t} />
        <Announcement talk={talk} age={age} have={have} busy={busy} back={back} onWriting={setComingAt} />
        {talk.handled && <p className="tk-handled"><Icon name="check" /><span>{talk.handled.line}</span></p>}
        <Below card={talk} live={open && !spoke} busy={hold} pick={pick} />
        {talk.mediaId && <img className="tk-media" src={`/api/foryou/media/${encodeURIComponent(talk.mediaId)}`} alt="" loading="lazy" />}
        {/* The end of the card, where it grows: the thread, then the field. The stream follows this part only. */}
        <div ref={foot} className="tk-live">
          <Thread item={item} talk={talk} local={local} thinking={thinking} />
          {open ? (
            <div className="tk-foot">
              {local.error && <p className="tk-note" role="status">{local.error}</p>}
              <Field item={item} id={id} back={local.back} />
              <p className="tk-aside">
                {spoke && <button type="button" className={`living lk-do${local.wrapping ? ' busy' : ''}`} disabled={hold} onClick={() => void settleTalk(item)}>{local.wrapping ? t.wrapping : t.wrapUp}</button>}
                <button type="button" className="living lk-do" disabled={hold} onClick={() => void laterTalk(item)}>{t.notNow}</button>
              </p>
            </div>
          ) : <p className="tk-ended" role="status">{end}</p>}
        </div>
      </div>
    </article>
  )
}
