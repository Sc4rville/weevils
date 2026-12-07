import { Icon } from '../../src/ui/icons.tsx'
import { useT } from '../../src/i18n'
import SR from '../../src/i18n/side-rows.ts'

type Tap = { stopPropagation: () => void; preventDefault: () => void }

/** The one pin of the side bar (2026-12-07: « le petit pin… sur toutes les catégories factory… avec une nouvelle
 *  couleur quand tu épingles »): what it holds is in the side bar (on) or waits in Your factory (off). Off, a thin pin
 *  in the band's ink; on, the same pin filled with the « do » colour of the app's tap colours (docs/LINKS.md), so a
 *  glance tells a pinned thing from one that waits. No box, no label, no question: one tap swaps the two.
 *  It is a button of its own, or (nested) a span inside the row's own button that takes its tap and keeps it from
 *  the row. Used by every category of Your factory, every repo of Projects, and the side bar's pinned bands. */
export function Pin({ on, name, onToggle, nested = false, className = '' }: {
  on: boolean
  name: string
  onToggle: (on: boolean) => void
  nested?: boolean
  className?: string
}) {
  const t = useT(SR)
  const label = `${on ? t.unpin : t.pin} ${name}`.trim()
  const cls = `nx-pin-btn ${on ? 'nx-pin-on living lk-do' : ''} ${className}`
  const tap = (e: Tap) => {
    e.stopPropagation()
    e.preventDefault()
    navigator.vibrate?.(6)
    onToggle(!on)
  }
  if (nested) {
    return (
      <span className={cls} role="button" tabIndex={0} aria-pressed={on} aria-label={label}
        onClick={tap} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') tap(e) }}>
        <Icon name="pin" />
      </span>
    )
  }
  return (
    <button type="button" className={cls} aria-pressed={on} aria-label={label} onClick={tap}>
      <Icon name="pin" />
    </button>
  )
}

/** The pin of a band pinned in the side bar, between its icon and its name (never on weevils, Your factory or
 *  settings, always there). It shows only while the pointer is on its row (2026-11-30, next.css), and always on a
 *  phone for the bands that came from Your factory: a tap on it takes the band out of the side bar at once (back into
 *  Your factory, one tap away, where the same pin puts it back). */
export function PinMark({ onUnpin, name }: { onUnpin?: () => void; name?: string }) {
  if (!onUnpin) return <span className="nx-pin nx-pin-btn nx-pin-on living lk-do" aria-label="pinned"><Icon name="pin" /></span>
  return <Pin on nested name={name ?? ''} onToggle={() => onUnpin()} className="nx-pin nx-pin-tap" />
}
