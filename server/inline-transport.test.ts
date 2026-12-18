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
 expect(codex).toEqual(expect.arrayContaining(['--search','read-only','--ignore-user-config','--ignore-rules','features.apps=false','features.multi_agent=false','features.multi_agent_v2=false','sandbox_read_only.network_access=false']))
 expect(()=>inlineCodexArgs('configured-model','high',[])).toThrow()
 for(const tool of ['Write','Edit','Agent','Task','Skill','mcp__weevils__send','Bash'])expect(inlineRefusal(tool,{command:'weevils send target yes'})).toBeTruthy()
 for(const command of ['weevils sessions','weevils status','weevils read actual-thread-id 12'])expect(inlineRefusal('Bash',{command})).toBeNull()
 for(const command of ['weevils status; weevils send target yes','weevils status > /tmp/file','curl https://example.com/change','weevils approve id'])expect(inlineRefusal('Bash',{command})).toBeTruthy()
})
it('does not pass the preparing worker’s source or API key to a child',()=>{
 process.env.CODEX_THREAD_ID='preparing-worker';process.env.WEEVILS_FROM='preparing-worker';process.env.OPENAI_API_KEY='fixture'
 const env=inlineChildEnv({tool:'codex',accountKey:'account',machine:'here',generation:'g1',readRevision:'r1',env:{CODEX_HOME:'/private/codex'}})
 expect(env.CODEX_THREAD_ID).toBeUndefined();expect(env.WEEVILS_FROM).toBeUndefined();expect(env.OPENAI_API_KEY).toBeUndefined()
 expect(env.CODEX_HOME).toBe('/private/codex');expect(process.env.WEEVILS_FROM).toBe('preparing-worker')
 delete process.env.CODEX_THREAD_ID;delete process.env.WEEVILS_FROM;delete process.env.OPENAI_API_KEY
})
