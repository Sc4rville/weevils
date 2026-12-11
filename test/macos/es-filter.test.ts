// eslogger's stream filter (test/macos/es-filter.mjs) counts what Endpoint Security lost: gaps in global_seq_num for
// the client, in seq_num for each event type; the event's type and how late it came, read without parsing the JSON.
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs run on the Mac runner, no types
import { counter, eventType, executable, merge, numberAfter } from './es-filter.mjs'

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
    expect(executable(line('open', 1, 1))).toBe('/bin/cat')
    expect(executable('{"process":{"executable": {"path" : "\\/usr\\/bin\\/git"}}}')).toBe('/usr/bin/git')
    expect(executable('{"process":{"executable":{"stat":{"st_size":1,"st_mode":33261,"st_blocks":8,"st_ino":1234567,"st_dev":16777234,"st_nlink":1},"path_truncated":false,"path":"\\/bin\\/ls"}}}')).toBe('/bin/ls')
    expect(executable('{"x":1}')).toBe('?')
  })

  it('counts the events lost, for the client and by type', () => {
    const c = counter()
    const now = Date.parse('2026-12-10T03:30:50Z')
    for (const [t, s, g] of [['open', 1, 100], ['lookup', 1, 101], ['open', 2, 102], ['lookup', 5, 106], ['open', 3, 107], ['open', 4, 110]] as const) c.add(line(t, s, g), now)
    expect(c.stats).toMatchObject({ events: 6, lost: 5, gaps: 2, backwards: 0, noSeq: 0 })
    expect(c.stats.byType).toEqual({ open: { events: 4, lost: 0 }, lookup: { events: 2, lost: 3 } })
    expect(c.stats.firstEventTime).toBe('2026-12-10T03:30:47.123456789Z')
    expect(c.stats.maxLagS).toBe(2.9)
    // The busiest programs, and the losses put on the program whose event came right after each gap.
    expect(c.top().byExe).toEqual({ '/bin/cat': { events: 6, lostBefore: 5 } })
    expect(c.top().bigGaps.map((g: { lost: number }) => g.lost)).toEqual([3, 2])
  })

  it('says when there is nothing to count by (no sequence numbers)', () => {
    const c = counter()
    c.add('{"event":{"open":{}}}')
    expect(c.stats).toMatchObject({ events: 1, lost: 0, noSeq: 1 })
  })

  it('merges the clients: one eslogger per event type, each with its own queue and count', () => {
    const open = counter()
    const stat = counter()
    const now = Date.parse('2026-12-10T03:30:50Z')
    for (const [s, g] of [[1, 1], [2, 2], [5, 5]]) open.add(line('open', s, g), now)
    for (const [s, g] of [[1, 1], [2, 2]]) stat.add(line('stat', s, g, '2026-12-10T03:30:40Z'), now + 1000)
    const m = merge([{ ...open.stats, client: 'open', done: true, cpuS: 1.5 }, { ...stat.stats, client: 'stat', done: false }])
    expect(m).toMatchObject({ events: 5, lost: 2, gaps: 1, done: false, maxLagS: 11, firstAtMs: now + 1000 })
    expect(m.byType).toEqual({ open: { events: 3, lost: 2 }, stat: { events: 2, lost: 0 } })
    expect(m.clients).toEqual([{ client: 'open', events: 3, lost: 2, maxLagS: 2.9, cpuS: 1.5 }, { client: 'stat', events: 2, lost: 0, maxLagS: 11, cpuS: null }])
    // Live once every client is: one still silent, the watch is not live yet.
    expect(merge([open.stats, counter().stats]).firstAtMs).toBeNull()
    expect(merge([]).done).toBe(false)
    expect(m.byExe).toEqual({})
    expect(merge([{ ...open.stats, ...open.top() }, { ...stat.stats, ...stat.top() }]).byExe).toEqual({ '/bin/cat': { events: 5, lostBefore: 2 } })
  })
})
