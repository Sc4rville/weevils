// The 2003 theme's motion (src/ui/y2003/CHALLENGE.md): in 2003 a pane appeared, it did not glide. While a theme whose
// signs are bitmaps is worn (src/ui/dress.ts `bitmap`), every animation the Motion library runs jumps to its end; its
// own GIFs still move frame by frame. Any other theme gets the app's motion back.
import { MotionGlobalConfig } from 'motion/react'
import { dressOf } from '../dress'

export function wearMotion(worn: string): void {
  MotionGlobalConfig.instantAnimations = !!dressOf(worn)?.bitmap
}
