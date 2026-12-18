import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { inlineQuestion, inlineFollowup } from './inline-questions.ts'
import { SideTalks, forkBrief } from './side-talks.ts'

it('routes punctuation-free direct questions and rejects instructions, approvals, corrections, mixed and ambiguous actions', () => {
  for (const q of ['what is a worktree', 'why is this slow', 'how does the queue work', 'c’est quoi un worktree', 'pourquoi ça prend du temps', 'where are the results', 'what about the cache', 'what is a commit', 'why is the build slow', 'how does a patch work', 'is the audit still working right now', 'is my draft still here', 'is a worktree separate from a branch', 'are the answers saved']) expect(inlineQuestion(q), q).toBe(true)
  for (const q of ['can you explain this', 'could you deploy it', 'what is this and deploy it', 'actually why is this slow', 'yes why is that', 'stop', 'please fix it', 'peux-tu expliquer', 'tu peux le faire', 'what should we change', '[from:agent] what is this', 'why is it slow\nchange it', 'do we switch now', 'use the other model', 'why is it running pause it', 'what is a worktree hold on', 'how does it work undo that', 'what is a queue post this to the team', 'pourquoi ça prend du temps attends', 'c’est quoi un worktree lance le', 'what is a commit push it', 'why is the build slow replace it', 'what is this commit the patch', 'is the audit done and apply a patch', 'is the task paused resume it', 'are the answers approved', 'is the fix ready deploy it']) expect(inlineQuestion(q), q).toBe(false)
  expect(inlineFollowup('why is that')).toBe(true)
  expect(inlineFollowup('why is the server slow')).toBe(false)
})

const tick = () => new Promise((r) => setTimeout(r, 0))
it('bounds a burst, preserves original text and ids, anchors out-of-order replies and deduplicates after reload', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-'))
  const finish = new Map<string, (a: { text: string }) => void>()
  const d = { fork: (t: { id: string }) => new Promise<{text:string}>((r) => finish.set(t.id, r)), fold: async () => null, record: () => {}, changed: () => {} }
  const talks = new SideTalks(dir, d)
  const manual = talks.create({})
  const first = talks.inlineSay('  what is a queue  ', 'first-original-message-id', false)
  const second = talks.inlineSay('why is it slow', 'second-original-message-id', false)
  const third = talks.inlineSay('how does it work', 'third-original-message-id', false)
  await tick(); expect(finish.size).toBe(2)
  expect(talks.get(manual.id)?.closedAt).toBeUndefined()
  finish.get(second.id)!({ text: 'Second answer' }); await tick()
  expect(finish.size).toBe(3)
  finish.get(first.id)!({ text: 'First answer' }); finish.get(third.id)!({ text: 'Third answer' }); await tick()
  expect(talks.inlineMessages()[0]).toMatchObject({ id: 'first-original-message-id', text: '  what is a queue  ' })
  expect(talks.view().find((x) => x.id === second.id)?.inline?.root).toBe('second-original-message-id')
  const reloaded = new SideTalks(dir, d)
  expect(reloaded.inlineSay('  what is a queue  ', 'first-original-message-id', false).id).toBe(first.id)
  expect(reloaded.inlineMessages()).toHaveLength(3)
  const followup = reloaded.inlineSay('why is that', 'followup-original-message-id', true)
  expect(reloaded.inlineMessages()).toHaveLength(3)
  expect(followup.turns.at(-1)?.key).toBe('followup-original-message-id')
  expect(forkBrief(followup, 'why is that')).toContain('Never act')
  expect(forkBrief(followup, 'why is that')).not.toContain('Act only when')
  await tick(); finish.get(followup.id)!({ text: 'Because it waits' }); await tick()
})

it('keeps failure visible in its group without requeueing or issuing a duplicate answer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-'))
  let calls = 0
  const talks = new SideTalks(dir, { fork: async () => { calls++; throw Error('provider unavailable') }, fold: async () => null, record: () => {}, changed: () => {} })
  const t = talks.inlineSay('what is a queue', 'original-message-id', false)
  await tick()
  expect(talks.get(t.id)?.turns.at(-1)?.kind).toBe('failed')
  talks.inlineSay('what is a queue', 'original-message-id', false)
  expect(calls).toBe(1)
})

