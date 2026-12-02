// The layout of a before/after drawn by `weevils compare` (server/compare.mjs), shared with For you
// (src/ui/foryou.tsx PairFloat). The picture stays a whole, portable image (calm ground, labels, shadows); For you lifts
// its two frames out of it and floats them on the post's own colour, under its own « Before » / « After », so no plate
// shows. It finds them from the picture's size alone: the layout below is fixed, in CSS pixels drawn at ×2.

export const COMPARE = {
  /** Pixels per CSS pixel of the drawn picture (stills and clips). */
  scale: 2,
  pad: { x: 34, top: 34, bottom: 42 },
  /** The label above each frame: its line, then the gap down to the frame. */
  label: { size: 26, gap: 14 },
  side: { column: 300, gap: 26 },
  stack: { column: 560, gap: 34 },
} as const

/** Width added to a picture whose two frames differ in size: For you then shows it whole, never mislaid. */
export const UNEVEN_MARK = 1

export type CompareLayout = 'side' | 'stack'
/** A frame, as fractions of the picture's width (x, w) and height (y, h). */
export interface FrameBox { x: number; y: number; w: number; h: number }

const labelBlock = COMPARE.label.size + COMPARE.label.gap
export const pictureWidth = (layout: CompareLayout) => 2 * COMPARE.pad.x + (layout === 'side' ? 2 * COMPARE.side.column + COMPARE.side.gap : COMPARE.stack.column)

/** The two frames of a `weevils compare` picture of w × h pixels whose frames are of one size (the usual case: the
 *  same crop on both sides); null for any other picture, which For you shows whole. */
export function compareFrames(w: number, h: number): { layout: CompareLayout; frames: [FrameBox, FrameBox] } | null {
  if (!(w > 0 && h > 0)) return null
  const cw = w / COMPARE.scale
  const ch = h / COMPARE.scale
  const { pad } = COMPARE
  const top = pad.top + labelBlock
  for (const layout of ['side', 'stack'] as const) {
    if (cw !== pictureWidth(layout)) continue
    const fw = layout === 'side' ? COMPARE.side.column : COMPARE.stack.column
    const fh = layout === 'side' ? ch - top - pad.bottom : (ch - pad.top - pad.bottom - 2 * labelBlock - COMPARE.stack.gap) / 2
    if (!Number.isInteger(fh) || fh < 8) return null
    const boxes: [number, number][] = layout === 'side'
      ? [[pad.x, top], [pad.x + fw + COMPARE.side.gap, top]]
      : [[pad.x, top], [pad.x, top + fh + COMPARE.stack.gap + labelBlock]]
    const frames = boxes.map(([x, y]) => ({ x: x / cw, y: y / ch, w: fw / cw, h: fh / ch })) as [FrameBox, FrameBox]
    return { layout, frames }
  }
  return null
}
