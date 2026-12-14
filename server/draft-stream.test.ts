// The words being written travel as small deltas on the event stream (server/draft-stream.ts): cut from the masked
// draft, the word being written held back, and no version ping for a growth alone to the apps that take them.
import { describe, expect, it } from 'vitest'
import { DraftStream, LiveEvents, sendable } from './draft-stream.ts'
import { SecretVault } from './secret-redact.ts'

/** What a stream received, event by event. */
const out = () => {
  const got: string[] = []
  return { got, write: (s: string) => got.push(s) }
}
const deltas = (got: string[]) => got.filter((x) => x.startsWith('event: draft')).map((x) => JSON.parse(x.split('data: ')[1]))
const pings = (got: string[]) => got.filter((x) => x.startsWith('event: version')).length

describe('a draft as deltas', () => {
  it('a growing draft goes as the words that follow, the word being written held back', () => {
    const d = new DraftStream()
    expect(d.update('main', 'Hello')).toBeNull() // one word under way: nothing whole yet
    expect(d.update('main', 'Hello there, I')).toEqual({ k: 'main', base: 0, add: 'Hello there, ' })
    expect(d.update('main', 'Hello there, I look')).toEqual({ k: 'main', base: 13, add: 'I ' })
    expect(d.update('main', 'Hello there, I looks')).toBeNull() // still the same word
    expect(d.update('main', 'Hello there, I look at it')).toEqual({ k: 'main', base: 15, add: 'look at ' })
    // Rewritten: the whole text again.
    expect(d.update('main', 'Something else now')).toEqual({ k: 'main', base: 0, add: 'Something else ' })
    expect(d.all()).toEqual([{ k: 'main', base: 0, add: 'Something else ' }])
    // Over: forgotten; the next one starts from 0.
    expect(d.update('main', undefined)).toBeNull()
    expect(d.all()).toEqual([])
    expect(d.update('main', 'New one here')).toEqual({ k: 'main', base: 0, add: 'New one ' })
  })

  it('a key split across two reads never leaves in clear: masked once whole, half of it never sent', () => {
    const vault = new SecretVault()
    const d = new DraftStream((t) => vault.mask(t))
    const key = 'sk-ant-api03-' + 'A1b2C3d4E5'.repeat(4)
    const sent = [
      d.update('side:t1', `Here is the key ${key.slice(0, 18)}`),
      d.update('side:t1', `Here is the key ${key} and the rest`),
    ]
    expect(sent[0]).toEqual({ k: 'side:t1', base: 0, add: 'Here is the key ' })
    expect(sent[1]).toEqual({ k: 'side:t1', base: 16, add: expect.stringMatching(/^\[\[secret:[a-z0-9]+\]\] and the $/) })
    const wire = JSON.stringify(sent)
    expect(wire).not.toContain('A1b2')
    expect(wire).not.toContain('api03')
  })

  it('a secret given in quotes never leaves word by word: nothing from its opening quote until it closes', () => {
    const vault = new SecretVault()
    const d = new DraftStream((t) => vault.mask(t))
    const sent = [
      d.update('main', 'Set password: "correct'),
      d.update('main', 'Set password: "correct horse'),
      d.update('main', 'Set password: "correct horse battery'),
      d.update('main', 'Set password: "correct horse battery staple" then go'),
      d.update('main', 'Le mot de passe : « ma phrase'),
      d.update('main', 'Le mot de passe : « ma phrase secrète'),
      d.update('main', 'Le mot de passe : « ma phrase secrète » et voilà'),
    ]
    expect(JSON.stringify(sent)).not.toMatch(/correct|horse|battery|staple|phrase|secrète/)
    expect(sent[0]?.add).toBe('Set password: ')
    expect(sent[3]?.add).toMatch(/^"\[\[secret:[a-z0-9]+\]\]" then $/)
    expect(sent.at(-1)?.add).toMatch(/\[\[secret:[a-z0-9]+\]\]/)
  })

  it('masking that changes words already sent sends the whole masked text again', () => {
    const d = new DraftStream((t) => t.replace(/alpha beta/g, '[[masked]]'))
    expect(d.update('main', 'say alpha now')).toEqual({ k: 'main', base: 0, add: 'say alpha ' })
    expect(d.update('main', 'say alpha beta now')).toEqual({ k: 'main', base: 0, add: 'say [[masked]] ' })
  })

  it('sendable keeps up to the last whitespace', () => {
    expect(sendable('')).toBe('')
    expect(sendable('word')).toBe('')
    expect(sendable('two words')).toBe('two ')
    expect(sendable('line\nnext')).toBe('line\n')
    expect(sendable('ends with space ')).toBe('ends with space ')
  })
})

describe('the event streams', () => {
  it('?d=1 hears the deltas and no version for a growth alone; start, end and the rest still ping it', () => {
    let version = 7
    const live = new LiveEvents(() => version)
    const app = out()
    live.open(app, true)
    expect(app.got).toEqual(['event: version\ndata: 7\n\n'])
    live.draft('main', 'Hello there')
    live.changed() // the start
    version++
    live.draft('main', 'Hello there, I look')
    live.changed(true) // a growth alone
    version++
    live.changed(true)
    expect(pings(app.got)).toBe(2)
    expect(deltas(app.got)).toEqual([{ k: 'main', base: 0, add: 'Hello ' }, { k: 'main', base: 6, add: 'there, I ' }])
    live.draft('main', undefined)
    live.changed() // the end
    live.beat() // the heartbeat reaches everyone
    expect(pings(app.got)).toBe(4)
  })

  it('a stream opened without ?d=1 hears exactly what it always heard: a version for every change, no draft', () => {
    let version = 1
    const live = new LiveEvents(() => version)
    const old = out()
    live.open(old, false)
    live.draft('main', 'Hello there')
    live.changed()
    version++
    live.draft('main', 'Hello there, I look')
    live.changed(true)
    live.beat()
    expect(old.got).toEqual(['event: version\ndata: 1\n\n', 'event: version\ndata: 1\n\n', 'event: version\ndata: 2\n\n', 'event: version\ndata: 2\n\n'])
  })

  it('a stream that opens while words are being written starts from them, whole', () => {
    const live = new LiveEvents(() => 3)
    live.draft('main', 'Hello there, I look')
    live.draft('devil:m1', 'Answer under way')
    const app = out()
    live.open(app, true)
    expect(deltas(app.got)).toEqual([{ k: 'main', base: 0, add: 'Hello there, I ' }, { k: 'devil:m1', base: 0, add: 'Answer under ' }])
    live.close(app)
    live.draft('main', 'Hello there, I look at it')
    expect(deltas(app.got)).toHaveLength(2)
  })
})
