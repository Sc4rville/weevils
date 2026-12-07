import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Push, vapidSubject, type PushPayload } from './push.ts'
let dir: string
let send: ReturnType<typeof vi.fn>
const make = () => {
 const p = new Push(path.join(dir,'sent.json'))
 Object.assign(p, {wp:{sendNotification:send},subs:[{endpoint:'https://invalid.test/push',keys:{auth:'test',p256dh:'test'}}]})
 return p
}
const payload: PushPayload = {title:'Shop · Checkout',body:'The checkout is fixed.',tag:'session-one',url:'/#s=session-one',category:'result',sessionId:'session-one'}
beforeEach(()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),'push-policy-'));send=vi.fn(async()=>{})})
afterEach(()=>fs.rmSync(dir,{recursive:true,force:true}))
it('never pushes editorial cards, automatic handoffs, ACKs or fragments',async()=>{
 const p=make()
 for(const x of [{...payload,tag:'r:one'},{...payload,tag:'relay'},{...payload,body:'Compris.'},{...payload,body:'Corrigé.'},{...payload,category:undefined}])await p.send(x)
 expect(send).not.toHaveBeenCalled()
})
it('groups the same work across restarts and sends a real outcome only once',async()=>{
 await make().send(payload)
 await make().send(payload)
 expect(send).toHaveBeenCalledTimes(1)
 expect(JSON.parse(send.mock.calls[0][1])).toMatchObject({category:'result',sessionId:'session-one'})
 expect(fs.statSync(path.join(dir,'sent.json')).mode&0o777).toBe(0o600)
})
it('keeps actionable cut warnings and explicit relay approval, not warm-up progress',async()=>{
 const p=make()
 await p.send({...payload,category:undefined,tag:'relay-warn',body:'Codex is kept warm.'})
 expect(send).not.toHaveBeenCalled()
 await p.send({...payload,category:undefined,tag:'cut-session-one',body:'Checkout · session interrupted'})
 await p.send({...payload,category:undefined,tag:'relay-plans',body:'Checkout'})
 expect(send).toHaveBeenCalledTimes(2)
 expect(JSON.parse(send.mock.calls[0][1])).toMatchObject({category:'warning',tag:'session-one',sessionId:'session-one'})
 expect(JSON.parse(send.mock.calls[1][1]).category).toBe('question')
})

// Apple's push service refuses a localhost or plain-http subject (BadJwtToken): a new install, which has no public
// address yet when push starts, sent its first notifications to an iPhone with « https://localhost » (2026-12-04).
it('the VAPID subject: this install’s public https address, else weevils’ own page; never localhost nor http', () => {
  expect(vapidSubject('https://alex.tryweevils.scarville.tech/')).toBe('https://alex.tryweevils.scarville.tech')
  expect(vapidSubject('https://mac.tail1234.ts.net')).toBe('https://mac.tail1234.ts.net')
  expect(vapidSubject('https://fdroid.example.com')).toBe('https://fdroid.example.com')
  for (const local of ['', 'https://localhost', 'http://localhost:4179', 'http://192.168.1.20:4179', 'https://192.168.1.20', 'https://10.0.0.2', 'https://[::1]:4179', 'https://mac.local', 'http://weevils.example.com']) {
    expect(vapidSubject(local)).toBe('https://github.com/Sc4rville/weevils')
  }
})

// A password or token an agent prints reached the lock screen in clear: the threads mask secrets (server/secret-redact.ts),
// but a notification's title and body only went through humanFeedText. The link it opens keeps its access code.
it('masks the secrets of a notification’s title and body, never its link', async () => {
  const p = make()
  const key = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
  const url = '/#s=session-one&k=AbC123xyz456'
  await p.send({ ...payload, url, title: `Shop · key ${key}`, body: `The account is created. Password: hunter2-Xy9 and token ${key}.` })
  expect(send).toHaveBeenCalledTimes(1)
  const sent = JSON.parse(send.mock.calls[0][1])
  expect(sent.body).not.toContain('hunter2-Xy9')
  expect(sent.body).not.toContain(key)
  expect(sent.title).not.toContain(key)
  expect(sent.body).toContain('••••••••')
  expect(sent.body).toContain('The account is created.')
  expect(sent.url).toBe(url)
})
