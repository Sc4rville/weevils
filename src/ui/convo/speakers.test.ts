import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { namesVoice } from './speakers.ts'

const labels = (voices: string[]) => voices.map((v, i) => (namesVoice(v, i ? voices[i - 1] : undefined) ? v : ''))

describe('who is named over a turn', () => {
  it('one agent and you: never the agent, you only where the voice changes', () => {
    expect(labels(['agent', 'agent', 'agent', 'agent'])).toEqual(['', '', '', ''])
    expect(labels(['you', 'agent', 'agent', 'you', 'you', 'agent'])).toEqual(['you', '', '', 'you', '', ''])
  })
  it('another voice signs in: named, and the agent named again right after it', () => {
    expect(labels(['agent', 'o:weevboss', 'agent', 'agent', 'devil', 'devil', 'agent'])).toEqual(['', 'o:weevboss', 'agent', '', 'devil', '', 'agent'])
  })
})

// It came back once (fixed 7 Dec in the session page, then For you's side and the side talks drew their own names over
// every turn): every place that draws a thread's turns asks this one rule.
it('every thread renderer asks namesVoice', () => {
  const root = path.resolve(import.meta.dirname, '../../..')
  for (const f of ['src/ui/bits.tsx', 'next/src/fy-side.tsx', 'next/src/side-talk.tsx']) expect(fs.readFileSync(path.join(root, f), 'utf8'), f).toMatch(/namesVoice\(/)
})
