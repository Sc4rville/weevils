// The answers of one question, laid out the same way wherever a question waits on the person (2026-12-17, the owner:
// « there should be check boxes, it's confusing », « and more organised »): the answers as one aligned list, each row
// the same width, the picked one(s) filled in the card's own colour (no outline, no line between rows), then one Send
// at the bottom. Answers that combine are ticked, any number, and sent together. A single answer is picked with a tap
// and goes by itself after a few seconds, the Send filling as it waits: another tap meanwhile changes it, Send sends
// it at once. Used by a decisions post (foryou-decisions.tsx) and by a session's question (foryou-answer.tsx,
// session-question.tsx). Colours come from the card around it (--c, --ink: foryou.css « .fy-dec »).
import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import M from '../i18n/foryou'
import { Icon } from './icons'

/** How long a single tapped answer waits before it goes: long enough to see it and change it. */
export const CHOICE_GRACE_MS = 3000

export function ChoiceCard({ choices, many, onSend, none = false, disabled = false, initial = [] }: {
  choices: { id: string; label: string }[]
  many: boolean
  onSend: (ids: string[]) => void | Promise<void>
  /** A list may also be answered with « none of these » (a decisions post). */
  none?: boolean
  disabled?: boolean
  /** Already ticked where the question lives (an agent's screen shows some boxes ticked). */
  initial?: string[]
}) {
  const t = useT(M)
  const [picked, setPicked] = useState<string[]>(initial)
  const [sent, setSent] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const go = (ids: string[]) => {
    if (sent || disabled) return
    window.clearTimeout(timer.current)
    setSent(true)
    navigator.vibrate?.(8)
    void Promise.resolve(onSend(ids)).catch(() => setSent(false))
  }
  const tap = (id: string) => {
    if (sent || disabled) return
    if (many) return setPicked((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))
    setPicked([id])
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => go([id]), CHOICE_GRACE_MS)
  }
  const waiting = !many && picked.length === 1 && !sent
  return (
    <div className={`fy-dec-choose${sent ? ' sent' : ''}`}>
      <ul className="fy-dec-list" role={many ? 'group' : 'radiogroup'}>
        {choices.map((c) => {
          const on = picked.includes(c.id)
          return (
            <li key={c.id}>
              <button type="button" className={`fy-dec-opt${on ? ' on' : ''}`} role={many ? 'checkbox' : 'radio'} aria-checked={on} disabled={sent || disabled} onClick={() => tap(c.id)}>
                <span className="fy-dec-mark" aria-hidden>{on && <Icon name="check" />}</span>
                <span>{c.label}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="fy-dec-sends">
        {/* key: the fill starts again with each new pick. */}
        <button key={waiting ? picked[0] : 'send'} type="button" className={`fy-dec-send${waiting ? ' waiting' : ''}`} disabled={!picked.length || sent || disabled}
          style={waiting ? { animationDuration: `${CHOICE_GRACE_MS}ms` } : undefined} onClick={() => go(picked)}>
          {t.decisionSend(Math.max(1, picked.length))}
        </button>
        {none && many && !picked.length && <button type="button" className="fy-dec-none" disabled={sent || disabled} onClick={() => go([])}>{t.decisionNone}</button>}
      </p>
    </div>
  )
}
