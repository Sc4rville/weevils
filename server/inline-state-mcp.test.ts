import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {expect,it} from 'vitest'
const script=path.join(import.meta.dirname,'inline-state-mcp.mjs')
it('serves only the fixed fresh state file and rejects send, path substitution and mutation arguments',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-mcp-')),file=path.join(dir,'state.json'),now=Date.now()
 const state={v:1,observedAt:now,expiresAt:now+5000,main:{working:true},recent:[]}
 fs.writeFileSync(file,JSON.stringify(state))
 const questions=[{id:1,method:'initialize',params:{protocolVersion:'2024-11-05'}},{id:2,method:'tools/list'},{id:3,method:'tools/call',params:{name:'read_state',arguments:{}}},{id:4,method:'tools/call',params:{name:'send',arguments:{text:'never send'}}},{id:5,method:'tools/call',params:{name:'read_state',arguments:{path:'/other/file'}}}]
 const result=spawnSync(process.execPath,[script,file],{input:questions.map(q=>JSON.stringify({...q,jsonrpc:'2.0'})).join('\n')+'\n',encoding:'utf8'})
 expect(result.status).toBe(0)
 const replies=result.stdout.trim().split('\n').map(l=>JSON.parse(l))
 expect(replies[1].result.tools.map((t:{name:string})=>t.name)).toEqual(['read_state'])
 expect(JSON.parse(replies[2].result.content[0].text)).toEqual({fresh:true,state})
 expect(replies[3].error).toBeTruthy();expect(replies[4].error).toBeTruthy()
 expect(JSON.parse(fs.readFileSync(file,'utf8'))).toEqual(state)
})
it('does not present expired data as current',()=>{
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'inline-mcp-stale-')),'state.json')
 fs.writeFileSync(file,JSON.stringify({v:1,observedAt:1,expiresAt:2,main:{working:true},recent:[]}))
 const result=spawnSync(process.execPath,[script,file],{input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'read_state',arguments:{}}})+'\n',encoding:'utf8'})
 const reply=JSON.parse(result.stdout);expect(reply.result.isError).toBe(true);expect(JSON.parse(reply.result.content[0].text).fresh).toBe(false)
})
