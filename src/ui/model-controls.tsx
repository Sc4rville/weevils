import { useEffect, useRef, useState } from 'react'
import type { Tool } from '../../shared/api'
import { ENGINE_NAME } from '../../shared/engines'
import type { ModelControls, ModelSelection } from '../../shared/model-controls'
import { api } from '../api'
import { useApp } from './app-context'
import { bossEngine, bossEngines } from './engine-label'
import { useT } from '../i18n'
import M from '../i18n/model-controls'
import { Shell } from './shell'
import './model-controls.css'

/**
 * Model and effort as two rows of words, in the page flow (never an overlay). A tap is the whole action: the choice
 * goes to the thread's next-turn settings at once and is read back silently. The tapped word shows a pending mark
 * until the readback confirms it; a failed readback puts the confirmed word back and says so in one inline line.
 * Taps made while a change is in flight are kept in order: only the latest one is sent next.
 */
export function ModelPicker({id,onPicked,before}:{id:string;onPicked?:()=>void;before?:React.ReactNode}) {
 const t=useT(M)
 const [data,setData]=useState<ModelControls|null>(null)
 const [pending,setPending]=useState<ModelSelection|null>(null)
 const [error,setError]=useState(''),[loadError,setLoadError]=useState('')
 const [reload,setReload]=useState(0)
 const want=useRef<ModelSelection|null>(null),running=useRef(false),alive=useRef(true)
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
 useEffect(()=>{
  let stale=false;setLoadError('');setError('');setPending(null);setData(null)
  api.modelControls(id).then(d=>{if(!stale)setData(d)}).catch(e=>{if(!stale)setLoadError(e instanceof Error?e.message:t.failed)})
  return ()=>{stale=true}
 },[id,reload,t.failed])
 const flush=async()=>{
  running.current=true
  try{
   while(want.current){
    const sel=want.current;want.current=null
    try{const d=await api.setModelControls(id,sel);if(!alive.current)return;setData(d);if(!want.current)setPending(null)}
    catch(e){if(!alive.current)return;if(!want.current){setPending(null);setError(e instanceof Error?e.message:t.failed)}}
   }
  }finally{running.current=false}
 }
 const pick=(sel:ModelSelection)=>{
  setError('')
  if(!pending&&sel.model===data?.selected.model&&sel.effort===data?.selected.effort&&(sel.reasoningMode??'manual')===(data?.reasoningMode??'manual'))return
  want.current=sel;setPending(sel);onPicked?.()
  if(!running.current)void flush()
 }
 const word=(value:string)=>t[value as 'low']??value
 const shown=pending??data?.selected
 const model=data?.models.find(m=>m.id===shown?.model)
 const adaptive=(pending?.reasoningMode??(pending?'manual':data?.reasoningMode))==='adaptive'
 const chip=(on:boolean,busy:boolean)=>`word${on?' on':''}${busy?' pending':''}`
 return <div className="in model-controls">
  {before}
  {data?.note&&!data.models.length&&<p className="meta mc-note">{data.note}</p>}
  {data&&data.models.length>0&&<>
   <div className="mc-row">
    <div className="words" role="group" aria-label={t.model}>
     {shown?.model&&!model&&<button type="button" className="word on" aria-pressed disabled>{shown.model}</button>}
     {data.models.map(m=>{const on=m.id===shown?.model,busy=on&&pending?.model===m.id&&pending.model!==data.selected.model
      return <button type="button" key={m.id} className={chip(on,busy)} aria-pressed={on} aria-busy={busy||undefined}
       onClick={()=>pick({model:m.id,effort:m.efforts.includes(shown?.effort??'')?shown!.effort!:m.defaultEffort??m.efforts[0]??'',...(data.reasoningMode?{reasoningMode:adaptive?'adaptive':'manual'}:{})})}>{m.label}</button>})}
    </div>
   </div>
   {model&&model.efforts.length>0&&<div className="mc-row">
    <div className="words" role="group" aria-label={t.effort}>
     {id==='__main'&&data.reasoningMode&&<button type="button" className={chip(adaptive,adaptive&&!!pending)} aria-pressed={adaptive} aria-busy={adaptive&&!!pending||undefined}
      onClick={()=>pick({model:model.id,effort:shown?.effort??model.defaultEffort??model.efforts[0],reasoningMode:'adaptive'})}>{t.adaptive}</button>}
     {model.efforts.map(e=>{const on=!adaptive&&e===shown?.effort,busy=on&&!!pending&&(pending.effort!==data.selected.effort||pending.model!==data.selected.model||data.reasoningMode==='adaptive')
      return <button type="button" key={e} className={chip(on,busy)} aria-pressed={on} aria-busy={busy||undefined}
       onClick={()=>pick({model:model.id,effort:e})}>{word(e)}</button>})}
    </div>
   </div>}
   {error&&<p className="meta mc-error" role="alert">{error}</p>}
  </>}
  {loadError&&<><p className="meta mc-error" role="alert">{loadError}</p>
   <button type="button" className="link" onClick={()=>setReload(n=>n+1)}>{t.reload}</button></>}
 </div>
}
/**
 * weevboss's AI, as one more row of words above its models (2026-12-07, replacing the word and its « use ChatGPT » link
 * on the band): only the engines the person connected and that are signed in, any of them; nothing with fewer than two.
 * A tap moves weevboss there from its next turn; its models below follow (the picker reloads on the new engine).
 */
export function BossEnginePicker({engines,on}:{engines:Tool[];on?:Tool}) {
 const t=useT(M)
 const [picked,setPicked]=useState<Tool|null>(null),[error,setError]=useState('')
 // The snapshot says it now: the tap's own mark is forgotten.
 useEffect(()=>{if(picked&&picked===on)setPicked(null)},[picked,on])
 if(engines.length<2)return null
 const shown=picked??on
 const pick=(tool:Tool)=>{
  setError('')
  if(tool===shown)return
  navigator.vibrate?.(6)
  setPicked(tool)
  api.bossEngine(tool).catch(e=>{setPicked(null);setError(e instanceof Error?e.message:t.failed)})
 }
 return <div className="mc-engines">
  <div className="mc-row">
   <div className="words" role="group" aria-label={t.engine}>
    {engines.map(tool=>{const sel=tool===shown,busy=sel&&!!picked&&picked!==on
     return <button type="button" key={tool} className={`word${sel?' on':''}${busy?' pending':''}`} aria-pressed={sel} aria-busy={busy||undefined} onClick={()=>pick(tool)}>{ENGINE_NAME[tool]}</button>})}
   </div>
  </div>
  {error&&<p className="meta mc-error" role="alert">{error}</p>}
 </div>
}

export function ModelControlsPage({id}:{id:string}) {
 const t=useT(M)
 const {snap}=useApp()
 const boss=id==='__main'
 const on=boss?bossEngine({engines:bossEngines(snap),setup:snap.setup,bossEngine:snap.bossEngine}):undefined
 return <Shell slot="agent" kicker="weevils" title={t.title}>
  <ModelPicker key={`${id}:${on??''}`} id={id} before={boss&&<BossEnginePicker engines={bossEngines(snap)} on={on}/>}/>
 </Shell>
}
