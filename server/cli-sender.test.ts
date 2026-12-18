import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { TEST_LOCAL_TOKEN } from '../test/local-token.ts'
import { execFile } from 'node:child_process'
import { afterAll,beforeAll,expect,it,vi } from 'vitest'
// Each test runs the real weevils command (bash, curl, jq) several times: on a loaded machine (the gate, suites side by
// side) that takes longer than vitest's 5 s, with nothing wrong.
vi.setConfig({ testTimeout: 30_000 })
import { trustedFrom,trustedSource } from './http.ts'
import { threadAuthor,signAs,parseSigned } from './authors.ts'
const sources:Record<string,{tool:string;cwd:string}>={
 'project-codex':{tool:'codex',cwd:'/project'},'project-claude':{tool:'claude',cwd:'/project'},
 'boss-codex':{tool:'codex',cwd:'/orchestrator'},'boss-claude':{tool:'claude',cwd:'/orchestrator'},
}
let port=0
const seen:{body:any;author:string|undefined;signed:string}[]=[]
const paths: (string | undefined)[] = []
const tokens:(string|undefined)[]=[]
const server=http.createServer((req,res)=>{
 tokens.push(req.headers['x-weevils-local'] as string|undefined)
 if(req.method==='GET'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({sessions:[{id:'target'}]}));return}
 let data='';req.on('data',chunk=>data+=chunk).on('end',()=>{
  paths.push(req.url)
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

const sh=(args:string[])=>new Promise<{code:number;stdout:string;stderr:string}>((resolve)=>execFile('bash',[path.join(import.meta.dirname,'weevils-cli'),...args],{env:{PATH:process.env.PATH,HOME:process.env.HOME,WEEVILS_LANG:'en',WEEVILS_PORT:String(port)}},(e,stdout,stderr)=>resolve({code:e?Number((e as any).code):0,stdout,stderr})))

it('-h, --help or « help » after any command prints its usage and does nothing: no session, no message, no post, no file', async () => {
 const before=seen.length, calls=tokens.length
 const commands=[['do'],['do','Install the tool'],['new','divers'],['new','divers','A brief'],['send','target'],['send','target','A message'],['post'],['post','A real word'],['show'],['show','shot.png','A caption'],
  ['ask','add'],['goal','add','g1'],['goal','note','g1'],['memory','add'],['mem','add'],['trace','add'],['page','.','Title'],['link','p1'],['react','👍'],['question','target'],
  ['decisions'],['project','new'],['setup','key'],['capture','out.png'],['compare','a.png','b.png'],['diagram','flow.mmd'],['run','--on','kusaila'],['resume'],['weevbook','backfill'],['connector','revoke']]
 commands.push(['docs'],['docs','decide','A choice'])
 for(const c of commands)for(const h of ['--help','-h']){
  const r=await sh([...c,h])
  expect(r.code,`${c.join(' ')} ${h}`).toBe(0)
  expect(r.stdout,`${c.join(' ')} ${h}`).toContain(`weevils ${c[0]}`)
  expect(r.stderr).toContain('help only')
 }
 for(const c of ['do','new','send','post','show','memory','page','capture']){
  const r=await sh([c,'help'])
  expect(r.code,c).toBe(0)
  expect(r.stdout,c).toContain(`weevils ${c}`)
 }
 expect((await sh(['--help'])).stdout).toContain('weevils sessions')
 expect(fs.existsSync(path.join(process.cwd(),'--help'))).toBe(false)
 expect(seen.length).toBe(before)
 expect(tokens.length).toBe(calls)
})

it('a run\'s own command keeps its --help (after the run\'s options or after --)', async () => {
 await sh(['run','--on','kusaila','--','ls','--help'])
 expect(seen.at(-1)?.body).toEqual({cmd:'ls --help',machine:'kusaila'})
 await sh(['run','grep','-h','x'])
 expect(seen.at(-1)?.body).toEqual({cmd:'grep -h x'})
})

it('a brief, a message or a post that is only an option is refused in one line, nothing started or sent', async () => {
 const before=seen.length
 for(const c of [['do','--verbose'],['do','--version','codex'],['new','divers','--x'],['new','--x','A brief'],['send','target','--version'],['send','target','  --yes  '],
  ['post','--foo'],['post','A word','--title','--x'],['memory','add','--x'],['mem','add','--x'],['ask','add','--x'],['goal','note','g1','--x'],['trace','add','--x'],['question','target','--x']]){
  const r=await sh(c)
  expect(r.code,c.join(' ')).toBe(1)
  expect(r.stderr,c.join(' ')).toContain('is an option, not a text')
 }
 expect(seen.length).toBe(before)
 // Words around a flag are a real text.
 await cli(['do','--verbose please, then report'],{})
 expect(seen.at(-1)?.body.text).toBe('--verbose please, then report')
})

it('publishes the person\'s decisions from a file, as written, and refuses a missing file, and only shows its usage for « --help »', async () => {
 const file=path.join(process.env.HOME!,'decisions.json')
 const body={decisions:[{id:'ad-factory',question:'Resume the ad factory?',choices:[{label:'Yes, resume',brief:'resume it'},{label:'Keep it stopped'}]}]}
 fs.writeFileSync(file,JSON.stringify(body))
 await cli(['decisions',file],{})
 expect(seen.at(-1)?.body).toEqual(body)
 const before=seen.length
 await expect(cli(['decisions',path.join(process.env.HOME!,'nowhere.json')],{})).rejects.toBeTruthy()
 expect((await sh(['decisions','--help'])).stdout).toContain('weevils decisions')
 expect(seen.length).toBe(before)
})

it('passes an explicit interrupt with the signed correction only when requested', async () => {
 await cli(['send','target','Use the approved logo','--interrupt','--say','Wrong logo'],{CODEX_THREAD_ID:'boss-codex'})
 expect(paths.at(-1)).toBe('/api/sessions/target/send-interrupt')
 expect(seen.at(-1)).toMatchObject({author:'weevboss',body:{text:'Use the approved logo',say:'Wrong logo'}})
 await cli(['send','target','A routine follow-up'],{CODEX_THREAD_ID:'boss-codex'})
 expect(paths.at(-1)).toBe('/api/sessions/target/send')
})

it('sends to the stable main target through the signed CLI route without resolving a provider session', async () => {
 await cli(['send','__main','A backend progress report'],{CODEX_THREAD_ID:'project-codex',WEEVILS_FROM:'weevboss'})
 expect(paths.at(-1)).toBe('/api/main')
 expect(parseSigned(seen.at(-1)!.signed)).toEqual({author:'codex',sourceThreadId:'project-codex',text:'A backend progress report'})
 const count=seen.length
 await expect(cli(['send','__main','Stop','--interrupt'],{CODEX_THREAD_ID:'project-codex'})).rejects.toBeTruthy()
 expect(seen).toHaveLength(count)
})
