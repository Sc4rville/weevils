import fs from 'node:fs'
import path from 'node:path'
import type { Tool } from '../shared/api.ts'
import type { QuotaInfo, QuotaWindow } from '../shared/infra.ts'

export interface ProviderBlock { since:number;resetAt:number|null;source:'quota'|'transcript';scope?:'account'|'model';model?:string }
export interface HealthIdentity {tool:Tool;account:string;machine:string}
/** Private attempt binding; configuration generation is verified by the adapter, never selected by health. */
export interface ProviderBinding {tool:Tool;accountKey:string;machine:string;generation:string}
interface ProviderState {block?:ProviderBlock;observedAt?:number;stopAt?:number}
interface AccountState extends ProviderState {models?:Record<string,ProviderState>;revision?:number}
interface Store {v:2;legacy:Record<Tool,ProviderState>;accounts:Record<string,AccountState>;bindings:Record<string,ProviderBinding>}
const tools=['claude','codex'] as const
const known=(key:string)=>typeof key==='string'&&!!key&&key!=='unknown'&&key.length<=256
const identityOK=(i:HealthIdentity)=>i&&tools.includes(i.tool)&&known(i.account)&&known(i.machine)
const bindingOK=(b:ProviderBinding)=>b&&identityOK({tool:b.tool,account:b.accountKey,machine:b.machine})&&known(b.generation)
const keyOf=(i:HealthIdentity)=>JSON.stringify([i.tool,i.account,i.machine])
const modelKey=(model:string)=>model.normalize('NFKC').toLowerCase().replace(/[^a-z0-9.]/g,'')
const validState=(s:ProviderState)=>s&&typeof s==='object'&&!Array.isArray(s)&&(s.observedAt===undefined||Number.isFinite(s.observedAt))&&(s.stopAt===undefined||Number.isFinite(s.stopAt))&&
 (!s.block||(Number.isFinite(s.block.since)&&['quota','transcript'].includes(s.block.source)&&(s.block.resetAt===null||Number.isFinite(s.block.resetAt))))
