// Immutable intake ownership and reconnect/order fixtures.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { Outbox, OutboxDeferred, deliveryContext, type OutboxTask } from './outbox.ts'

const folders: string[] = []
const dir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-owner-')); folders.push(d); return d }
const tick = () => new Promise<void>((r) => setImmediate(r))
afterEach(() => { vi.restoreAllMocks(); for (const d of folders.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const task = (text: string, bossOwner: 'main' | 'inline', lane = 'client-guessed-lane'): OutboxTask => ({ url: '/api/main', body: { text, origin: 'user' }, lane, bossOwner })

it('immutable inline owner bypasses a deferred main lane without any crossover or second enqueue after reconnect', async () => {
  const d = dir(), seen: { key: string; owner?: string; text: unknown }[] = []
  const blockedUntil = Date.now() + 60_000
  const first = 'main-first-original-key', second = 'main-overflow-original-key', quick = 'inline-original-request-key'
  const run = async (t: OutboxTask) => {
    const ctx = deliveryContext.getStore()!
    seen.push({ key: ctx.messageId, owner: ctx.bossOwner, text: t.body.text })
    if (ctx.messageId === first) throw new OutboxDeferred(blockedUntil, 'provider pending')
    return { id: 'existing-thread' }
  }
  const box = new Outbox(d, run)
  box.accept(first, task('ordinary first request', 'main'))
  // Capacity overflow is assigned main BEFORE acceptance, even if a caller guessed an inline lane.
  box.accept(second, task('what is a queue', 'main', `inline:${second}`))
  box.accept(quick, task('why is it slow', 'inline'))
  expect(box.inlineReservations()).toBe(1)
  await tick(); await tick(); await tick()
  expect(seen).toEqual([{ key: first, owner: 'main', text: 'ordinary first request' }, { key: quick, owner: 'inline', text: 'why is it slow' }])
  expect(box.get(second)?.status).toBe('accepted')
  // Retry with a DIFFERENT new owner proposal cannot change the first accepted identity or owner.
  box.accept(second, task('what is a queue', 'inline'))
  box.accept(quick, task('why is it slow', 'main'))
  const clock = vi.spyOn(Date, 'now').mockReturnValue(blockedUntil + 1)
  const replay: { key: string; owner?: string }[] = []
  const loaded = new Outbox(d, async () => { const ctx = deliveryContext.getStore()!; replay.push({ key: ctx.messageId, owner: ctx.bossOwner }); return {} })
  loaded.start(); await tick(); await tick(); await tick()
  expect(replay).toEqual([{ key: first, owner: 'main' }, { key: second, owner: 'main' }])
  expect(loaded.get(quick)?.status).toBe('delivered')
  clock.mockRestore()
})

it('legacy accepted shape-only inline lanes rejoin the canonical ordered main lane before dispatch', async () => {
  const d = dir(), first = 'legacy-main-first-key', later = 'legacy-shaped-inline-key'
  const box = new Outbox(d, async () => ({}))
  vi.spyOn(box, 'start').mockImplementation(() => {})
  box.accept(first, task('first ordinary request', 'main'))
  box.accept(later, task('what is a queue', 'inline'))
  for (const file of fs.readdirSync(d).filter((f) => f.endsWith('.json'))) {
    const location = path.join(d, file), e = JSON.parse(fs.readFileSync(location, 'utf8'))
    delete e.bossOwner; delete e.task.bossOwner
    e.task.lane = e.messageId === first ? 'old-native-thread-id' : `inline:${later}`
    fs.writeFileSync(location, JSON.stringify(e))
  }
  const seen: string[] = []
  const loaded = new Outbox(d, async () => {
    seen.push(deliveryContext.getStore()!.messageId)
    throw new OutboxDeferred(Date.now() + 60_000, 'waiting')
  })
  loaded.start(); await tick(); await tick(); await tick()
  expect(seen).toEqual([first])
  expect(loaded.get(later)?.status).toBe('accepted')
})

it('keeps acceptance time and pinned follow-up root in ALS while ownerless delivering work stays uncertain/unbound',async()=>{
 const d=dir(),box=new Outbox(d,async()=>({}))
 vi.spyOn(box,'start').mockImplementation(()=>{})
 box.accept('root-original-durable-key',{...task('what is a queue','inline'),inlineRoot:'root-original-durable-key',directBoss:true})
 const first=box.get('root-original-durable-key')!
 expect(box.latestBossIntent()).toEqual({owner:'inline',root:'root-original-durable-key',at:first.acceptedAt})
 box.accept('followup-original-durable-key',{...task('why is that','inline'),inlineRoot:'root-original-durable-key',directBoss:true})
 box.accept('old-delivering-original-key',task('legacy possibly started input','main'))
 const f=fs.readdirSync(d).map(f=>path.join(d,f)).find(f=>JSON.parse(fs.readFileSync(f,'utf8')).messageId==='old-delivering-original-key')!
 const e=JSON.parse(fs.readFileSync(f,'utf8'));e.status='delivering';delete e.bossOwner;delete e.task.bossOwner;fs.writeFileSync(f,JSON.stringify(e))
 const seen:any[]=[]
 const loaded=new Outbox(d,async()=>{seen.push(deliveryContext.getStore());return{}})
 loaded.start();await tick();await tick()
 expect(seen).toContainEqual({messageId:'root-original-durable-key',acceptedAt:first.acceptedAt,bossOwner:'inline',inlineRoot:'root-original-durable-key'})
 expect(seen.find(x=>x.messageId==='followup-original-durable-key').inlineRoot).toBe('root-original-durable-key')
 expect(loaded.get('old-delivering-original-key')?.status).toBe('uncertain')
 const saved=JSON.parse(fs.readFileSync(f,'utf8'));expect(saved.bossOwner).toBeUndefined()
})
