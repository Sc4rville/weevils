// The person's clock (server/user-time.ts): on a machine in UTC, with the person's zone set to Paris, nothing weevils
// hands to weevboss, a side talk or the app may read as UTC. Reported 2026-12-02: weevboss said « fix landed at 07:39 »
// and « restarted at 17:55 » in UTC to someone in Paris, who had to correct it.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DATA_DIR } from './config.ts'
import { chooseTz, clock, clockLine, dayKey, dayStart, machineTz, noteDeviceTz, sinceWhen, stamp, tzState, userTz, utcOffset, zoneName } from './user-time.ts'
import { liveDigest, nowLine } from './boss-live.ts'
import { renderRecent, type Entry } from './boss-view.ts'
import { SideTalks } from './side-talks.ts'
import { sessionBrief } from './session-talks.ts'
import { clockOf } from './relay.ts'
import { BossWakeups, DAILY_LIMIT } from './boss-wakeups.ts'

// 2026-12-02 17:56 UTC = 18:56 in Paris (winter, UTC+1).
const NOW = Date.UTC(2026, 11, 2, 17, 56)
const machineWas = process.env.TZ
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wv-tz-'))
const snap = { sessions: [], projects: [], machines: [{ id: 'vps', name: 'vps', online: true }] } as unknown as Parameters<typeof liveDigest>[0]

beforeAll(() => {
  // The machine runs in UTC, like most servers.
  process.env.TZ = 'UTC'
})
afterAll(() => {
  if (machineWas === undefined) delete process.env.TZ
  else process.env.TZ = machineWas
})
beforeEach(() => {
  chooseTz(null)
  noteDeviceTz('Europe/Paris')
})

describe("the person's zone", () => {
  it('comes from their app, a choice in Settings wins, « automatic » goes back to the app’s; the machine’s until told', () => {
    expect(machineTz()).toBe('UTC')
    expect(userTz()).toBe('Europe/Paris')
    expect(chooseTz('America/New_York')).toBe(true)
    expect(userTz()).toBe('America/New_York')
    // A device visit does not undo a choice.
    noteDeviceTz('Asia/Tokyo')
    expect(tzState()).toMatchObject({ tz: 'America/New_York', chosen: true, device: 'Asia/Tokyo', machine: 'UTC' })
    chooseTz(null)
    expect(userTz()).toBe('Asia/Tokyo')
    // Garbage is refused.
    expect(noteDeviceTz('Mars/Olympus')).toBe(false)
    expect(chooseTz('')).toBe(false)
    expect(userTz()).toBe('Asia/Tokyo')
  })

  it('is kept on disk where weevils-cli reads it, so the commands print the same clock', () => {
    const prefs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'prefs.json'), 'utf8'))
    expect(prefs).toMatchObject({ tz: 'Europe/Paris', tzDevice: 'Europe/Paris' })
    // The exact line of weevils-cli that sets TZ for its own output (trace, recall, captures).
    const cli = fs.readFileSync(path.join(import.meta.dirname, 'weevils-cli'), 'utf8')
    const line = cli.split('\n').find((l) => l.startsWith('user_tz='))
    expect(line).toBeDefined()
    const home = path.dirname(path.dirname(path.dirname(DATA_DIR)))
    const out = execFileSync('bash', ['-c', `${line}\nif [ -n "$user_tz" ]; then export TZ=$user_tz; fi\npython3 -c 'import time; print(time.strftime("%H:%M", time.localtime(${NOW / 1000})))'`], { env: { ...process.env, HOME: home, TZ: 'UTC' } }).toString().trim()
    expect(out).toBe('18:56')
  })
})

