// The mental age dial (shared/talks.ts « Mental age », docs/talks.md): how every talk is told, from 1 (told like to a
// toddler) to 14 (what really happened underneath). At rest it is « Mental age 5 » at the top of a talk card. Tapped,
// it opens in place: fourteen figures over one flat line, the chosen one large in the role's colour, a few words
// that name the level. A real range input lies over it all (the finger, the arrow keys, Home and End, a screen
// reader). The number follows the finger on every card at once; the choice is only sent when the finger lets go
// (talk-store.ts commitAge), and the scale folds back a moment later, on Escape, or on a tap elsewhere.
import { useEffect, useRef } from 'react'
import { AGE_MAX, AGE_MIN } from '../../shared/talks.ts'
import { useT } from '../i18n'
import M from '../i18n/talks'
import { Rolling } from './convo/presence'
import { commitAge, moveAge, useAge } from './talk-store'

type T = ReturnType<typeof useT<typeof M.en>>

/** How long the open scale stays after the choice, before it folds back. */
export const FOLD_MS = 1500

/** What an age tells, in a few words: one phrase per band of the levels (1–2, 3–5, 6–9, 10–12, 13–14). */
export function ageWords(t: T, age: number): string {
  return age <= 2 ? t.ageFeeling : age <= 5 ? t.ageEveryday : age <= 9 ? t.ageCause : age <= 12 ? t.ageTerms : t.ageDeep
}

const STEPS = Array.from({ length: AGE_MAX - AGE_MIN + 1 }, (_, i) => AGE_MIN + i)

/** « Mental age 5 », on the card's top line: a tap opens the scale under it (and folds it back). */
export function AgeToggle({ open, dial, onToggle, at }: { open: boolean; dial: string; onToggle: () => void; at?: React.Ref<HTMLButtonElement> }) {
  const t = useT(M)
  const { age } = useAge()
  return (
    <button ref={at} type="button" className="tk-age" aria-expanded={open} aria-controls={dial} onClick={onToggle}>
      <span className="tk-age-w">{t.mentalAge}</span>
      <b className="tk-age-n">{age}</b>
    </button>
  )
}

/** The open scale. `onClose(back)`: fold it (back: by the keyboard, the focus returns to « Mental age »). */
export function AgeDial({ id, onClose }: { id: string; onClose: (back?: boolean) => void }) {
  const t = useT(M)
  const { age } = useAge()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const fold = useRef<ReturnType<typeof setTimeout>>(undefined)
  const close = useRef(onClose)
  close.current = onClose
  const said = ageWords(t, age)
  // Each figure stands in the middle of its fourteenth of the line.
  const x = ((age - AGE_MIN + 0.5) / STEPS.length) * 100

  const moved = useRef(false)
  const move = (n: number) => {
    clearTimeout(fold.current)
    moved.current = true
    moveAge(n)
  }
  // Only a move that ended folds the scale: the key that opened it, or a focus passing by, changes nothing.
  const letGo = () => {
    if (!moved.current) return
    moved.current = false
    commitAge()
    clearTimeout(fold.current)
    fold.current = setTimeout(() => close.current(), FOLD_MS)
  }
  useEffect(() => {
    // Ready for the arrow keys as it opens; a range input brings no keyboard up on a phone.
    input.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      commitAge()
      close.current(true)
    }
    const down = (e: Event) => {
      const el = e.target as Element | null
      if (box.current?.contains(el) || el?.closest?.(`[aria-controls="${id}"]`)) return
      commitAge()
      close.current()
    }
    // The finger on the scale is the scale's: the page's swipe (back) never starts under it.
    const own = (e: Event) => e.stopPropagation()
    const el = box.current
    el?.addEventListener('pointerdown', own)
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', down, true)
    return () => {
      clearTimeout(fold.current)
      el?.removeEventListener('pointerdown', own)
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', down, true)
      // Folded mid-move (the card left the screen): what was under the finger is the choice.
      commitAge()
    }
  }, [id])

  return (
    <div ref={box} id={id} className="tk-dial">
      <div className="tk-dial-row" aria-hidden>
        {STEPS.map((n) => <span key={n} className={`tk-step ${n === age ? 'on' : n < age ? 'past' : 'ahead'}${n > 9 ? ' two' : ''}`}>{n}</span>)}
      </div>
      <div className="tk-track" aria-hidden>
        <i style={{ width: `${x}%` }} />
        <b style={{ left: `${x}%` }} />
      </div>
      <input ref={input} type="range" min={AGE_MIN} max={AGE_MAX} step={1} value={age} aria-label={t.mentalAge} aria-valuetext={t.ageValue(age, said)}
        onChange={(e) => move(Number(e.target.value))}
        onPointerUp={letGo} onPointerCancel={letGo} onTouchEnd={letGo} onKeyUp={letGo} onBlur={letGo} />
      <p className="tk-dial-say" aria-hidden><Rolling text={said} quiet /></p>
    </div>
  )
}
