// server/talk-model.ts against a fake `claude -p` in stream-json: the flags, the words handed over while written, the
// usage counted, a process started ahead and its whole life (used, expired, replaced, gone, the server stopping).
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, vi } from 'vitest'
import { STREAM_FLAGS } from './side-proc.ts'
import { TalkModel, WARM_MAX, talkArgs, talkModel } from './talk-model.ts'

const FAKE = `
const fs=require('fs');let buf='';const log=process.env.FAKE_LOG
fs.appendFileSync(log,'start\\n')
const out=o=>process.stdout.write(JSON.stringify(o)+'\\n')
process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
  if(m.type==='control_request')out({type:'control_response',response:{subtype:'success',request_id:m.request_id}})
  else if(m.type==='user'){
    fs.appendFileSync(log,'user:'+m.message.content+'\\n')
    if(m.message.content==='die'){process.exit(3)}
    if(m.message.content==='hang'){continue}
    out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'All '}}})
    out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'good.'}}})
    out({type:'result',result:'All good.',total_cost_usd:0.003,duration_ms:900,usage:{input_tokens:2,output_tokens:40,cache_read_input_tokens:600,cache_creation_input_tokens:0}})}
}})
process.stdin.on('end',()=>process.exit(0))`

const rig = (o: { warmMs?: number; tool?: 'claude' | 'codex' } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-model-'))
  fs.writeFileSync(path.join(dir, 'fake.cjs'), FAKE)
  const log = path.join(dir, 'log')
  fs.writeFileSync(log, '')
  const kids: ChildProcess[] = []
  const usage: unknown[] = []
  const codex = vi.fn(async () => 'The whole answer.')
  const model = new TalkModel({
    tool: () => o.tool ?? 'claude',
    launch: () => ({ bin: process.execPath, args: [path.join(dir, 'fake.cjs')], cwd: dir, env: { ...process.env, FAKE_LOG: log } }),
    spawnFn: ((...a: Parameters<typeof spawn>) => { const c = spawn(...a); kids.push(c); return c }) as typeof spawn,
    record: (caller, m, u) => usage.push([caller, m, u]),
    codex,
    ...(o.warmMs ? { warmMs: o.warmMs } : {}),
  })
  const lines = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
  const gone = (c: ChildProcess) => c.exitCode !== null || c.signalCode !== null
  const allGone = () => vi.waitFor(() => expect(kids.every(gone)).toBe(true), { timeout: 5000 })
  return { model, kids, usage, codex, lines, gone, allGone }
}

test('the model: Sonnet at low effort, no tools, no kept session; a Haiku-class setting is refused', () => {
  expect(talkModel(undefined)).toBe('sonnet')
  expect(talkModel('  ')).toBe('sonnet')
  expect(talkModel('haiku')).toBe('sonnet')
  expect(talkModel('claude-haiku-4-5')).toBe('sonnet')
  expect(talkModel('opus')).toBe('opus')
  const args = talkArgs('sonnet', ['--setting-sources', ''])
  expect(args.slice(0, 8)).toEqual(['-p', '--model', 'sonnet', '--effort', 'low', '--tools', '', '--no-session-persistence'])
  expect(args).toContain('--system-prompt')
  expect(STREAM_FLAGS).toContain('--include-partial-messages')
})

test('an answer started cold: its words come while written, its usage is counted, its process ends', async () => {
  const r = rig()
  const words: string[] = []
  expect(await r.model.ask('hello', { onWords: (all) => words.push(all), caller: 'talk-answer' })).toBe('All good.')
  expect(words).toEqual(['All ', 'All good.'])
  expect(r.usage).toEqual([['talk-answer', 'sonnet', { input_tokens: 2, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 600 }]])
  expect(r.lines()).toEqual(['start', 'user:hello'])
  await r.allGone()
  expect(r.model.alive).toEqual({ ahead: 0, running: 0 })
})

test('started ahead on focus, it answers that talk’s next message; another talk starts its own', async () => {
  const r = rig()
  expect(r.model.warm('t1')).toBe(true)
  await vi.waitFor(() => expect(r.lines()).toEqual(['start']))
  expect(r.model.alive.ahead).toBe(1)
  // Focusing again starts nothing more.
  expect(r.model.warm('t1')).toBe(true)
  expect(r.kids).toHaveLength(1)
  expect(await r.model.ask('for t1', { warm: 't1' })).toBe('All good.')
  expect(r.kids).toHaveLength(1)
  expect(r.model.alive.ahead).toBe(0)
  expect(await r.model.ask('for t2', { warm: 't2' })).toBe('All good.')
  expect(r.kids).toHaveLength(2)
  await r.allGone()
})

test('never a process left behind: unused it ends after its wait, a third one ends the oldest, close ends them all', async () => {
  const r = rig({ warmMs: 150 })
  r.model.warm('t1')
  await vi.waitFor(() => expect(r.model.alive.ahead).toBe(0), { timeout: 3000 })
  await r.allGone()
  // Used after its wait: a fresh one answers.
  expect(await r.model.ask('late', { warm: 't1' })).toBe('All good.')
  expect(r.kids).toHaveLength(2)

  const s = rig()
  for (const id of ['a', 'b', 'c']) s.model.warm(id)
  expect(s.model.alive.ahead).toBe(WARM_MAX)
  await vi.waitFor(() => expect(s.gone(s.kids[0])).toBe(true), { timeout: 5000 })
  expect(s.gone(s.kids[2])).toBe(false)
  const hanging = s.model.ask('hang', { timeoutMs: 30_000 }).catch((e: Error) => e.message)
  await vi.waitFor(() => expect(s.model.alive.running).toBe(1))
  s.model.close()
  expect(s.model.alive).toEqual({ ahead: 0, running: 0 })
  expect(await hanging).toMatch(/ended without an answer/)
  await s.allGone()
})

test('an answer that never comes is cut at its time limit, its process ended', async () => {
  const r = rig()
  await expect(r.model.ask('hang', { timeoutMs: 200 })).rejects.toThrow(/timed out/)
  await r.allGone()
  expect(r.model.alive.running).toBe(0)
})

test('started ahead but gone before its message: once more from a fresh start', async () => {
  const r = rig()
  r.model.warm('t1')
  await vi.waitFor(() => expect(r.lines()).toEqual(['start']))
  r.kids[0].kill('SIGKILL')
  await vi.waitFor(() => expect(r.gone(r.kids[0])).toBe(true))
  expect(await r.model.ask('after', { warm: 't1' })).toBe('All good.')
  expect(r.kids).toHaveLength(2)
  // One that dies on its message, before a word: the fresh start answers... or fails for good, never twice more.
  r.model.warm('t2')
  await expect(r.model.ask('die', { warm: 't2' })).rejects.toThrow()
  expect(r.kids).toHaveLength(4)
  await r.allGone()
})

test('on Codex the answer comes whole, nothing is started ahead', async () => {
  const r = rig({ tool: 'codex' })
  expect(r.model.warm('t1')).toBe(false)
  const words: string[] = []
  expect(await r.model.ask('hello', { warm: 't1', onWords: (all) => words.push(all) })).toBe('The whole answer.')
  expect(r.codex).toHaveBeenCalledWith('hello', 60_000)
  expect(words).toEqual([])
  expect(r.kids).toHaveLength(0)
})
