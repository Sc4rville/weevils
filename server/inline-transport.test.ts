import {expect,it} from 'vitest'
import {inlineChildEnv,inlineClaudeArgs,inlineCodexArgs} from './inline-transport.ts'
// @ts-expect-error hook executes as native JavaScript
import {inlineRefusal} from './inline-guard.mjs'
it('enforces read-only native controls without changing the configured model or effort',()=>{
 const claude=inlineClaudeArgs({claude:['claude'],nativeId:'native-session',systemFile:'/private/context',model:'configured-model',effort:'high'})
 const settings=JSON.parse(claude[claude.indexOf('--settings')+1])
 expect(claude).toContain('--strict-mcp-config');expect(claude).toContain('--no-session-persistence')
 expect(settings.permissions.deny.length).toBeGreaterThan(0)
 expect(settings.hooks.PreToolUse[0].hooks[0].command).toContain('inline-guard.mjs')
 const codex=inlineCodexArgs('configured-model','high',['--ignore-user-config'])
 expect(codex).toEqual(expect.arrayContaining(['--search','read-only','--ignore-user-config','--ignore-rules','features.apps=false','features.multi_agent=false','features.multi_agent_v2=false']))
 expect(codex).not.toContain('sandbox_read_only.network_access=false')
 expect(()=>inlineCodexArgs('configured-model','high',[])).toThrow()
 expect(inlineRefusal('mcp__weevils_state__read_state',{})).toBeNull()
 expect(inlineRefusal('mcp__weevils_state__read_state',{path:'/other'})).toBeTruthy()
 for(const tool of ['Write','Edit','Agent','Task','Skill','mcp__weevils__send','Bash'])expect(inlineRefusal(tool,{command:'weevils send target yes'})).toBeTruthy()
 for(const command of ['weevils sessions','weevils status','weevils read actual-thread-id 12'])expect(inlineRefusal('Bash',{command})).toBeNull()
 for(const command of ['weevils status; weevils send target yes','weevils status > /tmp/file','curl https://example.com/change','weevils approve id'])expect(inlineRefusal('Bash',{command})).toBeTruthy()
})
it('does not pass the preparing worker’s source or API key to a child',()=>{
 process.env.CODEX_THREAD_ID='preparing-worker';process.env.WEEVILS_FROM='preparing-worker';process.env.OPENAI_API_KEY='fixture'
 const env=inlineChildEnv({tool:'codex',accountKey:'account',machine:'here',generation:'g1',readRevision:'r1',env:{CODEX_HOME:'/private/codex'}})
 expect(env.CODEX_THREAD_ID).toBeUndefined();expect(env.WEEVILS_FROM).toBeUndefined();expect(env.OPENAI_API_KEY).toBeUndefined()
 expect(env.CLAUDE_CODE_DISABLE_FAST_MODE).toBe('1')
 expect(env.CODEX_HOME).toBe('/private/codex');expect(process.env.WEEVILS_FROM).toBe('preparing-worker')
 delete process.env.CODEX_THREAD_ID;delete process.env.WEEVILS_FROM;delete process.env.OPENAI_API_KEY
})

it('never sends input if recording the actual native identity revokes ownership',async()=>{
 const {EventEmitter}=await import('node:events'),{PassThrough}=await import('node:stream'),{vi}=await import('vitest'),fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path')
 const {runInlineTransport}=await import('./inline-transport.ts')
 const child=new EventEmitter() as import('node:events').EventEmitter&{stdout:InstanceType<typeof PassThrough>;stdin:InstanceType<typeof PassThrough>;kill:ReturnType<typeof vi.fn>}
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=vi.fn()
 const writes:string[]=[];child.stdin.on('data',d=>writes.push(String(d)))
 const binding={tool:'claude' as const,accountKey:'account',machine:'here',generation:'g1',readRevision:'r1',env:{}}
 const op:import('./inline-operation.ts').InlineOperation={id:'op',root:'root',state:'running',requests:[],attempts:[],fallbackUsed:false,system:'same personality'}
 const attempt:import('./inline-operation.ts').InlineAttempt={id:'attempt',engine:'claude',account:'account',machine:'here',accountGeneration:'g1',state:'launching',partial:''}
 let owns=true
 await expect(runInlineTransport({selection:{engine:'claude',account:'account',machine:'here',accountGeneration:'g1',model:'configured-model',effort:'high',binding},attempt,context:'original question',hooks:{operation:op,said:'question',owns:()=>owns,persistInline:()=>{},draft:()=>{},started:()=>{owns=false}},dir:fs.mkdtempSync(path.join(os.tmpdir(),'inline-preinput-')),claude:['claude'],check:()=>owns,spawnFn:(()=>child)as never})).rejects.toThrow('inline operation pending')
 expect(writes).toHaveLength(1);expect(writes[0]).toContain('control_request');expect(writes.join('')).not.toContain('original question')
 expect(child.kill).toHaveBeenCalled()
})

it('installs only the fixed read capability without loading parent MCP configuration',()=>{
 const claude=inlineClaudeArgs({claude:['claude'],nativeId:'native-session',systemFile:'/private/context',model:'configured-model',effort:'high',stateFile:'/private/live-state.json'})
 const config=JSON.parse(claude[claude.indexOf('--mcp-config')+1])
 expect(Object.keys(config.mcpServers)).toEqual(['weevils_state'])
 expect(config.mcpServers.weevils_state.args.at(-1)).toBe('/private/live-state.json')
 const codex=inlineCodexArgs('configured-model','high',['--ignore-user-config'],'/private/live-state.json')
 expect(codex).toContain('mcp_servers.weevils_state.enabled_tools=["read_state"]')
 expect(codex).toContain('--ignore-user-config')
 expect(codex).toContain('--sandbox');expect(codex[codex.indexOf('--sandbox')+1]).toBe('read-only')
})

it('runs the denial hook from a checkout with spaces, quotes and URL delimiters', async () => {
  const { inlineGuardCommand } = await import('./inline-transport.ts')
  const { execFileSync } = await import('node:child_process')
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = fs.mkdtempSync(path.join(tmpdir(), "team's machines #1 "))
  try {
    const guard = path.join(dir, 'inline-guard.mjs')
    fs.copyFileSync(path.join(import.meta.dirname, 'inline-guard.mjs'), guard)
    const result = execFileSync('sh', ['-c', inlineGuardCommand(guard)], {
      input: JSON.stringify({tool_name: 'Write', tool_input: {}}), encoding: 'utf8',
    })
    expect(JSON.parse(result).hookSpecificOutput.permissionDecision).toBe('deny')
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})
