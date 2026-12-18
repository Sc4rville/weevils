import { expect, it } from 'vitest'
import { profileEvents, profileSummary, recordedEvents } from './boss-profile.ts'
it('separates first recorded text, completion and paired tool time without retaining private text',()=>{
 const rows=profileEvents('codex',[{at:1000,kind:'input',text:'List my projects'},{at:2000,kind:'call',call:'a'},{at:2300,kind:'result',call:'a'},{at:4000,kind:'text'},{at:9000,kind:'final'},{at:10000,kind:'end'}])
 expect(rows).toEqual([{provider:'codex',complexity:'ordinary',firstRecordedTextMs:3000,lastRecordedTextMs:8000,completionMs:9000,toolMs:300,calls:1}])
 const ordinary=profileSummary(rows).find(s=>s.provider==='codex'&&s.complexity==='ordinary')!
 expect(ordinary.firstRecordedTextMs).toEqual({n:1,p50:3000,p95:3000})
 expect(profileSummary(rows).find(s=>s.provider==='claude')?.n).toBe(0)
})
it('does not count tool outputs, metadata, compacted history or API failures as assistant answers',()=>{
 const stamp='2026-12-01T10:00:00Z'
 const raw=[{type:'user',timestamp:stamp,uuid:'u',message:{content:'Hello'}},{type:'user',timestamp:stamp,message:{content:[{type:'tool_result',tool_use_id:'t',content:'output'}]}},{type:'assistant',timestamp:stamp,isApiErrorMessage:true,message:{content:[{type:'text',text:'Error'}]}},{type:'assistant',timestamp:stamp,message:{content:[{type:'text',text:'A real answer'}]}}].map(x=>JSON.stringify(x)).join('\n')
 expect(recordedEvents('claude',raw).map(e=>e.kind)).toEqual(['input','result','text'])
 expect(profileEvents('claude',recordedEvents('claude',raw))[0].completionMs).toBeUndefined()
})
it('counts native user message items once even when a legacy user event is also recorded',()=>{
 const timestamp='2026-12-01T10:00:00Z'
 const raw=[{type:'event_msg',timestamp,payload:{type:'user_message',message:'Hi'}},{type:'response_item',timestamp,payload:{type:'message',role:'user',content:[{type:'input_text',text:'Hi'}]}},{type:'response_item',timestamp,payload:{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text:'Hello'}]}}].map(x=>JSON.stringify(x)).join('\n')
 expect(recordedEvents('codex',raw).map(e=>e.kind)).toEqual(['input','final'])
})
