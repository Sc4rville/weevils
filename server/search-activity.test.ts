import {expect,it} from 'vitest'
import {searchQueries,currentSearch} from './search-activity.ts'
it('accepts literal search evidence, never interpolations, prose or arbitrary tool arguments',()=>{
 expect(searchQueries('functions.exec','await tools.web__run({search_query:[{q:"one"},{q:"two"}]})')).toEqual(['one','two'])
 expect(searchQueries('functions.exec','await tools.web__run({search_query:[{q:`secret ${value}`}]})')).toEqual([])
 expect(searchQueries('functions.exec','await tools.web__run({search_query:[{q:"prefix" + value}]})')).toEqual([])
 expect(searchQueries('functions.exec','const q="private"; await tools.web__run({search_query:[{q:q}]})')).toEqual([])
 expect(searchQueries('functions.exec','if (false) await tools.web__run({search_query:[{q:"never executed"}]})')).toEqual([])
 expect(searchQueries('functions.exec','const work = () => tools.web__run({search_query:[{q:"deferred"}]})')).toEqual([])
 expect(searchQueries('exec_command',{cmd:'echo search_query=private'})).toEqual([])
 expect(searchQueries('WebSearch',{query:'https://example.com/#k=private token=value'})).toEqual(['https://example.com/#k=[redacted] token=[redacted]'])
})
it('gates stale recorded searches on both runtime and transcript state',()=>{
 const t={id:'s',tool:'codex' as const,phase:'working',searches:[{sourceThreadId:'s',engine:'codex' as const,callId:'c',queries:['topic'],at:1}]}
 expect(currentSearch(t,true)?.callId).toBe('c')
 expect(currentSearch(t,false)).toBeUndefined()
 expect(currentSearch({...t,phase:'idle'},true)).toBeUndefined()
})
