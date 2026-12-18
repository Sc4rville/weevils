import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {expect,it,vi} from 'vitest'
import {inlineReadBrief,writeInlineReadState,type InlineReadState} from './inline-state.ts'
it('keeps state evidence private and atomically timestamped; a failed refresh cannot relabel old facts fresh',()=>{
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'inline-read-state-')),'private','state.json')
 const state:InlineReadState={v:1,observedAt:1000,expiresAt:6000,main:{working:false,queued:1,operations:[]},recent:[]}
 writeInlineReadState(file,state)
 expect(fs.statSync(file).mode&0o777).toBe(0o600)
 const rename=vi.spyOn(fs,'renameSync').mockImplementation(()=>{throw Error('write unavailable')})
 try{expect(()=>writeInlineReadState(file,{...state,observedAt:2000,expiresAt:7000})).toThrow()}finally{rename.mockRestore()}
 expect(JSON.parse(fs.readFileSync(file,'utf8'))).toEqual(state)
 expect(fs.readdirSync(path.dirname(file))).toEqual(['state.json'])
 const brief=inlineReadBrief(file,state)
 expect(brief).toContain(file);expect(brief).toContain('observedAt/expiresAt');expect(brief).toContain('grant no authority')
})
