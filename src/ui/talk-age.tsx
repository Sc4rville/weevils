// The mental age dial (shared/talks.ts « Mental age », docs/talks.md): how every talk is told, from 1 (told like to a
// toddler) to 14 (what really happened underneath). At rest it is « Mental age 5 » at the top of a talk card. Tapped,
// it opens in place: fourteen figures over one flat line, the chosen one large in the role's colour, a few words
// that name the level. The finger (or the mouse) on the scale picks the figure under it, wherever it lands and as it
// slides: the scale reads the pointer itself, because a native range input only follows a touch that starts on its
// thumb on some phones. A real range input still lies over it all, for the arrow keys, Home and End, and a screen
// reader. The number follows on every card at once; the choice is sent once (talk-store.ts commitAge): when the
// finger lets go, or, for a key or a screen reader's slider action (which have no release), when nothing moved for a
// moment. The scale folds back a little later, on Escape, or on a tap elsewhere.
import { useEffect, useRef } from 'react'
import { AGE_MAX, AGE_MIN } from '../../shared/talks.ts'
import { useT } from '../i18n'
import M from '../i18n/talks'
import { Rolling } from './convo/presence'
import { commitAge, moveAge, useAge } from './talk-store'

type T = ReturnType<typeof useT<typeof M.en>>

/** How long the open scale stays after the last move, before it folds back. */
export const FOLD_MS = 1500
/** A change that no release ends (an arrow key, a screen reader's slider action) is the choice once nothing moved for
 *  this long: one call for where the keys ended, none for the ages only passed through. */
export const IDLE_MS = 500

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

/** The figure under a point of the scale: each stands in the middle of its fourteenth of the line. */
export function ageAt(x: number, left: number, width: number): number {
  return AGE_MIN + Math.min(STEPS.length - 1, Math.max(0, Math.floor(((x - left) / width) * STEPS.length)))
}

/** The open scale. `onClose(back)`: fold it (back: the focus was in it, it returns to « Mental age »). */
export function AgeDial({ id, onClose }: { id: string; onClose: (back?: boolean) => void }) {
  const t = useT(M)
  const { age } = useAge()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const now = useRef(age)
  now.current = age
  const said = ageWords(t, age)
  const x = ((age - AGE_MIN + 0.5) / STEPS.length) * 100

  // moved: a move no choice ended yet. down: a finger (or the mouse) is on the scale, since the age `from`.
  const st = useRef({ moved: false, down: false, from: age, idle: undefined as ReturnType<typeof setTimeout> | undefined, fold: undefined as ReturnType<typeof setTimeout> | undefined }).current
  // Only a move that ended folds the scale: the key that opened it, or a focus passing by, changes nothing. It folds
  // FOLD_MS after the last move; a keyboard's focus goes back to « Mental age », never lost with the scale.
  const letGo = (after = FOLD_MS) => {
    clearTimeout(st.idle)
    if (!st.moved) return
    st.moved = false
    commitAge()
    clearTimeout(st.fold)
    st.fold = setTimeout(() => close.current(!!box.current?.contains(document.activeElement)), after)
  }
  const move = (n: number) => {
    clearTimeout(st.fold)
    clearTimeout(st.idle)
    st.moved = true
    moveAge(n)
    // Under a finger the release is the choice; a key or a screen reader has none.
    if (!st.down) st.idle = setTimeout(() => letGo(FOLD_MS - IDLE_MS), IDLE_MS)
  }
  const fns = useRef({ letGo, move })
  fns.current = { letGo, move }

  useEffect(() => {
    // Ready for the arrow keys as it opens; a range input brings no keyboard up on a phone.
    input.current?.focus({ preventScroll: true })
    const el = box.current
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      commitAge()
      close.current(true)
    }
    const elsewhere = (e: Event) => {
      const on = e.target as Element | null
      if (el?.contains(on) || on?.closest?.(`[aria-controls="${id}"]`)) return
      commitAge()
      close.current()
    }
    const under = (e: PointerEvent) => { const r = el!.getBoundingClientRect(); return r.width > 0 ? ageAt(e.clientX, r.left, r.width) : now.current }
    const down = (e: PointerEvent) => {
      // The finger on the scale is the scale's: the page's swipe (back) never starts under it.
      e.stopPropagation()
      if (e.button > 0) return
      st.down = true
      st.from = now.current
      clearTimeout(st.idle)
      const n = under(e)
      if (n !== now.current) fns.current.move(n)
    }
    const slide = (e: PointerEvent) => {
      if (!st.down) return
      const n = under(e)
      if (n !== now.current) fns.current.move(n)
    }
    const up = () => { st.down = false; fns.current.letGo() }
    // The page took the gesture (a scroll that began on the scale): nothing was chosen.
    const taken = () => {
      if (!st.down) return
      st.down = false
      if (!st.moved) return
      st.moved = false
      moveAge(st.from)
      commitAge()
    }
    el?.addEventListener('pointerdown', down)
    document.addEventListener('pointermove', slide)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', taken)
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', elsewhere, true)
    return () => {
      clearTimeout(st.fold)
      clearTimeout(st.idle)
      el?.removeEventListener('pointerdown', down)
      document.removeEventListener('pointermove', slide)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', taken)
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', elsewhere, true)
      // Folded mid-move (the card left the screen): what was under the finger is the choice.
      commitAge()
    }
  }, [id, st])

  return (
    <div ref={box} id={id} className="tk-dial">
      <div className="tk-dial-row" aria-hidden>
        {STEPS.map((n) => <span key={n} className={`tk-step ${n === age ? 'on' : n < age ? 'past' : 'ahead'}${n > 9 ? ' two' : ''}`}>{n}</span>)}
      </div>
      <div className="tk-track" aria-hidden>
        <i style={{ width: `${x}%` }} />
        <b style={{ left: `${x}%` }} />
      </div>
      {/* Under a finger the scale reads the pointer itself (above): the input's own idea of it is not asked. */}
      <input ref={input} type="range" min={AGE_MIN} max={AGE_MAX} step={1} value={age} aria-label={t.mentalAge} aria-valuetext={t.ageValue(age, said)}
        onChange={(e) => { if (!st.down) move(Number(e.target.value)) }} onBlur={() => letGo()} />
      <p className="tk-dial-say" aria-hidden><Rolling text={said} quiet /></p>
    </div>
  )
}
