import {expect,it} from 'vitest'
import {captureClaudeQuotaEvent,confirmedClaudeQuotaScope,codexQuotaScope} from './quota-event.ts'
const at=Date.now(),sessionId='owned',inputAt=at-100
const event=(info:any)=>({type:'rate_limit_event',session_id:sessionId,uuid:'quota-id',rate_limit_info:info})
it.each(['five_hour','seven_day'])('recognizes the exact rejected Claude %s account event and reset',rateLimitType=>{
 const proof=captureClaudeQuotaEvent(event({status:'rejected',rateLimitType,resetsAt:Math.floor(at/1000)+3600}),sessionId,inputAt,at)!
 expect(confirmedClaudeQuotaScope({...proof,resultId:'result-id'},sessionId,inputAt+1,at+1)).toMatchObject({scope:'account',resetAt:(Math.floor(at/1000)+3600)*1000})
})
it('recognizes credits-required included-usage exhaustion without exposing payment metadata',()=>{
 const proof=captureClaudeQuotaEvent(event({status:'rejected',errorCode:'credits_required',hasChargeableSavedPaymentMethod:true,PRIVATE_SENTINEL:'secret'}),sessionId,inputAt,at)!
 expect(confirmedClaudeQuotaScope({...proof,resultId:'result-id'},sessionId,inputAt+1,at+1)?.scope).toBe('account')
 expect(JSON.stringify(proof)).not.toContain('Payment');expect(JSON.stringify(proof)).not.toContain('PRIVATE_SENTINEL')
})
it.each(['allowed','allowed_warning','unknown','rejected'])('does not promote Claude status %s without explicit account evidence',status=>{
 expect(captureClaudeQuotaEvent(event({status}),sessionId,inputAt,at)).toBeNull()
})
it('retains model scope, rejects unrelated session/input/result evidence and never infers overage',()=>{
 const proof=captureClaudeQuotaEvent(event({status:'rejected',rateLimitType:'seven_day_opus'}),sessionId,inputAt,at)!
 expect(confirmedClaudeQuotaScope({...proof,resultId:'result-id'},sessionId,inputAt+1,at+1)).toMatchObject({scope:'model',model:'opus'})
 expect(confirmedClaudeQuotaScope(proof,sessionId,inputAt+1,at+1)).toBeNull()
 expect(confirmedClaudeQuotaScope({...proof,resultId:'result-id'},'another',inputAt+1,at+1)).toBeNull()
 expect(confirmedClaudeQuotaScope({...proof,resultId:'result-id'},sessionId,at+1,at+2)).toBeNull()
 expect(captureClaudeQuotaEvent(event({status:'rejected',rateLimitType:'overage',errorCode:'credits_required'}),sessionId,inputAt,at)).toBeNull()
 expect(captureClaudeQuotaEvent(event({status:'rejected',rateLimitType:'five_hour'}),sessionId,0,at)).toBeNull()
})
it('accepts only explicit structured Codex usage-limit codes, not generic throttling or quoted prose',()=>{
 for(const code of ['usageLimitExceeded','usage_limit_reached'])expect(codexQuotaScope(code)?.scope).toBe('account')
 for(const code of ['rateLimitExceeded','Usage limit reached','weekly limit',{usageLimitExceeded:true},null])expect(codexQuotaScope(code)).toBeNull()
})
