// Stateless native CLI transports; no main turn API, no reusable conversation, no account/settings mutation.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { SideProc } from './side-proc.ts'
import { runCodexFork } from './session-talks.ts'
import { bossPermissions } from './boss-turns.ts'
import { quietCodexArgs } from './quiet-calls.ts'
import { InlinePending, type InlineAttempt, type InlineSelection } from './inline-operation.ts'
import type { ForkHooks } from './side-talks.ts'

export function inlineChildEnv(binding: NonNullable<InlineSelection['binding']>): NodeJS.ProcessEnv {
  const env={...process.env}
  // Child sources must be their actual native sessions, never the agent that prepared this feature.
  for(const key of ['CODEX_THREAD_ID','CODEX_SESSION_ID','CLAUDE_SESSION_ID','WEEVILS_FROM','WEEVILS_RUN','ANTHROPIC_API_KEY','OPENAI_API_KEY','CLAUDECODE'])delete env[key]
  for(const [key,value] of Object.entries(binding.env)){if(value===null)delete env[key];else env[key]=value}
  env.CLAUDE_CODE_DISABLE_FAST_MODE='1'
  env.CLAUDE_CODE_DISABLE_CLAUDE_MDS='1'
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY='1'
  env.ENABLE_CLAUDEAI_MCP_SERVERS='false'
  return env
}
export function inlineGuardCommand(guard: string): string {
  const quote = (arg: string) => "'" + arg.replaceAll("'", `'"'"'`) + "'"
  return [process.execPath, guard].map(quote).join(' ')
}

export function inlineClaudeArgs(o:{claude:string[];nativeId:string;systemFile:string;model:string;effort:string;stateFile?:string}) {
  const base=bossPermissions(),guard=path.join(import.meta.dirname,'inline-guard.mjs')
  // Preserve mandatory permission denies; the guard additionally denies every mutating tool, even under inherited bypass.
  const settings={disableAllHooks:false,permissions:{...base,allow:[...base.allow,'mcp__weevils_state__read_state']},hooks:{PreToolUse:[{matcher:'*',hooks:[{type:'command',command:inlineGuardCommand(guard),timeout:10}]}]},disableClaudeAiConnectors:true}
  return [...o.claude,'-p','--session-id',o.nativeId,'--no-session-persistence','--exclude-dynamic-system-prompt-sections','--append-system-prompt-file',o.systemFile,'--settings',JSON.stringify(settings),'--strict-mcp-config',...(o.stateFile?['--mcp-config',JSON.stringify({mcpServers:{weevils_state:{command:process.execPath,args:[path.join(import.meta.dirname,'inline-state-mcp.mjs'),o.stateFile]}}})]:[]),'--disable-slash-commands','--model',o.model,'--effort',o.effort,'--max-turns','8']
}
export function inlineCodexArgs(model:string,effort:string,quiet:string[],stateFile?:string) {
  if(!quiet.includes('--ignore-user-config'))throw new InlinePending()
  return ['codex','--search','exec',...quiet,'--ignore-rules','--ephemeral','--json','--skip-git-repo-check','--sandbox','read-only','-c','approval_policy="never"','-c','features.apps=false','-c','features.multi_agent=false','-c','features.multi_agent_v2=false','-m',model,'-c',`model_reasoning_effort=${JSON.stringify(effort)}`,...(stateFile?['-c',`mcp_servers.weevils_state.command=${JSON.stringify(process.execPath)}`,'-c',`mcp_servers.weevils_state.args=${JSON.stringify([path.join(import.meta.dirname,'inline-state-mcp.mjs'),stateFile])}`,'-c','mcp_servers.weevils_state.enabled_tools=["read_state"]']:[]),'-']
}
export async function runInlineTransport(o:{selection:InlineSelection;attempt:InlineAttempt;context:string;hooks:ForkHooks;dir:string;claude:string[];check:()=>boolean;spawnFn?:typeof import('node:child_process').spawn}) {
  const {selection,attempt,hooks}=o,binding=selection.binding,op=hooks.operation
  if(!binding||!op?.system||!hooks.persistInline||!selection.model||!selection.effort)throw new InlinePending()
  fs.mkdirSync(o.dir,{recursive:true,mode:0o700})
  const env=inlineChildEnv(binding),nativeId=crypto.randomUUID(),systemFile=path.join(o.dir,`${attempt.id}.system`)
  const prompt=o.context
  const args=selection.engine==='claude'?inlineClaudeArgs({claude:o.claude,nativeId,systemFile,model:selection.model,effort:selection.effort,stateFile:path.join(o.dir,'live-state.json')}):inlineCodexArgs(selection.model,selection.effort,quietCodexArgs('codex',{env}),path.join(o.dir,'live-state.json'))
  if(selection.engine==='claude')fs.writeFileSync(systemFile,op.system,{mode:0o600})
  const input=selection.engine==='codex'?`${op.system}\n\n${prompt}`:prompt
  try {
    if(!o.check()||attempt.transportBegun)throw new InlinePending(true)
    attempt.input=input
    attempt.transportBegun=true
    hooks.persistInline() // transport ambiguity fence precedes spawn; replay cannot create a second child
    if(!o.check())throw new InlinePending(true)
    const launch={attemptRef:attempt.id,generation:binding.generation}
    if(selection.engine==='codex')return await runCodexFork({args,cwd:o.dir,env,prompt:input,hooks,timeoutMs:op.limits?.timeoutMs??120_000,launch,beforeInput:o.check,spawnFn:o.spawnFn})
    const [bin,...flags]=args
    const proc=new SideProc({id:nativeId,key:'',bin,args:flags,cwd:o.dir,env,launch,onClose:hooks.closed,spawnFn:o.spawnFn})
    hooks.stoppable?.(()=>proc.kill())
    if(!o.check()){proc.kill();throw new InlinePending(true)}
    try {
      hooks.started(nativeId) // exact stateless --session-id on this owned launch, separately from attemptRef
      if(!o.check())throw new InlinePending(true)
      return await proc.run(input,{draft:hooks.draft,timeoutMs:op.limits?.timeoutMs??120_000})
    } finally { proc.kill() }
  } finally {try{fs.unlinkSync(systemFile)}catch{/* Codex has no system file */}}
}
