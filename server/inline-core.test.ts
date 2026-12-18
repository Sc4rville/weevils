import fs from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_PROACTIVE = '0'
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
const { Weevils } = await import('./core.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')
const { deliveryContext } = await import('./outbox.ts')
let w: any
beforeEach(() => {
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  w = new Weevils()
  w.setup = null
  w.inlineRuntime = {} // admission only; the mocked transport is not provider proof
  vi.spyOn(w, 'bossWorking').mockReturnValue(true)
  vi.spyOn(w, 'bossRoute').mockReturnValue(null)
  vi.spyOn(w, 'runInlineTurn').mockResolvedValue({ text: 'A queue holds work until a worker is free.' })
  vi.spyOn(w, 'keepSideSpare').mockResolvedValue(undefined)
})
it('routing bypasses the main scheduler without changing settings (transport mocked; no availability proof)', async () => {
  const enqueue = vi.spyOn(w.bossTurns, 'enqueue')
  const choice = [w.bossTurns.model, w.bossTurns.effort]
  await deliveryContext.run({ messageId: 'original-browser-message-id', bossOwner: 'inline', inlineRoot:'original-browser-message-id',acceptedAt:123 }, () => w.sendMain('what is a queue', undefined, 'device',{identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']}}))
  expect(w.sideTalks.inlineMessages()).toMatchObject([{ id: 'original-browser-message-id', text: 'what is a queue' }])
  expect(w.bossWorking('claude')).toBe(true)
  expect(enqueue).not.toHaveBeenCalled()
  expect([w.bossTurns.model, w.bossTurns.effort]).toEqual(choice)
})
it('signed authors, missing ids, corrections and ambiguous actions keep normal delivery ownership', async () => {
  for (const [text, origin, id] of [
    ['what is a queue', 'server', 'signed-agent-message-id'],
    ['actually why is this slow', 'device', 'correction-message-id'],
    ['can you explain this', 'device', 'ambiguous-message-id'],
    ['yes go ahead', 'device', 'approval-message-id'],
    ['what is a queue', 'device', undefined],
  ]) {
    await deliveryContext.run(id ? { messageId: id } : undefined as any, () => w.sendMain(text, undefined, origin)).catch(() => undefined)
  }
  expect(w.runInlineTurn).not.toHaveBeenCalled()
  expect(w.sideTalks.inlineMessages()).toEqual([])
})

it('real inline owner without an injected shared runtime retains a pending question without touching a provider', async () => {
  w.runInlineTurn.mockRestore()
  w.inlineRuntime=null
  const enqueue = vi.spyOn(w.bossTurns, 'enqueue')
  await deliveryContext.run({ messageId: 'pending-original-request-id', bossOwner: 'inline', inlineRoot:'pending-original-request-id',acceptedAt:123 }, () => w.sendMain('what is a queue', undefined, 'device',{identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']}}))
  await new Promise((resolve) => setTimeout(resolve, 0))
  const talk = w.sideTalks.view().find((x: any) => x.inline)
  expect(talk.inlinePending).toBe(true)
  expect(talk.turns).toHaveLength(1)
  expect(talk.inlineOperations[0].requests).toEqual([{ key: 'pending-original-request-id', text: 'what is a queue', origin: 'device', author: 'user' }])
  expect(talk.inlineOperations[0].attempts).toEqual([])
  expect(enqueue).not.toHaveBeenCalled()
})

it('main-idle and capacity overflow resolve main ownership before acceptance', () => {
  w.bossWorking.mockReturnValue(false)
  expect(w.mainDeliveryOwner('what is a queue', 'idle-original-request-key')).toBe('main')
  w.bossWorking.mockReturnValue(true)
  expect(w.mainDeliveryOwner('what is a queue', 'busy-original-request-key')).toBe('inline')
  expect(w.mainDeliveryOwner('what is a queue', 'reserved-original-request-key', 12)).toBe('main')
  vi.spyOn(w.sideTalks, 'inlineCapacity').mockReturnValue(false)
  expect(w.mainDeliveryOwner('what is a queue', 'overflow-original-request-key')).toBe('main')
})

it('accepted inline ownership survives main becoming idle and capacity changing, with no main enqueue', async () => {
  w.runInlineTurn.mockRestore()
  const enqueue = vi.spyOn(w.bossTurns, 'enqueue')
  const owner = w.mainDeliveryOwner('what is a queue', 'fixed-inline-owner-key')
  expect(owner).toBe('inline')
  w.inlineRuntime=null
  w.bossWorking.mockReturnValue(false)
  vi.spyOn(w.sideTalks, 'inlineCapacity').mockReturnValue(false)
  await deliveryContext.run({ messageId: 'fixed-inline-owner-key', bossOwner: owner,inlineRoot:'fixed-inline-owner-key',acceptedAt:123 }, () => w.sendMain('what is a queue', undefined, 'device',{identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']}}))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(w.sideTalks.inlineMessages()).toMatchObject([{ id: 'fixed-inline-owner-key', text: 'what is a queue' }])
  expect(w.sideTalks.view().find((x: any) => x.inline)?.inlinePending).toBe(true)
  expect(enqueue).not.toHaveBeenCalled()
})

it('accepted main owner is never promoted into an inline lane when main later becomes busy', async () => {
  w.bossWorking.mockReturnValue(false)
  const owner = w.mainDeliveryOwner('what is a queue', 'fixed-main-owner-key')
  expect(owner).toBe('main')
  w.bossWorking.mockReturnValue(true)
  await deliveryContext.run({ messageId: 'fixed-main-owner-key', bossOwner: owner,inlineRoot:'fixed-inline-owner-key',acceptedAt:123 }, () => w.sendMain('what is a queue', undefined, 'device',{identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']}})).catch(() => undefined)
  expect(w.runInlineTurn).not.toHaveBeenCalled()
  expect(w.sideTalks.inlineMessages()).toEqual([])
})

it('pins anaphoric follow-ups at intake and lets an intervening ordinary correction break the chain',()=>{
 expect(w.mainInlineRoot('why is that','followup-key',{owner:'inline',root:'earlier-question-key',at:Date.now()})).toBe('earlier-question-key')
 expect(w.mainInlineRoot('why is that','followup-key',{owner:'main',at:Date.now()})).toBeUndefined()
 expect(w.mainInlineRoot('what is a queue','new-question-key',{owner:'inline',root:'earlier-question-key',at:Date.now()})).toBe('new-question-key')
 expect(w.mainInlineRoot('why is that','followup-key',{owner:'inline',root:'earlier-question-key',at:Date.now()-400_000})).toBeUndefined()
})

it('admits exact short follow-ups after main finishes while retaining the accepted root',async()=>{
 w.bossWorking.mockReturnValue(false)
 w.sideTalks.inlineSay('what is a queue','known-followup-root',false)
 await new Promise(resolve=>setTimeout(resolve,0))
 expect(w.mainDeliveryOwner('how so','second-followup-key')).toBe('inline')
 expect(w.mainInlineRoot('how so','second-followup-key',{owner:'inline',root:'known-followup-root',at:Date.now()})).toBe('known-followup-root')
 expect(w.mainInlineRoot('how so','second-followup-key',{owner:'main',at:Date.now()})).toBeUndefined()
 expect(w.mainDeliveryOwner('how so apply a patch','mixed-followup-key')).toBe('main')
})

it('retains acceptedAt and trusted identity in the durable SideTalk handoff',async()=>{
 const acceptedAt=Date.now()-4000,key='durable-handoff-accepted-key'
 await deliveryContext.run({messageId:key,acceptedAt,bossOwner:'inline',inlineRoot:key},()=>w.sendMain('  what is a queue  ',undefined,'device',{identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']}}))
 const op=w.sideTalks.view().find((t:any)=>t.inline)?.inlineOperations[0]
 expect(op.requests[0]).toMatchObject({key,text:'  what is a queue  ',origin:'device',author:'user'})
 const saved=JSON.parse(fs.readFileSync(`${BOSS_DIR}/side-talks.json`,'utf8')).find((t:any)=>t.inline)
 expect(saved.operations[0]).toMatchObject({acceptedAt,identity:{author:{role:'user',id:'user'}}})
})

it('keeps new questions with main when the canonical inline runtime is absent',()=>{w.inlineRuntime=null;expect(w.mainDeliveryOwner('what is a queue','unwired-original-key')).toBe('main')})

it('manual side-talk RPC cannot append an unvalidated inline request',async()=>{
 const t=w.sideTalks.inlineSay('what is a queue','protected-inline-root-key',false)
 await expect(w.sideTalkAct(t.id,'say','apply a patch','forged-manual-input-key')).rejects.toThrow()
 expect(t.turns.some((turn:any)=>turn.key==='forged-manual-input-key')).toBe(false)
})

it('publishes observed main state with original authors, without credentials or launch settings',async()=>{
 const {BossOperations}=await import('./boss-operations.ts');w.bossOperations=new BossOperations(BOSS_DIR)
 const now=Date.now(),identity={author:{role:'user',id:'user'},allowedProviders:['claude','codex']}
 const op=w.bossOperations.accept('state-original-key','audit the fixtures','device',identity,'codex',now)
 vi.spyOn(w,'recentMain').mockReturnValue([{id:'native-progress',role:'assistant',text:'8 of 16 files scanned.',at:now,author:'codex'}])
 const state=w.inlineReadState(now)
 expect(state).toMatchObject({observedAt:now,expiresAt:now+5000,main:{working:true,operations:[{id:op.id,phase:'pending',requests:[{id:'state-original-key',text:'audit the fixtures',origin:'device',author:{role:'user',id:'user'}}]}]},recent:[{id:'native-progress',text:'8 of 16 files scanned.',author:'codex'}]})
 expect(JSON.stringify(state)).not.toMatch(/accountKey|access_token|CODEX_HOME|CLAUDE_CONFIG_DIR/)
})

it('bounds runtime evidence without dropping the first main request identity or hiding truncation',async()=>{
 const {BossOperations}=await import('./boss-operations.ts');w.bossOperations=new BossOperations(BOSS_DIR)
 const now=Date.now(),identity={author:{role:'user',id:'user'},allowedProviders:['claude','codex']}
 const op=w.bossOperations.accept('first-original-key','x'.repeat(5000),'device',identity,'codex',now)
 w.bossOperations.update(op.id,(saved:any)=>{for(let n=0;n<10;n++)saved.requests.push({id:'later-'+n,text:'correction '+n,origin:'device',identity,at:now+n+1})})
 vi.spyOn(w,'recentMain').mockReturnValue([{id:'long-native-progress',role:'assistant',text:'p'.repeat(5000),at:now}])
 const state=w.inlineReadState(now),view=state.main.operations[0]
 expect(view.requests.length).toBeLessThanOrEqual(4);expect(view.requestsOmitted).toBe(7)
 expect(view.requests[0]).toMatchObject({id:'first-original-key',textTruncated:true})
 expect(view.requests[0].text.length).toBeLessThan(2000)
 expect(state.recent[0].textTruncated).toBe(true)
 expect(w.bossOperations.get(op.id).requests[0].text).toHaveLength(5000)
})
it('includes read-only inline history for later main turns and excludes the current inline group from its own shared prefix',()=>{
 const projection=vi.spyOn(w.sideTalks,'inlineContext').mockReturnValue('Recorded read-only answer with original ids.')
 expect(w.bossMemory()).toContain('Recorded read-only answer with original ids.')
 w.bossMemory('own-inline-root')
 expect(projection).toHaveBeenLastCalledWith('own-inline-root')
})

it('sends an ordinary manual side talk through the registered authority while keeping the main thread untouched', async () => {
  const enqueue = vi.spyOn(w.bossTurns, 'enqueue')
  vi.spyOn(w.sideTalks, 'retopic').mockImplementation(() => {})
  const availability = vi.fn(() => ({ canAttempt: false, block: { scope: 'account', since: 1, window:'week' } }))
  w.bossProviders = { availability }
  const talk = w.sideTalks.create({})
  await w.sideTalkAct(talk.id, 'say', 'A question', 'first')
  expect(talk.wait.causes[0].reason).toBe('weekly')
  expect(w.runInlineTurn).not.toHaveBeenCalled()
  availability.mockReturnValue({canAttempt:true} as never)
  w.sideTalks.resumeInline(Date.now(), true)
  await new Promise(resolve => setImmediate(resolve))
  expect(w.runInlineTurn).toHaveBeenCalledTimes(1)
  expect(w.runInlineTurn.mock.calls[0][3].operation).toMatchObject({manual:true,root:talk.id,requests:[{key:'first',author:'user'}]})
  expect(enqueue).not.toHaveBeenCalled()
  expect(w.sideTalks.inlineMessages()).toEqual([])
})
