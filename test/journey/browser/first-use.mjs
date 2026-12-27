// Inputs are from a disposable host. Return only measured values, known
// checkpoint names and validated short reviews to the page.
import {textSafe} from './rubric.mjs'

const both=list=>list.includes(false)?false:list.length&&list.every(v=>v===true)?true:null
const flag=v=>typeof v==='boolean'?v:null
const review=r=>textSafe(r?.why)&&flag(r.clear)!==null?{clear:r.clear,why:r.why}:{clear:null}
const tools=['claude','codex']
const devices=['phone','desktop']
export const firstFrames={
  trust:['hero','install','explained','beforeai','afterclaude','aftercodex'],
  mockup:['hero','voice','mockup','herotablet','voicetablet','mockuptablet']
}
export const galleries={
  newcomer:{phone:firstFrames.trust,desktop:firstFrames.trust},
  designer:{phone:['hero','voice','mockup'],desktop:['herotablet','voicetablet','mockuptablet','hero','voice','mockup']}
}
const known=['packages','install','tools','download','preferences','build','background','settings','prepare','service','start','open','link','brew','apple','password','sudo']
export function trustResult(raw,site,reader,has){
  const prompts=Array.isArray(raw.prompts)?raw.prompts.map(k=>known.includes(k)?k:'unknown'):[]
  const order=Object.keys(raw.taps??{}).filter(k=>tools.includes(k))
  const consent=[]
  const chosen=new Set()
  for(const name of ['beforeai',...order.map(t=>'after'+t)]){
    if(name!=='beforeai')chosen.add(name.slice(5))
    const step=raw.stages?.[name]
    for(const t of tools){
      const on=chosen.has(t)
      for(const field of ['accepted','ready']){
        const value=flag(step?.[t]?.[field])
        consent.push(value===null?null:value===on)
      }
      for(const v of devices){
        const row=step?.[v]?.[t]
        if(!has(v,name)||!row){consent.push(null);continue}
        // A saved login may be reused after the click. No second login is required.
        if(!on)consent.push(flag(row.choice),row.connected===false?true:row.connected===true?false:null)
      }
    }
  }
  for(const t of tools)consent.push(flag(raw.taps?.[t]))
  const accepted=both(consent)
  const reviews=Object.fromEntries(['install','explained',...tools].map(k=>[k,review(reader[k])]))
  const complete=devices.every(v=>firstFrames.trust.every(k=>has(v,k)))
  const folded=[390,1440].every(w=>site[w]?.fold===true)
  const knownFlow=prompts.includes('open')&&prompts.includes('link')&&!prompts.includes('unknown')
  const unclear=prompts.some(k=>['settings','prepare','service','apple','sudo'].includes(k))
  const ok=both([accepted,unclear?false:complete&&knownFlow?true:null,...Object.values(reviews).map(v=>v.clear)])
  return {ok,accepted,prompts,order,folded,reviews}
}
const size=n=>Number.isSafeInteger(n)&&n>0&&n<=2500
function geometry(row,width,pair){
  if(!row||!size(row.width)||!size(row.height)||![row.offset,row.viewport,row.overlap].every(Number.isSafeInteger)||
     row.overlap<0||flag(row.clipped)===null||flag(row.fit)===null)return {ok:null}
  const {offset,viewport,overlap,clipped,fit}=row
  // The wide handoff scene has two phones. Don't center either over its peer.
  const top=size(row.top)?row.top:null
  const centred=pair&&width===1440||Math.abs(offset)<=2
  const sized=row.width>=200&&row.width<=width&&fit&&!clipped
  return {ok:centred&&sized&&overlap===0,width:row.width,height:row.height,top,offset,viewport,overlap,fit,clipped}
}
export function mockupResult(site,designer,has){
  const widths=[]
  for(const [w,key] of [[390,'small'],[768,'medium'],[1440,'large']]){
    const view=w===390?'phone':'desktop'
    const image=k=>has(view,k+(w===768?'tablet':''))
    const check=k=>geometry(image(k)&&site[w]?.[k],w,k==='voice')
    const voice=check('voice'),mockup=check('mockup')
    const design=review(designer[key])
    const ok=both([image('hero')?true:null,voice.ok,mockup.ok,design.clear])
    widths.push({w,voice,mockup,design,ok})
  }
  return {ok:both(widths.map(row=>row.ok)),widths}
}
