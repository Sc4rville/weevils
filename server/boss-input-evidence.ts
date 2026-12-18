// Read only the owner's exact provider file. Text checks integrity; the durable dispatch record supplies authorship.
import fs from 'node:fs'
export function bossInputEvidence(file:string,tool:'claude'|'codex',threadId:string,expected:string,since:number):{id:string;at:number}|null{
 const found=new Map<string,{id:string;at:number}>()
 let raw:string
 try{raw=fs.readFileSync(file,'utf8')}catch{return null}
 for(const line of raw.split('\n')){
  if(!line.includes('"user"'))continue
  try{
   const event=JSON.parse(line),payload=tool==='claude'?event.message:event.payload
   if(tool==='claude'?event.type!=='user'||event.isMeta||event.isSidechain:event.type!=='response_item'||payload?.role!=='user')continue
   const at=typeof event.timestamp==='number'?event.timestamp:Date.parse(event.timestamp)
   if(!Number.isFinite(at)||at<since-60_000)continue
   const content=payload?.content,text=typeof content==='string'?content:Array.isArray(content)?content.filter((p:any)=>typeof p.text==='string').map((p:any)=>p.text).join('\n'):''
   if(text.trim()!==expected.trim())continue
   const id=tool==='claude'?event.uuid:payload.id??`${threadId}-${at}`
   if(typeof id==='string'&&id)found.set(id,{id,at})
  }catch{ /* A torn tail cannot prove input. */ }
 }
 return found.size===1?[...found.values()][0]:null
}

/** Terminal evidence for a terminal-hosted Codex turn. An idle pane or an error line alone proves no close. */
export function bossCodexTerminal(file:string,input:{id:string;at:number},threadId:string):{turnId:string;at:number;completed:boolean;error?:{at:number;code?:unknown;message:string}}|null{
 let current:string|undefined,target:string|undefined,seen=false,result:{turnId:string;at:number;completed:boolean;error?:{at:number;code?:unknown;message:string}}|null=null
 let raw:string,error:{at:number;code?:unknown;message:string}|undefined,nextInput=false
 try{raw=fs.readFileSync(file,'utf8')}catch{return null}
 for(const line of raw.split('\n'))try{
  const event=JSON.parse(line),p=event.payload,at=typeof event.timestamp==='number'?event.timestamp:Date.parse(event.timestamp)
  if(event.type==='event_msg'&&p?.type==='task_started'){
   current=p.turn_id
   if(seen&&!target&&at>=input.at)target=current
  }
  if(event.type==='response_item'&&p?.role==='user'){if((p.id??`${threadId}-${at}`)===input.id){seen=true;target=current}else if(seen)nextInput=true}
  if(seen&&!nextInput&&target&&event.type==='event_msg'&&p?.type==='error'&&(p.turn_id===target||!p.turn_id&&current===target)&&Number.isFinite(at)&&at>=input.at)error={at,code:p.codex_error_info??p.kind,message:String(p.message??'')}
  if(seen&&target&&event.type==='event_msg'&&p?.turn_id===target&&['task_complete','turn_aborted'].includes(p.type)&&Number.isFinite(at)&&at>=input.at)result={turnId:target,at,completed:p.type==='task_complete',...(error?{error}:{})}
 }catch{ /* Torn provider output stays incomplete. */ }
 return result
}