it('restart preserves ambiguous inline attempt identity, origin and partial text without replay or duplicate delivery', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-restart-'))
  const { runInlineOperation, InlinePending } = await import('./inline-operation.ts')
  let started!: () => void
  const didStart = new Promise<void>((r) => { started = r })
  const deps = { fork: async (_t: unknown, brief: string, _id: string, hooks?: import('./side-talks.ts').ForkHooks) => {
    if (!hooks?.operation) throw new InlinePending(true)
    return runInlineOperation(hooks.operation, brief, hooks, {
      select: async () => ({ engine: 'codex', machine: 'local', account: 'current-account' }),
      context: async () => 'frozen context', eligible: async () => true, continuity: async () => false, quota: async (o) => ({ observationId: o.id, status: 'unscoped' }),
      run: async (_s, _a, _c, h) => {
        h.started('actual-native-id')
        h.draft('Partial explanation retained before reload')
        started()
        return new Promise<import('./side-talks.ts').ForkAnswer>(() => {})
      },
    })
  }, fold: async () => null, record: () => {}, changed: () => {} }
  const first = new SideTalks(dir, deps)
  const talk = first.inlineSay('  what is a queue  ', 'exact-original-request-key', false)
  await didStart
  let replayed = 0
  const loaded = new SideTalks(dir, { ...deps, fork: async () => { replayed++; return { text: 'must not run' } } })
  const view = loaded.view().find((x) => x.id === talk.id)!
  expect(view.inlinePending).toBe(true)
  expect(view.inlineOperations?.[0]).toMatchObject({ state: 'uncertain', requests: [{ key: 'exact-original-request-key', text: '  what is a queue  ', origin: 'device', author: 'user' }], attempts: [{ engine: 'codex', nativeId: 'actual-native-id', state: 'uncertain', partial: 'Partial explanation retained before reload' }] })
  loaded.resumeInline()
  loaded.inlineSay('  what is a queue  ', 'exact-original-request-key', false)
  expect(replayed).toBe(0)
  expect(loaded.inlineMessages()).toHaveLength(1)
})

it('close revokes pending ownership while preserving inline history and deduplication', async () => {
  const { InlinePending } = await import('./inline-operation.ts')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-close-'))
  const talks = new SideTalks(dir, { fork: async () => { throw new InlinePending() }, fold: async () => null, record: () => {}, changed: () => {} })
  const t = talks.inlineSay('what is a queue', 'original-closed-request-key', false)
  await tick()
  await talks.close(t.id)
  const closed = talks.view().find((x) => x.id === t.id)!
  expect(closed.working).toBeUndefined()
  expect(closed.inlinePending).toBeUndefined()
  expect(closed.inlineOperations?.[0].state).toBe('revoked')
  talks.inlineSay('what is a queue', 'original-closed-request-key', false)
  expect(talks.inlineMessages()).toHaveLength(1)
})

it('no-runtime acceptance fsyncs the request/operation, and later manual rewrites preserve that durability', async () => {
  const { InlinePending } = await import('./inline-operation.ts')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-durable-'))
  const sync = vi.spyOn(fs, 'fsyncSync')
  try {
    const talks = new SideTalks(dir, { fork: async () => { throw new InlinePending() }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.inlineSay('  what is a queue  ', 'durable-original-request-key', false)
    expect(sync.mock.calls.length).toBeGreaterThanOrEqual(2)
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'side-talks.json'), 'utf8')).find((x: any) => x.id === t.id)
    expect(saved.operations[0].requests).toEqual([{ key: 'durable-original-request-key', text: '  what is a queue  ', origin: 'device', author: 'user' }])
    await tick()
    sync.mockClear()
    talks.create({})
    expect(sync.mock.calls.length).toBeGreaterThanOrEqual(2)
    const loaded = new SideTalks(dir, { fork: async () => { throw new InlinePending() }, fold: async () => null, record: () => {}, changed: () => {} })
    expect(loaded.inlineMessages()).toMatchObject([{ id: 'durable-original-request-key', text: '  what is a queue  ' }])
  } finally { sync.mockRestore() }
})

it('failed intent fsync cannot acknowledge inline acceptance or start a provider', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-fsync-fail-'))
  const fork = vi.fn(async () => ({ text: 'must not start' }))
  const talks = new SideTalks(dir, { fork, fold: async () => null, record: () => {}, changed: () => {} })
  const sync = vi.spyOn(fs, 'fsyncSync').mockImplementation(() => { throw Error('fsync failed') })
  try {
    expect(() => talks.inlineSay('what is a queue', 'unacknowledged-request-key', false)).toThrow('fsync failed')
    expect(fork).not.toHaveBeenCalled()
  } finally { sync.mockRestore() }
})

it('pending health publication retains cancellation capability for an unclosed source child', async () => {
  const { runInlineOperation, InlinePending } = await import('./inline-operation.ts')
  const { SideTurnFailure } = await import('./side-turn-failure.ts')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-stop-owner-'))
  const kill = vi.fn(), launch = vi.fn()
  const talks = new SideTalks(dir, { fork: async (_t, brief, _id, hooks) => {
    if (!hooks?.operation) throw new InlinePending(true)
    return runInlineOperation(hooks.operation, brief, hooks, {
      select: async () => ({ engine: 'claude', account: 'launch-account', machine: 'local' }),
      context: async () => 'frozen context', eligible: async () => true, continuity: async () => false,
      quota: async () => { throw Error('canonical publication failed') },
      run: async (_s, _a, _c, h) => {
        launch(); h.stoppable?.(kill)
        const at = Date.now()
        h.started('source-session')
        throw new SideTurnFailure('quota exceeded', 'Retained partial', true, { engine: 'claude', at, scope: 'account',
          evidence:{ kind:'claude-rate-limit',sessionId:'source-session',inputAt:at,at,eventId:'reject',resultId:'result',
            resultAt:at,failedSubtype:'error_during_execution',rateLimitType:'seven_day' } })
      },
    })
  }, fold: async () => null, record: () => {}, changed: () => {} })
  const t = talks.inlineSay('what is a queue', 'stop-owned-source-key', false)
  await tick(); await tick()
  expect(talks.view().find((x) => x.id === t.id)?.inlinePending).toBe(true)
  talks.stop(t.id)
  expect(kill).toHaveBeenCalledOnce()
  talks.stop(t.id)
  expect(kill).toHaveBeenCalledTimes(2)
  talks.resumeInline()
  expect(launch).toHaveBeenCalledOnce()
})

