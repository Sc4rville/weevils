// A talk in For you (shared/talks.ts TalkCard): a designed card, laid out like a magazine cover, that says « we need
// to talk about this ». The colour is the role's (the CEO, the critic…), the kicker says who and about what, the
// headline is big and bold, and each kind has its own layout: a briefing is a front page, a fork shows its two paths
// side by side, « let's agree » draws the choice, a milestone is one giant number, an idea quotes the person's own words
// with their date, « we need to talk » is only those words. No picture needed; one is shown only when it adds something.
// The whole card is one tap: it opens the talk room (talk-room.tsx).
import { useEffect, useRef, type CSSProperties } from 'react'
import { ROLE_SLOT, type TalkCard, type TalkPicture, type TalkRole } from '../../shared/talks.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { intlLocale, useT } from '../i18n'
import M from '../i18n/talks'
import { useApp } from './app-context'
import { useForYou } from './foryou-store'
import { Icon } from './icons'
import { openTalk, unlockTalkAudio } from './talk-store'
import './talks.css'

type T = ReturnType<typeof useT<typeof M.en>>

/** The role's name, in the app's language. */
export function roleName(t: T, role: TalkRole): string {
  return { ceo: t.roleCeo, product: t.roleProduct, support: t.roleSupport, growth: t.roleGrowth, critic: t.roleCritic, finance: t.roleFinance, ops: t.roleOps, you: t.roleYou }[role]
}
/** The role's colour: its slot of the theme's palette, so it reads on every theme. */
export const roleColor = (role: TalkRole) => `var(--p${ROLE_SLOT[role] ?? 11})`
export const roleStyle = (role: TalkRole) => ({ '--c': roleColor(role) }) as CSSProperties

const shortDate = (at: number) => new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' }).format(new Date(at))
const longDate = (at: number) => new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(at))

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

/** A fork's paths, side by side, split by a rule with « or » on it. */
function Paths({ card, t }: { card: TalkCard; t: T }) {
  const [a, b] = card.options ?? []
  if (!a || !b) return null
  return (
    <div className="tk-paths">
      <div className="tk-path"><b>{a.label}</b>{a.detail && <span>{a.detail}</span>}</div>
      <div className="tk-or" aria-hidden><span>{t.or}</span></div>
      <div className="tk-path"><b>{b.label}</b>{b.detail && <span>{b.detail}</span>}</div>
    </div>
  )
}

/** The card's art, per kind (above or under the headline). */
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
          <footer>{t.youSaid(shortDate(card.quote.at))}</footer>
        </blockquote>
      ) : null
    case 'pushback':
      // What the team pushes back on, in plain words (« You said the Mac install is ready. »): never a bare stance.
      return card.against ? <p className="tk-eyebrow">{card.against}</p> : null
    default:
      return null
  }
}

function Below({ card, t }: { card: TalkCard; t: T }) {
  switch (card.kind) {
    case 'briefing':
      return card.figures?.length ? (
        <div className="tk-figures">
          {card.figures.slice(0, 3).map((f) => <p key={f.label}><b>{f.value}</b><span>{f.label}</span></p>)}
        </div>
      ) : null
    case 'fork':
      return <Paths card={card} t={t} />
    case 'next':
      return card.picture?.type === 'next' ? (
        <p className="tk-next">
          <span className="tk-next-from"><Icon name="check" /> {card.picture.from}</span>
          <span className="tk-next-line" aria-hidden />
          <span className="tk-next-to">{card.picture.to ?? '?'}</span>
        </p>
      ) : null
    case 'agree':
      return (
        <>
          {card.picture && <TalkDrawing p={card.picture} />}
          {!!card.options?.length && <ul className="tk-options">{card.options.slice(0, 3).map((o) => <li key={o.id}>{o.label}</li>)}</ul>}
        </>
      )
    case 'pattern':
    case 'worth':
      return card.picture ? <TalkDrawing p={card.picture} /> : null
    default:
      return null
  }
}

/** The card in the stream. */
export function TalkCardView({ item, card }: { item: ForYouItem; card: TalkCard }) {
  const t = useT(M)
  const { snap } = useApp()
  const fy = useForYou()
  const ref = useRef<HTMLElement>(null)
  const project = card.projectId ? snap.projects.find((p) => p.id === card.projectId)?.name ?? card.projectId : ''
  const plain = card.kind === 'plain'
  const headline = plain ? t.weNeedToTalk : card.headline
  // Seen once it stayed in view a moment, like every post.
  const { markSeen } = fy
  useEffect(() => {
    const el = ref.current
    if (item.seen || !el || typeof IntersectionObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(timer)
      if (e.isIntersecting) timer = setTimeout(() => markSeen([item.id]), 1200)
    }, { threshold: 0.5 })
    io.observe(el)
    return () => { clearTimeout(timer); io.disconnect() }
  }, [item.id, item.seen, markSeen])
  return (
    <article ref={ref} className={`band fy-item fy-post tk-card tk-k-${card.kind}`} style={roleStyle(card.role)} data-fy={item.id} data-fy-format="talk">
      <div className="in tk-in">
        <p className="tk-kicker"><b>{roleName(t, card.role)}</b>{project && <span> · {project}</span>}</p>
        <Above card={card} t={t} />
        <h2 className="tk-head">{headline}</h2>
        {!plain && card.dek && <p className="tk-dek">{card.dek}</p>}
        {card.handled && <p className="tk-handled"><Icon name="check" /><span>{card.handled.line}</span></p>}
        <Below card={card} t={t} />
        {card.mediaId && <img className="tk-media" src={`/api/foryou/media/${encodeURIComponent(card.mediaId)}`} alt="" loading="lazy" />}
        <p className="tk-foot living lk-open" aria-hidden>{card.opened ? t.pickUp : t.talk}<Icon name="arrow" dir="right" /></p>
      </div>
      {/* One tap anywhere on the card: the button lies over all of it. */}
      <button type="button" className="tk-hit" aria-haspopup="dialog" aria-label={t.openTalk(headline)} onClick={() => { unlockTalkAudio(); openTalk(card.id, { ...card, lines: [] }) }} />
    </article>
  )
}
