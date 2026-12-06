// The few words for what happened in weevboss's thread while the person was away (server/thread-digest.ts): written
// once from the messages themselves, plain, kept by the ids they cover; nothing invented when no model answers.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../shared/api.ts'
import { ThreadDigests, cleanDigest, digestKey, plainOf } from './thread-digest.ts'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-digest-'))
const m = (id: string, text: string): Message => ({ id, role: 'assistant', text, at: 1 })
const night = [m('a', '[[win]]**The fixes are on main.** [See them](https://x.example/pr/1)'), m('b', 'I need your key: [[setup:key:ANTHROPIC_API_KEY]]'), m('c', '**The site is live** (photo: /home/u/inbox/a.jpg)')]

describe('what the model reads, and what the card says', () => {
  it('reads the words only: no win mark, no button, a link as its words', () => {
    expect(plainOf(night[0].text)).toBe('**The fixes are on main.** See them')
    expect(plainOf(night[1].text)).toBe('I need your key:')
    expect(plainOf(night[2].text)).toBe('**The site is live**')
  })
  it('says one short paragraph: no link, no list, no heading, no quotes around it', () => {
    expect(cleanDigest('"## Overnight\n- **The site is live**, see [it](https://x.example).\n- `npm` passed"')).toBe('Overnight **The site is live**, see it. npm passed')
    expect(cleanDigest(42)).toBe('')
    expect(cleanDigest('word '.repeat(200)).length).toBeLessThanOrEqual(421)
  })
})

describe('ThreadDigests', () => {
  it('writes once in the person’s language, keeps it by the ids, across a restart', async () => {
    const file = path.join(dir, 'a.json')
    const write = vi.fn(async (_p: string) => 'Sure: {"summary": "**Your key** is the one thing left. The fixes are on main and the site is live."}')
    const d = new ThreadDigests(file, write)
    const [one, two] = await Promise.all([d.get(night, 'en'), d.get(night, 'en')])
    expect(one).toBe('**Your key** is the one thing left. The fixes are on main and the site is live.')
    expect(two).toBe(one)
    expect(write).toHaveBeenCalledTimes(1)
    const prompt = write.mock.calls[0][0]
    expect(prompt).toMatch(/in English/)
    expect(prompt).toContain('- I need your key:')
    expect(prompt).not.toMatch(/https:|setup:key|\[\[win\]\]|inbox/)
    expect(await new ThreadDigests(file, write).get(night, 'en')).toBe(one)
    expect(write).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).entries[digestKey(['a', 'b', 'c'])].lang).toBe('en')
    // Another language: written again, in French.
    await new ThreadDigests(file, write).get(night, 'fr')
    expect(write.mock.calls[1][0]).toMatch(/en français/)
  })

  it('no model, nothing invented: null, and no new try for a while', async () => {
    let now = 1_000_000
    const write = vi.fn(async () => { throw new Error('not signed in') })
    const d = new ThreadDigests(path.join(dir, 'b.json'), write, () => now)
    expect(await d.get(night, 'en')).toBeNull()
    expect(await d.get(night, 'en')).toBeNull()
    expect(write).toHaveBeenCalledTimes(1)
    now += 6 * 60_000
    expect(await d.get(night, 'en')).toBeNull()
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('an answer without words is no answer', async () => {
    const d = new ThreadDigests(path.join(dir, 'c.json'), async () => '{"summary": "  "}')
    expect(await d.get(night, 'en')).toBeNull()
  })
})
