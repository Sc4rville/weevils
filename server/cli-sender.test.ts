import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { TEST_LOCAL_TOKEN } from '../test/local-token.ts'
import { execFile } from 'node:child_process'
import { afterAll,beforeAll,expect,it } from 'vitest'
import { trustedFrom,trustedSource } from './http.ts'
import { threadAuthor,signAs,parseSigned } from './authors.ts'
const sources:Record<string,{tool:string;cwd:string}>={
 'project-codex':{tool:'codex',cwd:'/project'},'project-claude':{tool:'claude',cwd:'/project'},
 'boss-codex':{tool:'codex',cwd:'/orchestrator'},'boss-claude':{tool:'claude',cwd:'/orchestrator'},
}
let port=0
const seen:{body:any;author:string|undefined;signed:string}[]=[]
const tokens:(string|undefined)[]=[]
const server=http.createServer((req,res)=>{
 tokens.push(req.headers['x-weevils-local'] as string|undefined)
 if(req.method==='GET'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({sessions:[{id:'target'}]}));return}
 let data='';req.on('data',chunk=>data+=chunk).on('end',()=>{
  const body=JSON.parse(data)
  if(req.url==='/api/run'){seen.push({body,author:undefined,signed:''});res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({code:2,out:'gone\n',machine:'kusaila',text:'gone\n[exit 2 on kusaila]'}));return}
  if(body.machineId==='refuse-me'){res.writeHead(404,{'content-type':'application/json'}).end(JSON.stringify({error:'unknown machine: refuse-me. Nothing was started.'}));return}
  const author=trustedFrom(req,body,id=>threadAuthor(id,id=>sources[id],'boss-codex','/orchestrator'))
  seen.push({body,author,signed:author?signAs(author,body.text,trustedSource(req,body,id=>threadAuthor(id,id=>sources[id],'boss-codex','/orchestrator'))):body.text})
  res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({id:'target'}))
 })
})
beforeAll(async()=>{
 const dir=path.join(process.env.HOME!,'.local','share','weevils');fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,'local-token'),`X-Weevils-Local: ${TEST_LOCAL_TOKEN}\n`,{mode:0o600})
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));port=(server.address() as {port:number}).port})
afterAll(()=>server.close())
const cli=(args:string[],env:Record<string,string>)=>new Promise<void>((resolve,reject)=>execFile('bash',[path.join(import.meta.dirname,'weevils-cli'),...args],{env:{PATH:process.env.PATH,HOME:process.env.HOME,WEEVILS_LANG:'en',WEEVILS_PORT:String(port),...env}},error=>error?reject(error):resolve()))
it('resolves real CLI send/new provenance for either tool without attributing project agents to weevboss',async()=>{
 for(const [source,author] of [['project-codex','codex'],['project-claude','claude'],['boss-codex','weevboss'],['boss-claude','weevboss']] as const){
  await cli(['send','target','A useful brief'],{[source.includes('claude')?'CLAUDE_SESSION_ID':'CODEX_THREAD_ID']:source})
  expect(seen.at(-1)?.body).toMatchObject({from:'agent',sourceThread:source})
  expect(parseSigned(seen.at(-1)!.signed)).toEqual({author,sourceThreadId:source,text:'A useful brief'})
 }
 await cli(['new','project','A new brief','codex'],{CODEX_SESSION_ID:'project-codex'})
 expect(seen.at(-1)?.author).toBe('codex')
 await cli(['send','target','Inherited boss claim'],{CODEX_THREAD_ID:'project-codex',WEEVILS_FROM:'weevboss'})
 expect(seen.at(-1)?.author).toBe('codex')
 expect(seen.at(-1)?.body.from).toBe('agent')
 await cli(['send','target','Unknown origin'],{})
 expect(seen.at(-1)?.author).toBe('agent')
 await cli(['send','target','Explicit legacy author'],{WEEVILS_FROM:'weevils'})
 expect(seen.at(-1)?.author).toBe('weevboss')
})

it('sends the machine\'s local token from its file, never on its command line', () => {
 expect(tokens.length).toBeGreaterThan(0)
 expect(tokens.every((t) => t === TEST_LOCAL_TOKEN)).toBe(true)
 expect(fs.readFileSync(path.join(import.meta.dirname, 'weevils-cli'), 'utf8')).toMatch(/curl -H "@\$local_token"/)
})