it('mixed actions, approvals, corrections and dictated instructions cannot be consumed as questions',()=>{
 for(const text of ['What is wrong and apply a patch?','why is this slow add a cache','what is this then write a report','where is it send me the file','why is it slow and run tests','what is this yes go ahead','what is this actually change it','why is it slow stop the job'])expect(inlineQuestion(text),text).toBe(false)
})
it('gives inline questions current read-only evidence without changing the manual side-talk instructions',()=>{
 const base={id:'topic',at:1,open:true,turns:[]}
 const inline=forkBrief({...base,inline:{root:'question-key'}},'why is it running')
 expect(inline).toContain('same visible weevboss thread');expect(inline).toContain('weevils_state read_state')
 expect(inline).not.toContain('never to the main thread');expect(inline).not.toContain('look it up first with the weevils commands')
 expect(forkBrief(base,'why')).toContain('look it up first with the weevils commands')
})
it('reserves the two possibly live children after restart even when in-memory stopper handles are gone',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-restart-capacity-')),at=Date.now(),fork=vi.fn(async()=>({text:'must wait'}))
 const saved=[1,2].map(n=>({id:'group-'+n,inline:{root:'question-'+n},at,open:true,running:'dispatch-'+n,turns:[{who:'you',key:'question-'+n,text:'what is a queue',at}],operations:[{id:'operation-'+n,root:'question-'+n,dispatchId:'dispatch-'+n,state:'running',requests:[{key:'question-'+n,text:'what is a queue',origin:'device',author:'user'}],fallbackUsed:false,attempts:[{id:'attempt-'+n,engine:'codex',machine:'copy',account:'account',nativeId:'native-'+n,transportBegun:true,state:'started',partial:'Incomplete'}]}]}))
 fs.writeFileSync(path.join(dir,'side-talks.json'),JSON.stringify(saved))
 const talks=new SideTalks(dir,{fork,fold:async()=>null,record:()=>{},changed:()=>{}})
 talks.inlineSay('what is a worktree','new-question-key',false)
 talks.resumeInline(Date.now(),true);await tick()
 expect(fork).not.toHaveBeenCalled()
 const waiting=talks.view().find(t=>t.inline?.root==='new-question-key')!
 expect(waiting.inlineOperations?.[0]).toMatchObject({state:'pending',attempts:[],requests:[{key:'new-question-key'}]})
 expect(talks.view().filter(t=>t.inlineOperations?.[0].state==='uncertain')).toHaveLength(2)
})
it('carries genuine completed inline exchanges into bounded later context without inventing transcript entries or taking pending work',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-context-')),at=Date.now(),fork=vi.fn(async()=>({text:'never called'}))
 const op=(id:string,state:string)=>({id,root:'original-root-key',state,acceptedAt:at,identity:{author:{role:'user',id:'actual-device-author'}},requests:[{key:id+'-key',text:'  why is that  ',origin:'device',author:'user'}],fallbackUsed:false,attempts:[{id:id+'-attempt',engine:'codex',account:'private-account',machine:'copy',nativeId:id+'-native',state:state==='completed'?'completed':'uncertain',transportBegun:true,partial:'Because worktrees keep files separate.',visiblePartial:'Because worktrees keep files separate.',...(state==='completed'?{exit:{event:'close',at,code:0,signal:null}}:{})}]})
 const file=path.join(dir,'side-talks.json'),saved=[{id:'group',inline:{root:'original-root-key'},at,open:true,turns:[{who:'you',key:'original-root-key',text:'what is a worktree',at}],operations:[op('done','completed'),op('held','uncertain')]}]
 fs.writeFileSync(file,JSON.stringify(saved));const original=fs.readFileSync(file,'utf8')
 const talks=new SideTalks(dir,{fork,fold:async()=>null,record:()=>{},changed:()=>{}}),context=talks.inlineContext()
 expect(context).toContain('actual-device-author');expect(context).toContain('done-key');expect(context).toContain('done-native')
 expect(context).toContain('inline-answer:done');expect(context).toContain('"incompletePartial"');expect(context).toContain('never new requests')
 expect(context.length).toBeLessThan(9000);expect(talks.inlineContext('original-root-key')).toBe('')
 expect(fs.readFileSync(file,'utf8')).toBe(original);expect(fork).not.toHaveBeenCalled()
})
