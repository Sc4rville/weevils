// An install updated to the person's clock (server/user-time.ts) before their app told its zone: the zone the app
// already gave the relay is theirs from the first start, never the machine's UTC, and weevils-cli reads it too.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { DATA_DIR } from './config.ts'

it("takes the relay's zone until the app tells one, and writes it where weevils-cli reads it", async () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(path.join(DATA_DIR, 'relay.json'), JSON.stringify({ mode: 'ask', tz: 'Europe/Paris', plans: [] }))
  fs.writeFileSync(path.join(DATA_DIR, 'prefs.json'), JSON.stringify({ lang: 'en', from: 'choice' }))
  const { userTz, tzState } = await import('./user-time.ts')
  expect(userTz()).toBe('Europe/Paris')
  expect(tzState()).toMatchObject({ tz: 'Europe/Paris', chosen: false, device: 'Europe/Paris' })
  expect(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'prefs.json'), 'utf8'))).toEqual({ lang: 'en', from: 'choice', tzDevice: 'Europe/Paris', tz: 'Europe/Paris' })
})
