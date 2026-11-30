// No native scrollbar anywhere in next (2026-11-30): with the thread beside the side talks, a computer's scrollbar
// (grey track, arrows) stood right on the seam the shading is meant to draw. next.css hides them all; this puts back
// the one thing they told: where you are, only while scrolling. One thin flat thumb of the ink colour, square ends,
// no track, no arrows, on the edge of whatever just scrolled (thread, side talk, side bar, page), gone a moment after.

const IDLE = 700
const MIN = 28
const INSET = 4

export function thumb(view: number, total: number, pos: number, track: number) {
  if (total <= view + 1 || track <= 0) return null
  const size = Math.min(track, Math.max(MIN, (track * view) / total))
  const at = ((track - size) * Math.min(1, Math.max(0, pos / (total - view))))
  return { size, at }
}

export function installScrollHint(doc: Document = document) {
  const bar = doc.createElement('div')
  bar.className = 'nx-scroll-hint'
  bar.setAttribute('aria-hidden', 'true')
  doc.body.appendChild(bar)
  const last = new WeakMap<Element, { top: number; left: number }>()
  let target: Element | null = null
  let frame = 0
  let idle = 0

  const draw = () => {
    frame = 0
    const el = target
    if (!el || !el.isConnected) return
    const r = el.getBoundingClientRect()
    const was = last.get(el)
    const moved = { top: el.scrollTop, left: el.scrollLeft }
    last.set(el, moved)
    const across = was ? was.left !== moved.left && was.top === moved.top : el.scrollHeight <= el.clientHeight + 1
    const t = across
      ? thumb(el.clientWidth, el.scrollWidth, el.scrollLeft, r.width - INSET * 2)
      : thumb(el.clientHeight, el.scrollHeight, el.scrollTop, r.height - INSET * 2)
    if (!t) { bar.classList.remove('on'); return }
    bar.classList.toggle('across', across)
    const s = bar.style
    if (across) {
      s.left = `${r.left + INSET + t.at}px`; s.top = `${r.bottom - 6}px`; s.width = `${t.size}px`; s.height = '3px'
    } else {
      s.left = `${r.right - 6}px`; s.top = `${r.top + INSET + t.at}px`; s.width = '3px'; s.height = `${t.size}px`
    }
    bar.classList.add('on')
    clearTimeout(idle)
    idle = window.setTimeout(() => bar.classList.remove('on'), IDLE)
  }

  doc.addEventListener('scroll', (e) => {
    const el = e.target
    if (!(el instanceof Element) || el === doc.documentElement) return
    target = el
    if (!frame) frame = requestAnimationFrame(draw)
  }, { capture: true, passive: true })
}
