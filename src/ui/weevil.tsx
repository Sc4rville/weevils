import { useEffect, useRef, useState } from 'react'
import './weevil.css'

// The official weevils mark, alive (docs/branding.md, docs/design/motion-audit.md). The same isometric weevil as
// public/branding/weevboss-cutout.png: its body, head, bent snout and three visible legs, rebuilt as flat faces from a
// voxel model fitted to that bitmap, so each part can move while the silhouette stays the logo. Three tones only, the
// logo's own (logo.tsx), and the theme's --logo-filter on top: it reads like the mark in the header, in every theme.
// Faces always hidden (the top of a foot under its leg, of the snout's tip under its root) are left out.

type Face = [tone: 't' | 'l' | 'r', points: string]
const LEG3: Face[] = [['l', '577 549 624 570 624 695 577 674'], ['r', '624 570 681 536 681 660 624 695'], ['l', '541 510 624 547 624 570 541 534'], ['r', '624 547 681 513 681 536 624 570'], ['t', '541 510 598 476 681 513 624 547']]
const BODY: Face[] = [['l', '38 241 327 368 327 647 38 520'], ['r', '327 368 620 193 620 472 327 647'], ['t', '38 241 330 66 620 193 327 368']]
const SNOUT: Face[] = [['l', '746 420 809 448 847 637 783 609'], ['r', '809 448 897 394 935 583 847 637'], ['l', '619 309 809 392 809 448 619 365'], ['r', '809 392 897 338 897 394 809 448'], ['t', '619 309 708 255 897 338 809 392']]
const HEAD: Face[] = [['l', '401 98 577 175 577 357 401 280'], ['r', '577 175 740 77 740 259 577 357'], ['t', '401 98 564 0 740 77 577 175']]
const LEG2: Face[] = [['l', '356 649 424 679 424 792 356 762'], ['r', '424 679 484 643 484 756 424 792'], ['l', '339 609 424 646 424 679 339 641'], ['r', '424 646 484 610 484 643 424 679'], ['t', '339 609 398 573 484 610 424 646']]
const LEG1: Face[] = [['l', '0 604 87 642 87 749 0 711'], ['r', '87 642 118 623 118 730 87 749'], ['l', '0 573 87 611 87 642 0 604'], ['r', '87 611 220 531 220 562 87 642'], ['t', '0 573 134 493 220 531 87 611']]

const faces = (list: Face[]) => list.map(([tone, points]) => <polygon key={points} className={`wv-${tone}`} points={points} />)

/** The mark walking (a wait) or resting (an empty place); paused while off screen or in a hidden tab. `miniature`
 *  is kept for the callers' sizes (one row): the drawing is the same. */
export function Weevil({ walking = false, miniature = false, className = '' }: { walking?: boolean; miniature?: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let visible = true
    const update = () => setAwake(visible && !document.hidden)
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    if (ref.current) observer?.observe(ref.current)
    document.addEventListener('visibilitychange', update)
    update()
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])
  return <span ref={ref} className={`weevil-character ${walking ? 'walking' : 'resting'}${miniature ? ' miniature' : ''}${awake ? '' : ' paused'} ${className}`} aria-hidden="true">
    <svg viewBox="-24 -36 983 852" focusable="false">
      <g className="wv-leg wv-leg3">{faces(LEG3)}</g>
      <g className="wv-torso">
        {faces(BODY)}
        <g className="wv-head">
          <g className="wv-snout">{faces(SNOUT)}</g>
          {faces(HEAD)}
        </g>
      </g>
      <g className="wv-leg wv-leg2">{faces(LEG2)}</g>
      <g className="wv-leg wv-leg1">{faces(LEG1)}</g>
    </svg>
  </span>
}