it('carries the short line the thread shows (--say) for send, new and do, wherever it is placed',async()=>{
 await cli(['send','target','A long brief for the agent','--say','Merge the new themes'],{})
 expect(seen.at(-1)?.body).toMatchObject({text:'A long brief for the agent',say:'Merge the new themes'})
 await cli(['new','--say=Fix the login page','project','Full brief','codex'],{})
 expect(seen.at(-1)?.body).toMatchObject({projectId:'project',tool:'codex',text:'Full brief',say:'Fix the login page'})
 await cli(['do','Install the tool'],{})
 expect(seen.at(-1)?.body).toMatchObject({text:'Install the tool',say:''})
})

it('carries --on <machine> for new and do, and says the server\'s refusal instead of failing silently', async () => {
 await cli(['new','divers','A brief','--on','kusaila'],{})
 expect(seen.at(-1)?.body).toMatchObject({projectId:'divers',text:'A brief',machineId:'kusaila'})
 await cli(['do','--on=kusaila','Install the tool','codex'],{})
 expect(seen.at(-1)?.body).toMatchObject({projectId:'',tool:'codex',text:'Install the tool',machineId:'kusaila'})
 await cli(['new','divers','No machine named'],{})
 expect(seen.at(-1)?.body.machineId).toBeUndefined()
 const err=await new Promise<{code:number|null;stderr:string}>((resolve)=>execFile('bash',[path.join(import.meta.dirname,'weevils-cli'),'new','divers','A brief','--on','refuse-me'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,WEEVILS_LANG:'en',WEEVILS_PORT:String(port)}},(e,_out,stderr)=>resolve({code:e?(e as any).code:0,stderr})))
 expect(err.code).toBe(1)
 expect(err.stderr).toContain('unknown machine: refuse-me')
})

it('weevils run --on sends the command to the server, prints its output and exits with its code', async () => {
 const r=await new Promise<{code:number|null;stdout:string}>((resolve)=>execFile('bash',[path.join(import.meta.dirname,'weevils-cli'),'run','--on','kusaila','--wait','5','--','ls','~/Downloads'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,WEEVILS_LANG:'en',WEEVILS_PORT:String(port)}},(e,stdout)=>resolve({code:e?(e as any).code:0,stdout})))
 expect(seen.at(-1)?.body).toEqual({cmd:'ls ~/Downloads',machine:'kusaila',wait:'5'})
 expect(r.stdout).toBe('gone\n[exit 2 on kusaila]\n')
 expect(r.code).toBe(2)
})

it('keeps the actual runtime author and source when safe resumption is requested', async () => {
 await cli(['send','target','Continue authorized work','--safe-resume'],{CODEX_THREAD_ID:'project-codex',WEEVILS_FROM:'weevboss'})
 expect(seen.at(-1)?.body).toMatchObject({safeResume:true,sourceThread:'project-codex',from:'agent'})
 expect(parseSigned(seen.at(-1)!.signed)).toEqual({author:'codex',sourceThreadId:'project-codex',text:'Continue authorized work'})
})

it('tells what a finished session still asks (settled, a plain sentence, its own words) without sending it a message', async () => {
 await cli(['question','target','settled'],{})
 expect(seen.at(-1)?.body).toEqual({settled:true})
 await cli(['question','target','Make a new access code?'],{})
 expect(seen.at(-1)?.body).toEqual({text:'Make a new access code?'})
 await cli(['question','target','reset'],{})
 expect(seen.at(-1)?.body).toEqual({reset:true})
 await expect(cli(['question','target'],{})).rejects.toBeTruthy()
})

it('« --help » after post or show prints the usage and posts nothing', async () => {
 const before=seen.length
 await expect(cli(['post','--help'],{})).rejects.toBeTruthy()
 await expect(cli(['show','--help'],{})).rejects.toBeTruthy()
 await expect(cli(['post','A real word','-h'],{})).rejects.toBeTruthy()
 expect(seen.length).toBe(before)
})

it('publishes the person\'s decisions from a file, as written, and refuses a missing file or « --help » without posting', async () => {
 const file=path.join(process.env.HOME!,'decisions.json')
 const body={decisions:[{id:'ad-factory',question:'Resume the ad factory?',choices:[{label:'Yes, resume',brief:'resume it'},{label:'Keep it stopped'}]}]}
 fs.writeFileSync(file,JSON.stringify(body))
 await cli(['decisions',file],{})
 expect(seen.at(-1)?.body).toEqual(body)
 const before=seen.length
 await expect(cli(['decisions',path.join(process.env.HOME!,'nowhere.json')],{})).rejects.toBeTruthy()
 await expect(cli(['decisions','--help'],{})).rejects.toBeTruthy()
 expect(seen.length).toBe(before)
})