describe('what weevboss reads', () => {
  it('« right now » gives the local time first, with the weekday and the zone named, never bare UTC', () => {
    const line = nowLine(NOW)
    expect(line).toMatch(/^Wednesday 2 December 2026, 18:56 Paris time \(Europe\/Paris, UTC\+1\)/)
    // And says the machine's own clock is another one, for times read from a command, a log or git.
    expect(line).toContain("this machine's own clock is UTC: a time read in a log, in git or in a session's words may be on that one")
    // core.ts passes no zone: the person's.
    const live = liveDigest(snap, NOW)
    expect(live).toContain('18:56 Paris time')
    expect(live).not.toContain('17:56')
  })

  it('is the plain local line when the machine already runs on the person’s clock', () => {
    expect(nowLine(NOW, 'UTC')).toBe('Wednesday 2 December 2026, 17:56 UTC')
    process.env.TZ = 'Europe/Paris'
    try {
      expect(nowLine(NOW)).toBe('Wednesday 2 December 2026, 18:56 Paris time (Europe/Paris, UTC+1)')
    } finally {
      process.env.TZ = 'UTC'
    }
  })

  it('summer time moves the offset', () => {
    const july = Date.UTC(2026, 6, 14, 10, 0)
    expect(clockLine(july)).toBe('Tuesday 14 July 2026, 12:00 Paris time (Europe/Paris, UTC+2)')
    expect(utcOffset(july, 'Asia/Kolkata')).toBe('UTC+5:30')
    expect(zoneName('America/New_York')).toBe('New York time')
    expect(zoneName('Etc/UTC')).toBe('UTC')
  })

  it('the thread log stamps its lines and cuts its days at the person’s midnight', () => {
    const e = (id: string, at: number): Entry => ({ id, at, role: 'user', text: 'hello' }) as Entry
    // 23:30 UTC on 1 December is 00:30 on 2 December in Paris.
    const late = Date.UTC(2026, 11, 1, 23, 30)
    expect(renderRecent([e('aaaaaaaa-1', NOW)])).toContain('12-02 18:56')
    expect(renderRecent([e('aaaaaaaa-1', NOW)])).not.toContain('17:56')
    expect(stamp(late)).toBe('12-02 00:30')
    expect(dayKey(late)).toBe('2026-12-02')
    expect(dayStart(NOW)).toBe(Date.UTC(2026, 11, 1, 23, 0))
    expect(sinceWhen(late, NOW)).toBe('00:30')
    expect(sinceWhen(late - 3600_000, NOW)).toBe('yesterday 23:30')
  })

  it('side talks are on the same clock', async () => {
    const talks = new SideTalks(tmp(), { fork: async () => ({ text: 'ok' }), fold: async () => ({ summary: 'Settled.', decisions: [], requests: [] }), record: () => {}, changed: () => {} })
    const t = talks.create({})
    talks.say(t.id, 'which key?')
    await new Promise((r) => setTimeout(r, 20))
    await talks.close(t.id)
    const live = talks.live()
    expect(live).toContain(`closed ${clock(Date.now(), 'Europe/Paris')}: Settled.`)
    expect(live).not.toMatch(/UTC/)
  })

  it('a session’s side talk is told the person’s time', () => {
    const b = sessionBrief({ id: 't', session: 'S', at: 1, open: true, turns: [{ who: 'you', text: 'when did it land?', at: 1 }] }, 'when did it land?', 'Landing', NOW)
    expect(b).toContain('For the person it is now Wednesday 2 December 2026, 18:56 Paris time')
  })
  // A placement reason (server/weevbook/dispatch.ts): its own test, « until 18:00 Paris time ».
})

describe('what the app reads', () => {
  it('a limit’s end is on the person’s clock, not the zone the message named', () => {
    // « resets 7pm (UTC) » ends at 20:00 in Paris.
    expect(clockOf(Date.UTC(2026, 11, 2, 19, 0), NOW)).toBe('8 pm')
  })

  it('the daily cap of wake-ups starts again at the person’s midnight, not UTC’s', () => {
    const w = new BossWakeups(tmp())
    // 23:10 UTC = 00:10 in Paris: a new day there, the same day in UTC.
    const before = Date.UTC(2026, 11, 1, 22, 0)
    for (let i = 0; i < DAILY_LIMIT; i++) expect(w.reserveLaunch(`l${i}`, before + i)).toBe(true)
    expect(w.canLaunch(before + 60_000)).toBe(false)
    expect(w.canLaunch(Date.UTC(2026, 11, 1, 23, 10))).toBe(true)
  })
})

describe('no path hands UTC to weevboss or the app', () => {
  // The files that write times for the person or for weevboss: none may format a moment on the machine's clock or in
  // UTC (toISOString's time, getHours, setHours, a literal « UTC » after a time). File names and protocols keep theirs.
  const FILES = [
    'boss-live.ts', 'boss-view.ts', 'boss-ledger.ts', 'boss-wakeups.ts', 'side-talks.ts', 'session-talks.ts', 'downloads.ts',
    'weevbook/dispatch.ts', 'foryou.ts', 'foryou-curator.ts', 'tips.ts', 'usage.ts', 'cost.ts', 'cost-ledger.ts', 'setup.ts',
  ]
  const BAD: [RegExp, string][] = [
    [/toISOString\(\)\.slice\((5|11), 16\)/, 'a UTC time of day'],
    [/toISOString\(\)\.slice\(0, 10\)/, 'a UTC day'],
    [/\.get(Hours|Date|Day)\(\)/, "the machine's clock"],
    [/\.setHours\(/, "the machine's midnight"],
    [/\}\s*UTC[`'"]/, 'a time labelled UTC'],
  ]
  for (const f of FILES)
    it(f, () => {
      const src = fs.readFileSync(path.join(import.meta.dirname, f), 'utf8')
      for (const [re, what] of BAD) expect(re.test(src), `${f}: ${what}`).toBe(false)
    })
})
