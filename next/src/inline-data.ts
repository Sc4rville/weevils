import type { Message, SideTalkView } from '../../shared/api.ts'
/** Local reply anchor, independent of the provider's separately retained native identity. */
export const inlineAnswerId=(operation:string)=>`inline-answer:${operation}`
/** Selection/explanation context follows the visible grouping. This never writes a provider transcript. */
export function inlineThread(messages:readonly Message[],talks:readonly SideTalkView[]):Message[]{
 const groups=new Map(talks.filter(t=>t.inline).map(t=>[t.inline!.root,t]))
 return messages.flatMap(m=>{
  const talk=groups.get(m.id)
  if(!talk)return[m]
  const out:Message[]=[m]
  for(const op of talk.inlineOperations??[]){
   for(const q of op.requests)if(q.key!==m.id)out.push({id:q.key,role:'user',text:q.text,at:talk.turns.find(t=>t.key===q.key)?.at??m.at})
   const answer=talk.turns.find(t=>t.operation===op.id&&t.who==='boss')
   if(answer)out.push({id:inlineAnswerId(op.id),role:'assistant',text:answer.text,at:answer.at,...(answer.kind?{stopped:true}:{})})
  }
  return out
 })
}
