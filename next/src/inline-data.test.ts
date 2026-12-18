import {expect,it} from 'vitest'
import {inlineAnswerId,inlineThread,inlineStreaming} from './inline-data.ts'
import type {Message,SideTalkView} from '../../shared/api.ts'
it('keeps exact original question ids and local durable reply anchors in the displayed group order',()=>{
 const main:Message[]=[{id:'root-user-key',role:'user',text:'  what is a queue  ',at:1},{id:'main-answer',role:'assistant',text:'Main finished first.',at:3}]
 const group:SideTalkView={id:'group',inline:{root:'root-user-key'},at:1,open:true,turns:[{who:'you',key:'root-user-key',text:main[0].text,at:1},{who:'you',key:'followup-user-key',text:'why is that',at:2},{who:'boss',operation:'answer-operation',text:'A useful explanation.',at:4}],inlineOperations:[{id:'answer-operation',state:'completed',requests:[{key:'root-user-key',text:main[0].text,origin:'device',author:'user'}],attempts:[]},{id:'followup-operation',state:'pending',requests:[{key:'followup-user-key',text:'why is that',origin:'device',author:'user'}],attempts:[]}]}
 const visible=inlineThread(main,[group])
 expect(visible.map(m=>m.id)).toEqual(['root-user-key',inlineAnswerId('answer-operation'),'followup-user-key','main-answer'])
 expect(visible[0].text).toBe('  what is a queue  ')
 expect(visible[2]).toMatchObject({role:'user',text:'why is that',at:2})
 expect(visible.filter(m=>m.id==='root-user-key')).toHaveLength(1)
 expect(main).toHaveLength(2)
})

it('never streams a finished or interrupted source beside its preserved partial',()=>{
 for(const state of ['quota','uncertain','revoked','completed'] as const)expect(inlineStreaming({id:'op',state:'pending',requests:[],attempts:[{id:'source',engine:'claude',state,partial:'preserved words'}]})).toBe(false)
 for(const state of ['prepared','launching','started'] as const)expect(inlineStreaming({id:'op',state:'running',requests:[],attempts:[{id:'target',engine:'codex',state,partial:''}]})).toBe(true)
})
