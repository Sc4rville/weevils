import { Icon } from '../../src/ui/icons.tsx'
import { useT } from '../../src/i18n'
import SR from '../../src/i18n/side-rows.ts'

/** The small thin pin of a drawer pinned in the side bar, between its icon and its name (never on weevils, Your
 *  factory or settings, always there). It shows only while the pointer is on its row (2026-11-30, next.css): a tap on
 *  it takes the drawer out of the side bar at once, with no label nor question (it stays in Your factory, one tap
 *  away: a repo by its switch, autonomous and pages by their band and its pin, which is also how a phone unpins: no
 *  hover there, so no pin). It sits inside the row's own button, so it is a
 *  span that takes its tap and keeps it from the row. */
export function PinMark({ onUnpin, name }: { onUnpin?: () => void; name?: string }) {
  const t = useT(SR)
  if (!onUnpin) return <span className="nx-pin" aria-label="pinned"><Icon name="pin" /></span>
  const tap = (e: { stopPropagation: () => void; preventDefault: () => void }) => {
    e.stopPropagation()
    e.preventDefault()
    onUnpin()
  }
  return (
    <span className="nx-pin nx-pin-tap" role="button" tabIndex={0} aria-label={`${t.unpin} ${name ?? ''}`.trim()}
      onClick={tap} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') tap(e) }}>
      <Icon name="pin" />
    </span>
  )
}