const validQuota=(q:QuotaInfo,now:number)=>q.ok&&!q.error&&!q.stale&&Number.isFinite(q.at)&&q.at<=now+5000&&now-q.at<=300_000&&Array.isArray(q.windows)
const validWindow=(w:QuotaWindow)=>Number.isFinite(w.percent)&&w.percent>=0&&(w.resetsAt===null||Number.isFinite(w.resetsAt))
function windowsInto(s:ProviderState,windows:QuotaWindow[],at:number,now:number,scope?:'account'|'model',model?:string):boolean{
 if(!windows.length||windows.some(w=>!validWindow(w))||at<(s.observedAt??0))return false
 s.observedAt=at
 const full=windows.filter(w=>w.percent>=100)
 if(full.length)s.block={since:s.block?.since??at,resetAt:full.every(w=>w.resetsAt!==null&&w.resetsAt>now)?Math.max(...full.map(w=>w.resetsAt!)):null,source:'quota',...(scope?{scope}:{}),...(model?{model}:{})}
 else if(at>(s.stopAt??0))delete s.block
 return true
}
/** ONE health owner/file. Account evidence survives changes; legacy provider blocks stay unbound. */
export class ProviderHealth {
 private file:string
 private read:()=>Promise<Record<Tool,QuotaInfo>>
 private ready:(tool:Tool)=>boolean
 private state:Store={v:2,legacy:{claude:{},codex:{}},accounts:{},bindings:{}}
 private checkedAt=0
 private persistenceFailed=false
 constructor(file:string,read:()=>Promise<Record<Tool,QuotaInfo>>,ready:(tool:Tool)=>boolean){
  this.file=file;this.read=read;this.ready=ready
  try{
   const saved=JSON.parse(fs.readFileSync(file,'utf8'))
   if(saved.v===undefined){if(!tools.every(t=>validState(saved[t])))throw new Error('Invalid persisted provider health');this.state.legacy={claude:saved.claude,codex:saved.codex}} // i18n-ignore: startup invariant
   else{
    if(saved.v!==2||!saved.legacy||!tools.every(t=>validState(saved.legacy[t]))||!saved.accounts||typeof saved.accounts!=='object'||Array.isArray(saved.accounts)||!saved.bindings||typeof saved.bindings!=='object'||Array.isArray(saved.bindings)||
     !Object.entries(saved.accounts).every(([key,value])=>{try{const a=value as AccountState,tuple=JSON.parse(key);return Array.isArray(tuple)&&tuple.length===3&&identityOK({tool:tuple[0],account:tuple[1],machine:tuple[2]})&&validState(a)&&(!a.models||(typeof a.models==='object'&&!Array.isArray(a.models)&&Object.values(a.models).every(validState)))&&(a.revision===undefined||Number.isSafeInteger(a.revision)&&a.revision>=0)}catch{return false}})||
     !Object.values(saved.bindings).every(value=>bindingOK(value as ProviderBinding)))throw new Error('Invalid persisted account health') // i18n-ignore: startup invariant
    this.state=saved
   }
  }catch(error){if(fs.existsSync(file))throw error}
 }
 private save(next=this.state){
  try{
   fs.mkdirSync(path.dirname(this.file),{recursive:true,mode:0o700})
   const temp=this.file+'.tmp',fd=fs.openSync(temp,'w',0o600)
   try{fs.writeFileSync(fd,JSON.stringify(next));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   fs.renameSync(temp,this.file)
   const dir=fs.openSync(path.dirname(this.file),'r');try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
  }catch(error){this.persistenceFailed=true;throw error}
 }
 /** Legacy !THREADS observations. The scoped pump never calls this concurrently. */
 async refresh(now=Date.now()){
  if(this.checkedAt&&now-this.checkedAt<60_000)return
  this.checkedAt=now;const quotas=await this.read()
  for(const tool of tools){const q=quotas[tool];if(validQuota(q,now))windowsInto(this.state.legacy[tool],q.windows.filter(w=>w.kind==='session'||w.kind==='week'),q.at,now)}
  this.save()
 }
 stop(tool:Tool,at:number,resetAt:number|null=null){const s=this.state.legacy[tool];if(at<=(s.stopAt??0))return;s.stopAt=at;if(at>=(s.observedAt??0))s.block={since:at,resetAt,source:'transcript'};this.save()}
 clear(tool:Tool,at:number){const s=this.state.legacy[tool];delete s.block;s.stopAt=Math.max(s.stopAt??0,at);s.observedAt=Math.max(s.observedAt??0,at);this.save()}
 canUse(tool:Tool){return !this.persistenceFailed&&this.ready(tool)&&!this.state.legacy[tool].block}
 block(tool:Tool){return this.state.legacy[tool].block}
 view(){return{claude:{canAttempt:this.canUse('claude'),...this.state.legacy.claude},codex:{canAttempt:this.canUse('codex'),...this.state.legacy.codex}}}
 accountState(identity:HealthIdentity,model?:string):{known:boolean;blocked:boolean;revision:number;observedAt?:number;stopAt?:number;block?:ProviderBlock}{
  const s=identityOK(identity)?this.state.accounts[keyOf(identity)]:undefined,legacy=this.state.legacy[identity.tool]
  const boundary=Math.max(legacy?.stopAt??0,legacy?.block?.since??0)
  const modelState=model&&s?.models?Object.entries(s.models).filter(([key])=>key===modelKey(model)||['opus','sonnet','haiku','fable'].includes(modelKey(model))&&key.includes(modelKey(model))).map(([,value])=>value).find(value=>value.block):undefined
  const block=s?.block??modelState?.block
  const knownState=!this.persistenceFailed&&!!s?.observedAt&&s.observedAt>boundary
  return{known:knownState,blocked:!knownState||!!block||!model&&Object.values(s?.models??{}).some(state=>!!state.block),revision:s?.revision??0,...(s?.observedAt!==undefined?{observedAt:s.observedAt}:{}),...(s?.stopAt!==undefined?{stopAt:s.stopAt}:{}),...(block?{block:{...block}}:{})}
 }
 observeAccountReading(identity:HealthIdentity,q:QuotaInfo,now=Date.now()):'applied'|'stale'|'invalid'{
  if(!identityOK(identity)||!validQuota(q,now))return'invalid'
  const next=structuredClone(this.state),s=next.accounts[keyOf(identity)]??={}
  if(q.at<(s.observedAt??0))return'stale'
  const before=JSON.stringify(s),accountWindows=q.windows.filter(w=>w.kind==='session'||w.kind==='week')
  if(q.windows.some(w=>!validWindow(w))||!accountWindows.length)return'invalid'
  windowsInto(s,accountWindows,q.at,now,'account')
  for(const w of q.windows.filter(w=>w.kind==='model')){
   if(!w.label?.trim())continue
   const models=s.models??={},key=modelKey(w.label),state=models[key]??={}
   windowsInto(state,[w],q.at,now,'model',w.label)
  }
  if(JSON.stringify(s)!==before){s.revision=(s.revision??0)+1;this.save(next);this.state=next}
  return'applied'
 }
 observeAccountStop(identity:HealthIdentity,stop:{at:number;attemptId:string;resetAt:number|null;scope:'account'|'model'|'unknown';model?:string}):'applied'|'stale'|'unscoped'{
  if(!identityOK(identity)||!stop.attemptId||!Number.isFinite(stop.at)||(stop.resetAt!==null&&!Number.isFinite(stop.resetAt))||stop.scope==='unknown'||stop.scope==='model'&&!stop.model?.trim())return'unscoped'
  const next=structuredClone(this.state),account=next.accounts[keyOf(identity)]??={}
  const models=stop.scope==='model'?(account.models??={}):undefined
  const s=models?(models[modelKey(stop.model!)]??={}):account
  if(stop.at<=(s.stopAt??0)||stop.at<(s.observedAt??0))return'stale'
  s.stopAt=stop.at;s.block={since:stop.at,resetAt:stop.resetAt,source:'transcript',scope:stop.scope,...(stop.model?{model:stop.model}:{})}
  account.revision=(account.revision??0)+1;this.save(next);this.state=next;return'applied'
 }
 /** Additional private binding metadata in this same file, not another health/scheduler owner. */
 bindSession(attemptRef:string,binding:ProviderBinding):void{
  if(!attemptRef||attemptRef.length>256||!bindingOK(binding))throw new Error('Invalid provider attempt binding') // i18n-ignore: internal invariant
  const old=this.bindingFor(attemptRef)
  if(old){if(old.tool!==binding.tool||old.accountKey!==binding.accountKey||old.machine!==binding.machine||old.generation!==binding.generation)throw new Error('Provider attempt cannot be rebound');return} // i18n-ignore: internal invariant
  const next=structuredClone(this.state);Object.defineProperty(next.bindings,attemptRef,{value:{tool:binding.tool,accountKey:binding.accountKey,machine:binding.machine,generation:binding.generation},enumerable:true,writable:true,configurable:true})
  this.save(next);this.state=next
 }
 bindingFor(attemptRef:string):ProviderBinding|undefined{const b=Object.hasOwn(this.state.bindings,attemptRef)?this.state.bindings[attemptRef]:undefined;return b?{...b}:undefined}
 retryAt(now=Date.now()){return now+60_000}
}
