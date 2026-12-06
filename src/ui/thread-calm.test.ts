// A thread that reads like a chat at every time scale (2026-12-07): what piled up while you were away is one card,
// never what you read as it came, never your words, never what waits for you; the time once after a pause.
import { describe, expect, it } from 'vitest'
import type { Message } from '../../shared/api'
import { AFTER_YOU_MS, fallbackLine, firstWords, folds, overnight, timeLabel } from './thread-calm'

const H = 3600_000
const M = 60_000
const at = (h: number, m = 0) => new Date(2026, 11, 6, h, m).getTime()
const you = (id: string, t: number): Message => ({ id, role: 'user', text: 'can you do it tonight?', at: t })
const boss = (id: string, t: number, extra: Partial<Message> = {}): Message => ({ id, role: 'assistant', text: `**${id} done.** More words.`, at: t, ...extra })

describe('folds: what piled up while you were away', () => {
  const night: Message[] = [
    you('u', at(22, 40)),
    boss('r1', at(22, 41)),
    boss('r2', at(22, 42)),
    boss('a', at(23, 58)),
    boss('b', at(1, 12) + 24 * H),
    { id: 'n', role: 'assistant', text: 'laptop is offline for now.', at: at(2, 0) + 24 * H, notice: { machine: 'laptop' } },
    boss('c', at(4, 6) + 24 * H),
    boss('d', at(8, 6) + 24 * H),
  ]

  it('one card for the night, not the replies that came while you had just written', () => {
    const [f, ...rest] = folds(night, [])
    expect(rest).toEqual([])
    expect(f.said.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(f.notices.map((m) => m.id)).toEqual(['n'])
    expect(f.first).toBe('a')
    expect(f.ids).toEqual(['a', 'b', 'n', 'c', 'd'])
    expect(overnight(f)).toBe(true)
  })

  it('what arrived while you were looking stays as it came, and splits the stretch', () => {
    // You were there from 1:00 to 1:30: b came under your eyes.
    expect(folds(night, [[at(1) + 24 * H, at(1, 30) + 24 * H]])).toEqual([])
    // You are there now, since 8:00: d is live, a, b, c still piled up before.
    const [f] = folds(night, [[at(8) + 24 * H, Infinity]])
    expect(f.said.map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })

  it('fewer than three is no card; a message of yours or a stop ends a stretch', () => {
    expect(folds(night.slice(0, 5), [])).toEqual([])
    const cut = [...night.slice(0, 5), you('u2', at(3) + 24 * H), ...night.slice(6)]
    expect(folds(cut, [])).toEqual([])
    expect(folds([...night.slice(0, 5), { id: 's', role: 'event', text: '', at: at(3) + 24 * H, stopped: true }, ...night.slice(6)], [])).toEqual([])
  })

  it('a message that waits for you (a button to tap) is never folded, and does not count', () => {
    const key = boss('k', at(5) + 24 * H, { chips: ['key:ANTHROPIC_API_KEY'] })
    const [f] = folds([...night.slice(0, 7), key, night[7]], [])
    expect(f.ids).not.toContain('k')
    expect(f.said.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(folds([you('u', 0), boss('a', H), key, boss('b', 2 * H)], [])).toEqual([])
  })

  it('weevils’ own notices never make a card by themselves', () => {
    const n = (id: string, t: number): Message => ({ id, role: 'assistant', text: `${id} is offline for now.`, at: t, notice: { machine: id } })
    expect(folds([you('u', 0), boss('a', H), n('x', 2 * H), n('y', 3 * H), boss('b', 4 * H)], [])).toEqual([])
  })

  it('replies within ten minutes of your message are the conversation', () => {
    const t0 = at(14)
    expect(folds([you('u', t0), boss('a', t0 + M), boss('b', t0 + 5 * M), boss('c', t0 + AFTER_YOU_MS)], [])).toEqual([])
  })
})

describe('timeLabel: the time over a message after a pause', () => {
  const now = at(9, 30)
  const yesterday = (t: string) => `Yesterday ${t}`
  it('the hour today, « Yesterday » before that, the day this week, the date after', () => {
    expect(timeLabel(at(8, 6), now, 'en', yesterday)).toBe('8:06 AM')
    expect(timeLabel(at(23, 19) - 24 * H, now, 'en', yesterday)).toBe('Yesterday 11:19 PM')
    expect(timeLabel(at(1, 57) - 3 * 24 * H, now, 'en', yesterday)).toMatch(/^Thu,? 1:57 AM$/)
    expect(timeLabel(at(1, 57) - 20 * 24 * H, now, 'en', yesterday)).toMatch(/^Nov 16,? 1:57 AM$/)
    expect(timeLabel(at(8, 6), now, 'fr', (t) => `hier ${t}`)).toBe('08:06')
  })
})

describe('the card’s own line, until its few words are written', () => {
  it('the first sentence of the latest two messages, plain', () => {
    expect(firstWords('[[win]]**The fix is on main.** Your friend can retry. [Open](https://x.example)')).toBe('The fix is on main.')
    expect(firstWords('✓ The session [Mac prompts](/#s=1) has its answer: the disk view')).toBe('The session Mac prompts has its answer: the disk view.')
    expect(fallbackLine([boss('a', 1), boss('b', 2), boss('c', 3)])).toBe('b done. c done.')
  })
})
