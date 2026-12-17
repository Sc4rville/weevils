// It came back once (fixed 7 Dec in the session page, then For you's side and the side talks drew their own names over
// every turn, 17 Dec): every place that draws a thread's turns asks the one rule, src/ui/convo/speakers.ts.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

it('every thread renderer asks namesVoice', () => {
  const root = path.resolve(import.meta.dirname, '..')
  for (const f of ['src/ui/bits.tsx', 'next/src/fy-side.tsx', 'next/src/side-talk.tsx']) expect(fs.readFileSync(path.join(root, f), 'utf8'), f).toMatch(/namesVoice\(/)
})
