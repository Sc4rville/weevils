// A card that waits on the person stays true to the live state (server/foryou-settle.ts): its check passes, it is
// done; its time passes first, it is expired; a device code lapses by itself after 15 minutes.
import { describe, expect, it } from 'vitest'
import { DEVICE_CODE_MS, SettleCheck, durationMs, waitOf } from './foryou-settle.ts'

describe('a waiting card', () => {
  it('reads how it closes: a check, a time, or a device code that lapses by itself', () => {
    expect(waitOf({ until: 'gh auth status', resolved: 'GitHub access works' }, 'Approve GitHub access', 1000, { cwd: '/w' })).toEqual({ until: 'gh auth status', resolved: 'GitHub access works', cwd: '/w' })
    expect(waitOf({}, 'Open github.com/login/device and enter the code WXYZ-1234', 1000)).toEqual({ expiresAt: 1000 + DEVICE_CODE_MS })
    expect(waitOf({ expires: '2h' }, 'Tap approve', 0)?.expiresAt).toBe(7_200_000)
    // A jailed poster's command never runs; nothing checkable, nothing kept.
    expect(waitOf({ until: 'rm -rf ~' }, 'Approve it', 0, { jailed: true })).toBeUndefined()
    expect(waitOf({}, 'The menu is done', 0)).toBeUndefined()
    expect([durationMs('15m'), durationMs('30'), durationMs('1d'), durationMs('soon')]).toEqual([900_000, 1_800_000, 86_400_000, null])
  })

  it('settles done once its check passes, expired once its time passed; a failing check keeps it, checked again a minute later', async () => {
    let works = false
    const ran: string[] = []
    const check = new SettleCheck(async (cmd) => (ran.push(cmd), works))
    const cards = [
      { id: 'b:gh', at: 0, wait: { until: 'gh auth status' } },
      { id: 'b:code', at: 0, wait: { expiresAt: DEVICE_CODE_MS } },
    ]
    const settled: [string, string][] = []
    await check.run(cards, 60_000, (id, s) => settled.push([id, s.as]))
    expect(settled).toEqual([])
    works = true
    await check.run(cards, 90_000, () => {})
    expect(ran).toHaveLength(1)
    await check.run(cards, 125_000, (id, s) => settled.push([id, s.as]))
    expect(settled).toEqual([['b:gh', 'done']])
    await check.run(cards, DEVICE_CODE_MS + 1, (id, s) => settled.push([id, s.as]))
    expect(settled.at(-1)).toEqual(['b:code', 'expired'])
  })
})
