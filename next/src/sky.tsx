// The star sky at the top of weevboss's screen: one star per agent at work, real sessions only.
// The star is weevils' own « working » star (icons.tsx `star`, or the dressed theme's own drawing of it), in the
// theme's --fluo, turning and pulsing like `.spin.fluo` (2.6 s a turn, 1.6 s a pulse to 0.35), all in step. They stand
// in a strict grid from the top right corner, in the order the agents started: one row first, then rows stacked below,
// all a little smaller with each new star. Each star glides to its new slot when the count changes; a new one grows
// from nothing in its slot, a finished one shrinks away in place.
import { useEffect, useRef } from 'react'
import type { Theme } from '../../src/ui/app-context.tsx'
import { dressOf, drawn, useWorn } from '../../src/ui/dress.ts'

type Star = { id: string; x: number; y: number; s: number; born: number; gone?: number }

/** icons.tsx `star`; a dressed theme draws its own (src/ui/dress.ts): a sunburst, a compass rose, pixels… */
const STAR = 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9'

/** reserve: the band's middle kept clear (the « weevboss · for you » words), in px each side of the centre. */
export function Sky({ ids, theme, onTap, reserve = 0 }: { ids: string[]; theme: Theme; onTap?: () => void; reserve?: number }) {
  // A theme whose signs are bitmaps (2003, src/ui/dress.ts `bitmap`): one plain element per agent at work, in a row
  // from the right, its sheet putting an animated GIF in each; no canvas.
  if (dressOf(theme)?.bitmap) return <BitmapSky ids={ids} onTap={onTap} />
  return <CanvasSky ids={ids} theme={theme} onTap={onTap} reserve={reserve} />
}

function BitmapSky({ ids, onTap }: { ids: string[]; onTap?: () => void }) {
  return (
    <div className="nx-sky nx-sky-px" onClick={onTap} role="img" aria-label={ids.length === 1 ? '1 agent at work' : `${ids.length} agents at work`}>
      {ids.map((id) => <i key={id} />)}
    </div>
  )
}

function CanvasSky({ ids, theme, onTap, reserve }: { ids: string[]; theme: Theme; onTap?: () => void; reserve: number }) {
  // The device can change the star colour without changing the saved theme.
  const worn = useWorn()
  const keep = useRef(reserve)
  keep.current = reserve
  const canvas = useRef<HTMLCanvasElement>(null)
  const want = useRef(ids)
  want.current = ids
  useEffect(() => {
    const c = canvas.current!
    const ctx = c.getContext('2d')!
    const css = getComputedStyle(document.documentElement)
    const fluo = css.getPropertyValue('--fluo').trim() || '#39ff14'
    const halo = theme === 'light'
    const dress = dressOf(theme)
    const star = drawn('star', STAR, theme)
    const parts = star.parts.map((p) => ({ path: new Path2D(p.d), rot: ((p.rot ?? 0) * Math.PI) / 180 }))
    const ink = (fn: (path: Path2D) => void) => {
      for (const { path, rot } of parts) {
        if (!rot) { fn(path); continue }
        ctx.save(); ctx.translate(12, 12); ctx.rotate(rot); ctx.translate(-12, -12); fn(path); ctx.restore()
      }
    }
    const stars = new Map<string, Star>()
    let raf = 0
    let w = 0
    let h = 0
    const size = () => {
      const r = c.getBoundingClientRect()
      const dpr = Math.min(3, devicePixelRatio || 1)
      w = r.width
      h = r.height
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(c)
    const frame = (now: number) => {
      const ids = want.current
      const n = ids.length
      const live = new Set(ids)
      for (const s of stars.values()) if (!live.has(s.id) && s.gone === undefined) s.gone = now
      for (const id of ids) if (!stars.has(id) || stars.get(id)!.gone !== undefined) stars.set(id, { id, x: w - 26, y: 30, s: 0, born: now })
      // Targets: a strict grid from the top-right corner. One row fills first (up to 6 stars, 12 on a wide screen),
      // every new star shrinking all of them a little; a full row starts the next one below, same spacing.
      const padR = 14
      const padT = 6
      const spanX = Math.max(1, w - padR - (keep.current ? w / 2 + keep.current : 64)) // the menu button (and the words) keep their place
      const spanY = Math.max(1, h - padT - 4)
      let cols = Math.min(Math.max(1, n), w >= 600 ? 12 : 6)
      let rows = Math.ceil(Math.max(1, n) / cols)
      // Many agents: rather than stars too small to see, the rows get longer until the grid fits the band.
      if (Math.min(spanX / cols, spanY / rows) < 14) {
        cols = Math.min(n, Math.ceil(Math.sqrt((n * spanX) / spanY)))
        rows = Math.ceil(n / cols)
      }
      const cell = Math.min(46 * Math.pow(Math.max(1, n), -0.18), spanX / cols, spanY / rows)
      const big = Math.min(22, cell * 0.62)
      ids.forEach((id, i) => {
        const st = stars.get(id)!
        const tx = w - padR - cell / 2 - (i % cols) * cell
        const ty = padT + cell / 2 + Math.floor(i / cols) * cell
        const k = st.born === now ? 1 : 0.12
        st.x += (tx - st.x) * k
        st.y += (ty - st.y) * k
        st.s += (big - st.s) * 0.12
      })
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = dress?.cap ?? 'square'
      ctx.lineJoin = dress?.join ?? 'miter'
      for (const st of [...stars.values()]) {
        if (st.gone !== undefined) {
          st.s *= 0.86
          if (st.s < 0.3) { stars.delete(st.id); continue }
        }
        const turn = ((now / 2600) % 1) * Math.PI * 2
        const pulse = 0.675 + 0.325 * Math.cos(((now / 1600) % 1) * Math.PI * 2)
        const sc = st.s / 24
        ctx.save()
        ctx.translate(st.x, st.y)
        ctx.rotate(turn)
        ctx.scale(sc, sc)
        ctx.translate(-12, -12)
        ctx.globalAlpha = pulse
        if (halo) { ctx.strokeStyle = '#000'; ctx.lineWidth = 4.5; ink((p) => ctx.stroke(p)) }
        if (star.fill) { ctx.fillStyle = fluo; ink((p) => ctx.fill(p)) }
        else { ctx.strokeStyle = fluo; ctx.lineWidth = dress?.w ?? 2.5; ink((p) => ctx.stroke(p)) }
        ctx.restore()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [theme, worn])
  return <canvas ref={canvas} className="nx-sky" onClick={onTap} aria-label={ids.length === 1 ? '1 agent at work' : `${ids.length} agents at work`} role="img" />
}
