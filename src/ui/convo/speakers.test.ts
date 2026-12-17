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

