import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { SideTalks } from './side-talks.ts'
import { SideNotes, claudeForkArgs, codexForkArgs, doingOf, readCodexEvents, runCodexFork, sessionBrief, sessionFoldPrompt } from './session-talks.ts'
// @ts-expect-error: plain JavaScript, run by Claude Code as a hook
import { bashReadsOnly, refusal } from './side-guard.mjs'

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'session-talks-'))
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('side talks beside a session: a read-only fork of its agent', () => {
  it('Claude: the session forked as it is now, nothing kept, the guard before every tool call, the session\'s model', () => {
    const a = claudeForkArgs({ session: 'S', model: 'claude-opus-5-5', effort: 'high' })
    expect(a.slice(0, 7)).toEqual(['claude', '-p', '--resume', 'S', '--fork-session', '--no-session-persistence', '--permission-mode'])
    expect(a).toEqual(expect.arrayContaining(['--model', 'claude-opus-5-5', '--effort', 'high']))
    // Its tools stay the session's (a hook, never --disallowedTools): the long prefix comes from the session's cache.
    expect(a).not.toContain('--disallowedTools')
    const settings = JSON.parse(a[a.indexOf('--settings') + 1])
    expect(settings.hooks.PreToolUse[0].matcher).toBe('*')
    expect(settings.hooks.PreToolUse[0].hooks[0].command).toMatch(/side-guard\.mjs'$/)
    expect(a).not.toContain('--dangerously-skip-permissions')
  })

  it('Codex: forked in its read-only sandbox, never waiting for an approval, nothing kept, the message on stdin', () => {
    const a = codexForkArgs({ session: 'S', model: 'gpt-5.5' })
    expect(a.slice(0, 4)).toEqual(['codex', 'exec', 'fork', 'S'])
    expect(a).toEqual(expect.arrayContaining(['--ephemeral', '--json', 'sandbox_mode="read-only"', 'approval_policy="never"', '-m', 'gpt-5.5']))
    expect(a.at(-1)).toBe('-')
    expect(a.join(' ')).not.toMatch(/bypass|danger-full-access|workspace-write/)
  })

  it('the brief: a copy beside the main conversation, read-only, the talk so far, the person\'s words last', () => {
    const b = sessionBrief({ id: 't', session: 'S', at: 1, open: true, quote: 'the cache test', turns: [{ who: 'you', text: 'why?', at: 1 }, { who: 'boss', text: 'because', at: 2 }, { who: 'you', text: 'and now?', at: 3 }] }, 'and now?', 'Billing automations')
    expect(b).toContain('beside « Billing automations »')
    expect(b).toContain('nothing you say here reaches it')
    expect(b).toContain('read-only')
    expect(b).toContain('« the cache test »')
    expect(b).toContain('the person: why?\nyou: because')
    expect(b.endsWith('The person, now: and now?')).toBe(true)
    expect(sessionFoldPrompt({ id: 't', at: 1, open: false, turns: [{ who: 'you', text: 'why?', at: 1 }] })).toContain('one plain sentence')
  })

  it('« explain » on a passage of the conversation: the fork teaches it from what it knows, read-only all the same', () => {
    const b = sessionBrief({ id: 't', session: 'S', at: 1, open: true, quote: 'the cache test', explain: true, turns: [{ who: 'you', text: 'Explain this to me.', at: 1 }] }, 'Explain this to me.', 'Billing automations')
    expect(b).toContain('selected these words in this conversation and tapped « explain »')
    expect(b).toContain('« the cache test »')
    expect(b).toContain('Answer from what you already know of this context')
    expect(b).toContain('read-only')
    expect(b).not.toContain('It started on these words')
  })

  it('what the fork does, in a few words', () => {
    expect(doingOf('Read', { file_path: '/a/b/core.ts' })).toBe('reading core.ts')
    expect(doingOf('Bash', { command: 'git -C x log -3' })).toBe('reading git log')
    expect(doingOf('Grep', {})).toBe('searching the code')
  })

  it('a Codex fork\'s events: its last message is the answer, a command is what it does, a failure says so', () => {
    const drafts: string[] = []
    const doing: string[] = []
    const lines = [
      '{"type":"thread.started","thread_id":"x"}',
      '{"type":"item.completed","item":{"type":"agent_message","text":"Looking."}}',
      '{"type":"item.started","item":{"type":"command_execution","command":"/usr/bin/zsh -lc \'git log -1\'"}}',
      '{"type":"item.completed","item":{"type":"agent_message","text":"The last commit is dab27675."}}',
      '{"type":"turn.completed","usage":{"input_tokens":10,"cached_input_tokens":8}}',
    ]
    expect(readCodexEvents(lines, { draft: (t) => drafts.push(t), doing: (t) => doing.push(t) })).toEqual({ text: 'The last commit is dab27675.', completed: true, failed: false, fresh: 10, cached: 8 })
    expect(drafts).toEqual(['Looking.', 'The last commit is dab27675.'])
    expect(doing).toEqual(['reading git log'])
    expect(readCodexEvents(['{"type":"turn.failed","error":{"message":"quota"}}'])).toMatchObject({ text: '', completed: false, failed: true, error: 'quota' })
  })

  it('runs Codex once, the brief on its input', async () => {
    let input = ''
    const spawnFn = ((_bin: string, _args: string[]) => {
      const child = new EventEmitter() as EventEmitter & { stdout: PassThrough; stdin: PassThrough; kill: () => void }
      child.stdout = new PassThrough()
      child.stdin = new PassThrough()
      child.kill = () => {}
      child.stdin.on('data', (d) => (input += d))
      child.stdin.on('finish', () => {
        child.stdout.write('{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}\n')
        child.stdout.write('{"type":"turn.completed"}\n')
        child.stdout.end()
        setTimeout(() => child.emit('close', 0), 5)
      })
      return child
    }) as never
    const a = await runCodexFork({ args: codexForkArgs({ session: 'S' }), cwd: '/', env: {}, prompt: 'brief', spawnFn })
    expect(a.text).toBe('ok')
    expect(input).toBe('brief')
  })

  it('rejects Codex partial output followed by terminal quota instead of resolving a successful answer', async () => {
    const spawnFn = (() => {
      const child = new EventEmitter() as EventEmitter & { stdout: PassThrough; stdin: PassThrough; kill: () => void }
      child.stdout = new PassThrough(); child.stdin = new PassThrough(); child.kill = () => {}
      child.stdin.on('finish', () => {
        child.stdout.write(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Partial words' } }) + '\n')
        child.stdout.write(JSON.stringify({ type: 'turn.failed', error: { message: 'quota exceeded' } }) + '\n')
        child.stdout.end()
        setTimeout(() => child.emit('close', 1), 0)
      })
      return child
    }) as never
    await expect(runCodexFork({ args: codexForkArgs({ session: 'S' }), cwd: '/', env: {}, prompt: 'brief', spawnFn })).rejects.toMatchObject({ message: 'quota exceeded', partial: 'Partial words', terminal: true })
  })

  it('talks belong to their session: four at most beside each, shown with it, its own brief', async () => {
    let brief = ''
    const talks = new SideTalks(dir(), { brief: (t, text) => `session ${t.session}: ${text}`, fork: async (_t, b) => { brief = b; return { text: 'ok' } }, fold: async () => null, record: () => {}, changed: () => {} }, 'session-side-talks.json')
    const a = talks.create({ session: 'S1' })
    for (let i = 0; i < 4; i++) talks.create({ session: 'S2' })
    expect(talks.view().filter((x) => x.session === 'S1').map((x) => x.id)).toEqual([a.id])
    talks.create({ session: 'S2' })
    await tick()
    expect(talks.view().filter((x) => x.session === 'S2')).toHaveLength(4)
    talks.say(a.id, 'why?')
    await tick()
    expect(brief).toBe('session S1: why?')
    expect(talks.view().find((x) => x.id === a.id)?.turns.map((x) => x.text)).toEqual(['why?', 'ok'])
  })

  it('what the fork says it is doing shows while it answers, then goes', async () => {
    let done: (v: { text: string }) => void = () => {}
    const talks = new SideTalks(dir(), { fork: (_t, _b, _id, hooks) => { hooks?.doing?.('reading core.ts'); return new Promise((r) => (done = r)) }, fold: async () => null, record: () => {}, changed: () => {} })
    const t = talks.create({ session: 'S' })
    talks.say(t.id, 'look')
    expect(talks.view()[0]).toMatchObject({ working: true, doing: 'reading core.ts' })
    done({ text: 'seen' })
    await tick()
    expect(talks.view()[0].doing).toBeUndefined()
  })
})

describe('the line a closed side talk leaves in its session\'s thread', () => {
  it('sits at its time among the messages, as a quiet event, kept on disk, once per talk', () => {
    const file = path.join(dir(), 'side-notes.json')
    const notes = new SideNotes(file)
    notes.add({ session: 'S', talk: 't1', at: 150, text: 'Asked why it is read-only.', topic: 'Read-only' })
    notes.add({ session: 'S', talk: 't1', at: 160, text: 'again' })
    notes.add({ session: 'O', talk: 't2', at: 150, text: 'other session' })
    const again = new SideNotes(file)
    const out = again.attach('S', [{ id: 'a', role: 'user', text: 'go', at: 100 }, { id: 'b', role: 'assistant', text: 'done', at: 200 }])
    expect(out.map((m) => m.id)).toEqual(['a', 'aside:t1', 'b'])
    expect(out[1]).toMatchObject({ role: 'event', text: 'Asked why it is read-only.', aside: { talk: 't1', topic: 'Read-only' } })
    expect(again.attach('X', [])).toEqual([])
  })
})

describe('the guard: a side talk reads, never changes', () => {
  it('reading tools go; writing tools, unknown tools and MCP tools are refused', () => {
    for (const t of ['Read', 'Grep', 'Glob', 'WebFetch', 'Task']) expect(refusal(t, {})).toBeNull()
    for (const t of ['Edit', 'Write', 'NotebookEdit', 'MultiEdit', 'mcp__gmail__send', 'KillShell']) expect(refusal(t, {})).toMatch(/read-only side talk/)
  })
  it('read-only commands go, alone, piped or chained', () => {
    for (const c of ['git log -3 --oneline', 'git -C /x diff HEAD~1 -- a.ts | head -50', 'cd server && grep -n foo core.ts', 'ls -la 2>/dev/null', 'rg "x" src | wc -l', 'git status && git branch --show-current', 'weevils read 3e79', 'sed -n 1,40p a.ts', 'find . -name "*.ts" -newer x', 'curl -s https://example.com', 'cat a.json | jq .x']) expect(bashReadsOnly(c), c).toBe(true)
  })
  it('anything that writes, runs code or acts is refused', () => {
    for (const c of ['echo hi > /tmp/x', 'rm -rf dist', 'git commit -am x', 'git checkout main', 'git branch -D x', 'sed -i s/a/b/ f', 'find . -delete', 'npm install', 'node -e "1"', 'ls $(rm x)', 'cat a | tee b', 'weevils send S hi', 'curl -X POST https://x', 'curl -o f https://x', 'git push', 'sleep 100 &', 'python3 x.py', 'echo hi >> f', 'gh api repos/x -f a=b']) expect(bashReadsOnly(c), c).toBe(false)
  })
})

it('keeps the first terminal failure event together when a later generic error looks like quota', () => {
  const r=readCodexEvents([
    JSON.stringify({type:'turn.failed',id:'terminal-auth',error:{message:'Sign in again',type:'authentication_error',code:'auth_failed'}}),
    JSON.stringify({type:'error',error:{message:'usage limit reached',code:'UsageLimitExceeded'}}),
  ])
  expect(r).toMatchObject({failed:true,completed:false,error:'Sign in again',errorCode:'auth_failed',failure:{index:0,eventId:'terminal-auth',text:'Sign in again',code:'auth_failed'}})
})

it('binds Codex terminal metadata and timestamp from the same event, even with a later quota-looking error',async()=>{
 const child=new EventEmitter() as EventEmitter&{stdout:PassThrough;stdin:PassThrough;kill:()=>void}
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{}
 const p=runCodexFork({args:['codex','exec','--ephemeral'],cwd:'/',env:{},prompt:'question',hooks:{owns:()=>true,said:'question',draft:()=>{},started:()=>{}},spawnFn:(()=>child)as never,launch:{attemptRef:'owned-attempt',generation:'account-generation'}}).catch(e=>e)
 child.stdout.write(JSON.stringify({type:'thread.started',thread_id:'actual-native-root'})+'\n')
 child.stdout.write(JSON.stringify({type:'turn.failed',id:'terminal-auth',error:{message:'Sign in again',code:'auth_failed'}})+'\n')
 child.stdout.write(JSON.stringify({type:'error',error:{message:'usage limit reached',code:'UsageLimitExceeded'}})+'\n')
 child.emit('close',1,null)
 const error=await p
 expect(error).toMatchObject({terminal:true,message:'Sign in again',provider:{engine:'codex',code:'auth_failed'},exit:{nativeId:'actual-native-root',attemptRef:'owned-attempt',generation:'account-generation'}})
 expect(error.provider.scope).toBeUndefined()
})

it('retains a bounded redacted native launch error without treating stderr prose as quota evidence', async () => {
 const spawnFn=(()=>{
  const child=new EventEmitter() as EventEmitter&{stdout:PassThrough;stderr:PassThrough;stdin:PassThrough;kill:()=>void}
  child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{}
  child.stdin.on('finish',()=>{child.stderr.write('unknown configuration field: quota is only prose here');setTimeout(()=>child.emit('close',1),0)})
  return child
 }) as never
 await expect(runCodexFork({args:codexForkArgs({session:'S'}),cwd:'/',env:{},prompt:'brief',spawnFn})).rejects.toMatchObject({message:'unknown configuration field: quota is only prose here',terminal:false})
})

it('retains fresh state proof only from the owned named MCP result, never an assistant claim',async()=>{
 const now=Date.now(),payload={fresh:true,state:{v:1,observedAt:now,expiresAt:now+5000,main:{working:true}}}
 const spawnFn=(()=>{
  const child=new EventEmitter() as EventEmitter&{stdout:PassThrough;stdin:PassThrough;kill:()=>void}
  child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{}
  child.stdin.on('finish',()=>{
   for(const e of [{type:'item.completed',item:{type:'agent_message',text:JSON.stringify(payload)}},{type:'item.completed',item:{id:'actual-tool-event',type:'mcp_tool_call',server:'weevils_state',tool:'read_state',result:{content:[{type:'text',text:JSON.stringify(payload)}]}}},{type:'item.completed',item:{type:'agent_message',text:'The main task is running.'}},{type:'turn.completed'}])child.stdout.write(JSON.stringify(e)+'\n')
   setTimeout(()=>child.emit('close',0,null),0)
  });return child
 })as never
 const answer=await runCodexFork({args:codexForkArgs({session:'S'}),cwd:'/',env:{},prompt:'question',spawnFn})
 expect(answer.reads).toHaveLength(1);expect(answer.reads?.[0]).toMatchObject({eventId:'actual-tool-event',observedAt:now,mainWorking:true})
})
