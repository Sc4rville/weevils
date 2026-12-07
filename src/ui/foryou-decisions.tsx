// A « decisions » post (shared/foryou.ts ForYouDecision): the few choices that are the person's alone, in one place.
// Each open one is a card of its own, inverted on the post's band (ink ground, the band's colour for the words: what
// waits for you, readable at a glance on every theme): where it waits, the short question, and its answers as chips to
// tap; a list is ticked in small boxes, then sent. A tap records the answer and sends it back to where the question
// waits (server/foryou.ts decide); the card then says what was answered. Answered before this look: one quiet line at
// the end (« 4 answered »), opened with a tap; the post's title counts only what is still open.
import { useRef, useState } from 'react'
import type { ForYouDecision, ForYouItem } from '../../shared/foryou.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/foryou'
import { useForYouOpen } from './foryou-open'
import { useForYou } from './foryou-store'

const buzz = () => navigator.vibrate?.(8)

function Decision({ item, d, onAnswer }: { item: ForYouItem; d: ForYouDecision; onAnswer?: (id: string) => void }) {
  const t = useT(M)
  const fy = useForYou()
  const open = useForYouOpen()
  const [ticked, setTicked] = useState<string[]>([])
  // Sent and not yet back in the stream: shown as answered at once, so a second tap has nothing to hit.
  const [sent, setSent] = useState<string[] | null>(null)
  const [err, setErr] = useState('')
  const answered = d.answer?.choices ?? sent
  const send = async (choices: string[]) => {
    if (answered) return
    buzz()
    setErr('')
    setSent(choices)
    onAnswer?.(d.id)
    try {
      await api.foryouDecide(item.id, d.id, choices)
      fy.refresh()
    } catch (e) {
      setSent(null)
      setErr((e as Error).message)
    }
  }
  const labels = answered ? d.choices.filter((c) => answered.includes(c.id)).map((c) => c.label) : []
  return (
    <section className={`fy-dec${answered ? ' done' : ''}`} aria-label={d.question}>
      {d.from && (d.open
        ? <button type="button" className="fy-dec-from living lk-open" onClick={() => open(d.open!, item.projectId)}>{d.from}</button>
        : <p className="fy-dec-from">{d.from}</p>)}
      <p className="fy-dec-q">{d.question}</p>
      {d.note && !answered && <p className="fy-dec-note">{d.note}</p>}
      {answered ? (
        <ul className="fy-dec-said">
          {(labels.length ? labels : [t.decisionNone]).map((l) => <li key={l}><span aria-hidden>✓ </span>{l}</li>)}
        </ul>
      ) : d.many ? (
        <>
          <ul className="fy-dec-ticks">
            {d.choices.map((c) => (
              <li key={c.id}>
                <label className="fy-dec-tick">
                  <input type="checkbox" checked={ticked.includes(c.id)} onChange={(e) => setTicked((v) => (e.target.checked ? [...v, c.id] : v.filter((x) => x !== c.id)))} />
                  <span className="fy-dec-box" aria-hidden />
                  <span>{c.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="fy-dec-picks">
            <button type="button" className="fy-dec-pick main" disabled={!ticked.length} onClick={() => void send(ticked)}>{t.decisionSend(ticked.length)}</button>
            <button type="button" className="fy-dec-pick" onClick={() => void send([])}>{t.decisionNone}</button>
          </p>
        </>
      ) : (
        <p className="fy-dec-picks">
          {d.choices.map((c) => <button key={c.id} type="button" className="fy-dec-pick" onClick={() => void send([c.id])}>{c.label}</button>)}
        </p>
      )}
      {err && <p className="fy-dec-err" role="alert">{err}</p>}
    </section>
  )
}

/** The decisions of a post: the open ones as cards, one under the other; the ones answered before, folded in one line. */
export function Decisions({ item }: { item: ForYouItem }) {
  const t = useT(M)
  const [unfolded, setUnfolded] = useState(false)
  // Answered while this post is on screen: the card stays where it was and says what was picked (the eye sees it
  // land); it joins the fold only on the next look.
  const here = useRef(new Set<string>())
  const list = item.decisions ?? []
  if (!list.length) return null
  const open = list.filter((d) => !d.answer || here.current.has(d.id))
  const answered = list.filter((d) => !open.includes(d))
  const said = answered.map((d) => <Decision key={d.id} item={item} d={d} />)
  return (
    <div className="in fy-decs">
      {open.map((d) => <Decision key={d.id} item={item} d={d} onAnswer={(id) => here.current.add(id)} />)}
      {/* All answered: the post is a record, its answers are what it says. */}
      {!!answered.length && (open.length ? (
        <>
          <button type="button" className="fy-dec-fold living lk-look" aria-expanded={unfolded} onClick={() => setUnfolded((v) => !v)}>
            <span aria-hidden>✓ </span>{t.decisionsAnswered(answered.length)}<span className="fy-dec-fold-mark" aria-hidden />
          </button>
          {unfolded && <div className="fy-dec-past">{said}</div>}
        </>
      ) : <div className="fy-dec-past">{said}</div>)}
    </div>
  )
}
