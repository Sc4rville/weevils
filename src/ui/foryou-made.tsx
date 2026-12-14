// A picture weevils made itself for a post that came with none (server/foryou-covers.ts, ForYouMedia.made): a drawn
// cover, a diagram, or a screenshot of the page the post links to. Two things are its own: a drawn cover has a night
// twin, shown when the theme the page wears is dark; and the instant cover gives way to the better picture in a short
// cross-fade (opacity only), never a jump.
import { useEffect, useState, type ReactNode } from 'react'
import type { ForYouMedia } from '../../shared/foryou.ts'
import { useWorn } from './dress'

/** Whether the theme the page wears is a dark one: read from the theme's own `color-scheme` (src/styles.css sets it in
 *  every theme's block, a person's own theme included), never from the device alone. */
export function useDarkTheme(): boolean {
  // The theme's name is what changes; the colour scheme is read from the page once it wears it.
  const worn = useWorn()
  const [dark, setDark] = useState(() => schemeIsDark())
  useEffect(() => { setDark(schemeIsDark()) }, [worn])
  return dark
}
function schemeIsDark(): boolean {
  try {
    return typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('color-scheme').trim().split(/\s+/)[0] === 'dark'
  } catch {
    return false
  }
}

/** The address of a made picture for the theme worn: its night twin on a dark theme, when it has one. */
export const madeSrc = (m: Pick<ForYouMedia, 'url' | 'dark'>, dark: boolean): string => (dark && m.dark ? m.dark : m.url)

/** How long the cross-fade lasts (foryou.css fy-made-in / fy-made-out), and a little more before the old one is dropped
 *  where no animation ends (reduced motion). */
const SWAP_MS = 220

/** Draws the post's made picture; when another one takes its place, the old one fades out over the new one fading in. */
export function MadeSwap({ m, children }: { m: ForYouMedia; children: (m: ForYouMedia) => ReactNode }) {
  const [cur, setCur] = useState(m)
  const [old, setOld] = useState<ForYouMedia | null>(null)
  // Another picture for the same post (derived while rendering, so the two are never drawn a frame apart).
  if (m.id !== cur.id) {
    setOld(cur)
    setCur(m)
  }
  useEffect(() => {
    if (!old) return
    const t = setTimeout(() => setOld(null), SWAP_MS + 120)
    return () => clearTimeout(t)
  }, [old])
  return (
    <div className={old ? 'fy-made-swap swapping' : 'fy-made-swap'}>
      <div key={m.id} className="fy-made-in">{children(m)}</div>
      {old && <div key={old.id} className="fy-made-out" aria-hidden inert>{children(old)}</div>}
    </div>
  )
}
