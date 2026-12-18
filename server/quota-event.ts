// Structured evidence from the owned provider event, never current account state or quoted error prose.
// https://code.claude.com/docs/en/agent-sdk/typescript#sdkratelimitevent
export interface QuotaEventScope {scope:'account'|'model';model?:string;resetAt:number|null}
export interface ClaudeQuotaEvent {id:string;sessionId:string;inputAt:number;at:number;resultId?:string;rateLimitType?:string;errorCode?:string;resetsAt?:number}
const idOK=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=256
function claudeScope(info:{rateLimitType?:unknown;errorCode?:unknown;resetsAt?:unknown}):QuotaEventScope|null{
 const resetAt=typeof info.resetsAt==='number'&&Number.isSafeInteger(info.resetsAt)&&info.resetsAt>=0&&Number.isSafeInteger(info.resetsAt*1000)?info.resetsAt*1000:null
 if(info.rateLimitType==='seven_day_opus'||info.rateLimitType==='seven_day_sonnet')return{scope:'model',model:info.rateLimitType==='seven_day_opus'?'opus':'sonnet',resetAt}
 if(info.rateLimitType==='five_hour'||info.rateLimitType==='seven_day'||info.errorCode==='credits_required'&&info.rateLimitType===undefined)return{scope:'account',resetAt}
 return null
}
export function captureClaudeQuotaEvent(event:any,sessionId:string,inputAt:number,at:number):ClaudeQuotaEvent|null{
 const info=event?.rate_limit_info
 if(!Number.isFinite(inputAt)||inputAt<=0||!Number.isFinite(at)||at<inputAt||event?.type!=='rate_limit_event'||event.session_id!==sessionId||!idOK(event.uuid)||info?.status!=='rejected'||!claudeScope(info))return null
 return{id:event.uuid,sessionId,inputAt,at,...(typeof info.rateLimitType==='string'?{rateLimitType:info.rateLimitType}:{}),...(info.errorCode==='credits_required'?{errorCode:info.errorCode}:{}),...(typeof info.resetsAt==='number'&&Number.isFinite(info.resetsAt)?{resetsAt:info.resetsAt}:{})}
}
export function confirmedClaudeQuotaScope(event:ClaudeQuotaEvent|undefined,sessionId:string,inputAt:number,resultAt:number):QuotaEventScope|null{
 if(!event||event.sessionId!==sessionId||!idOK(event.id)||!idOK(event.resultId)||!Number.isFinite(event.at)||!Number.isFinite(event.inputAt)||event.inputAt<=0||event.inputAt>inputAt+5000||event.at<inputAt||event.at<event.inputAt||event.at>resultAt)return null
 return claudeScope(event)
}
export function codexQuotaScope(code:unknown):QuotaEventScope|null{
 return typeof code==='string'&&['usagelimitexceeded','usagelimitreached'].includes(code.replace(/_/g,'').toLowerCase())?{scope:'account',resetAt:null}:null
}
