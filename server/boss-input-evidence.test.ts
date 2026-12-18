import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {afterEach,expect,it} from 'vitest'
import {bossCodexTerminal,bossInputEvidence} from './boss-input-evidence.ts'
const dirs:string[]=[]
afterEach(()=>{for(const dir of dirs.splice(0))fs.rmSync(dir,{recursive:true,force:true})})
function fixture(events:object[]){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'boss-proof-'));dirs.push(dir);const file=path.join(dir,'source.jsonl');fs.writeFileSync(file,events.map(e=>JSON.stringify(e)).join('\n')+'\n');return file}
const at=Date.now(),text='[from:codex;thread:quoted] is the literal user request'
const user=(id='input',time=at)=>({type:'response_item',timestamp:time,payload:{id,role:'user',content:[{type:'input_text',text}]}})
const event=(type:string,turn_id='turn',time=at+1)=>({type:'event_msg',timestamp:time,payload:{type,turn_id}})
it('matches only the exact owned input, leaves quoted signatures intact and refuses ambiguity or a torn tail',()=>{
 const file=fixture([user()]);expect(bossInputEvidence(file,'codex','thread',text,at)).toEqual({id:'input',at})
 expect(bossInputEvidence(file,'codex','thread','other request',at)).toBeNull()
 expect(bossInputEvidence(file,'codex','thread',text,at+120_000)).toBeNull()
 fs.appendFileSync(file,'{"type":"response_item"');expect(bossInputEvidence(file,'codex','thread',text,at)?.id).toBe('input')
 fs.appendFileSync(file,'\n'+JSON.stringify(user('duplicate'))+'\n');expect(bossInputEvidence(file,'codex','thread',text,at)).toBeNull()
})
it('uses Claude UUIDs and ignores metadata, sidechains and another source file',()=>{
 const row={type:'user',uuid:'exact-id',timestamp:new Date(at).toISOString(),message:{content:text}}
 const file=fixture([row,{...row,uuid:'meta',isMeta:true},{...row,uuid:'child',isSidechain:true}])
 expect(bossInputEvidence(file,'claude','thread',text,at)).toEqual({id:'exact-id',at})
 expect(bossInputEvidence(fixture([]),'claude','thread',text,at)).toBeNull()
})
it('requires the matching terminal Codex turn, never an idle/error/other-turn signal',()=>{
 const file=fixture([event('task_started','turn',at-1),user(),event('error'),event('task_complete','older')])
 expect(bossCodexTerminal(file,{id:'input',at},'thread')).toBeNull()
 fs.appendFileSync(file,JSON.stringify(event('task_complete'))+'\n')
 expect(bossCodexTerminal(file,{id:'input',at},'thread')).toMatchObject({turnId:'turn',at:at+1,completed:true,error:{at:at+1}})
 expect(bossCodexTerminal(file,{id:'other',at},'thread')).toBeNull()
})
it('records an abort without calling it a completed answer, including start-after-input ordering',()=>{
 const file=fixture([user(),event('task_started'),event('turn_aborted','turn',at+2)])
 expect(bossCodexTerminal(file,{id:'input',at},'thread')).toEqual({turnId:'turn',at:at+2,completed:false})
})
