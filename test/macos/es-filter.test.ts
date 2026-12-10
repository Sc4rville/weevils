// eslogger's stream filter (test/macos/es-filter.mjs) counts what Endpoint Security lost: gaps in global_seq_num for
// the client, in seq_num for each event type; the event's type and how late it came, read without parsing the JSON.
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs run on the Mac runner, no types
import { counter, eventType, numberAfter } from './es-filter.mjs'

const line = (type: string, seq: number, gseq: number, time = '2026-12-10T03:30:47.123456789Z') =>
  JSON.stringify({ schema_version: 1, time, process: { start_time: '2026-12-10T03:00:00Z', executable: { path: '/bin/cat' } }, event: { [type]: { file: { path: '/Users/runner/Pictures/a.heic' } } }, seq_num: seq, global_seq_num: gseq }).replaceAll('/', '\\/')

describe('the eslogger stream filter', () => {
  it('reads the numbers and the type, compact or spaced', () => {
    expect(numberAfter('{"seq_num":4,"global_seq_num":17}', 'seq_num')).toBe(4)
    expect(numberAfter('{"global_seq_num": 17, "seq_num" : 4}', 'seq_num')).toBe(4)
    expect(numberAfter('{"global_seq_num": 17}', 'seq_num')).toBeNull()
    expect(eventType(line('readdir', 1, 1))).toBe('readdir')
    expect(eventType('{"event": {"lookup": {}}}')).toBe('lookup')
    expect(eventType('{"x":1}')).toBe('?')
  })

  it('counts the events lost, for the client and by type', () => {
    const c = counter()
    const now = Date.parse('2026-12-10T03:30:50Z')
    for (const [t, s, g] of [['open', 1, 100], ['lookup', 1, 101], ['open', 2, 102], ['lookup', 5, 106], ['open', 3, 107], ['open', 4, 110]] as const) c.add(line(t, s, g), now)
    expect(c.stats).toMatchObject({ events: 6, lost: 5, gaps: 2, backwards: 0, noSeq: 0 })
    expect(c.stats.byType).toEqual({ open: { events: 4, lost: 0 }, lookup: { events: 2, lost: 3 } })
    expect(c.stats.firstEventTime).toBe('2026-12-10T03:30:47.123456789Z')
    expect(c.stats.maxLagS).toBe(2.9)
  })

  it('says when there is nothing to count by (no sequence numbers)', () => {
    const c = counter()
    c.add('{"event":{"open":{}}}')
    expect(c.stats).toMatchObject({ events: 1, lost: 0, noSeq: 1 })
  })
})
