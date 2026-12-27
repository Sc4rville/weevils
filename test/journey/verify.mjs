// Local harness checks only. No app, subscription, browser, network or scheduler.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test, after } from 'node:test'
import { homedir } from 'node:os'
import { subscriptions } from './accounts.mjs'
import { PNG } from './browser/node_modules/pngjs/lib/png.js'

const scratch = fs.mkdtempSync(homedir()+'/.journey-verify-')
process.env.HOME = scratch
after(() => fs.rmSync(scratch,{recursive:true,force:true}))
const { area, save, complete, knownMark, views, roles, names } = await import('./evidence.mjs')
const { render, approve } = await import('./browser/report.mjs')
const { dispatch } = await import('./mac.mjs')
test('access only, no refresh or unrelated account fields', () => {
  const expiry = Date.now()+3600000
  const read = path => path.startsWith('.codex') ? {
    auth_mode:'chatgpt',tokens:{account_id:'id',id_token:'id',
      access_token:'a.'+Buffer.from(JSON.stringify({exp:expiry/1000})).toString('base64url')+'.b',refresh_token:'private'}
  } : {claudeAiOauth:{accessToken:'short',expiresAt:expiry,subscriptionType:'plan',refreshToken:'private'}}
  assert.equal(subscriptions(read,'long').token,'long')
  assert.equal(JSON.stringify(subscriptions(read,'')).includes('private'),false)
  assert.throws(()=>subscriptions(read,'two\nlines'))
  assert.throws(()=>subscriptions(p=>p.startsWith('.codex')?read(p):{claudeAiOauth:{}},''))
})
test('unverified environment cannot trigger the Mac job', () => {
  let calls=0
  assert.equal(dispatch(()=>{calls++},scratch+'/none'),'')
  assert.equal(calls,0)
})
test('arbitrary errors and non-image payloads do not get through', () => {
  assert(knownMark('FAIL 4 For you detail lost batch, order, condition after 90s'))
  assert(knownMark('FAIL 2 connecting claude sign-in required'))
  assert(!knownMark('FAIL 3 private error message'))
  const dir=scratch+'/raw'
  save(dir,JSON.stringify({'phone-feed.png':'YWJj','../private':'YWJj','auth.json':'YWJj'}))
  assert.deepEqual(fs.readdirSync(dir),[])
})
test('approval needs complete evidence, preserves separate references and flags a changed picture', () => {
  const id='20260101T000000000Z'
  const dir=area+'/runs/'+id+'/next'
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(dir+'/run.json','{}')
  assert.throws(()=>approve(id))
  const checks={}
  const p=new PNG({width:8,height:8})
  p.data.fill(255)
  for(const view of views)for(const name of names.slice(0,-1)){
    const key=view+'-'+name
    checks[key]='ok'
    fs.writeFileSync(dir+'/'+key+'.png',PNG.sync.write(p))
  }
  fs.writeFileSync(dir+'/checks.json',JSON.stringify(checks))
  assert.equal(complete(dir),'Opus check incomplete')
  for(const role of roles)fs.writeFileSync(dir+'/'+role+'.status','found')
  assert.equal(complete(dir),'')
  assert.equal(render(id),0)
  assert(!fs.existsSync(area+'/baseline'))
  approve(id)
  assert.equal(render(id),0)
  p.data.fill(0)
  fs.writeFileSync(dir+'/phone-feed.png',PNG.sync.write(p))
  assert.equal(render(id),1)
  assert(fs.existsSync(area+'/runs/'+id+'/report/diff-next-phone-feed.png'))
})

const {rank,collect} = await import('./browser/rank.mjs')
const {valid} = await import('./browser/rubric.mjs')
test('deduplicate causes across critics and versions and rank by severity times exposure',()=>{
  const base = {cause:'result-buried',frame:'phone-feed',channel:'release',severity:'annoying',role:'ceo'}
  const ranked = rank([base,{...base,channel:'next',role:'design',severity:'would-quit'},
    {...base,cause:'theme-route',severity:'would-quit'}, {...base,cause:'session-route',severity:'annoying'}])
  assert.deepEqual(ranked.map(x=>[x.cause,x.score]),[['result-buried',9],['session-route',4],['theme-route',3]])
  assert.equal(ranked[0].items.length,2)
  assert.equal(ranked[0].items[0].channel,'next')
  const layout = {...base,cause:'overflow'}
  assert.equal(rank([layout,{...layout,frame:'phone-sidebar'}]).length,2)
})
test('critic crops refer to real pixels and invalid evidence never counts',()=>{
  const dir=scratch+'/critics'
  fs.mkdirSync(dir)
  const issue={cause:'alignment',frame:'phone-reply',box:[250,0,750,500],severity:'cosmetic',
    why:'A column is shifted.',fix:'Align the columns.'}
  assert(!valid({...issue,why:'https://private.example'}))
  assert(!valid({...issue,box:[0,0,0,400]}))
  const p=new PNG({width:100,height:80})
  p.data.fill(255)
  p.data[4*25]=27
  fs.writeFileSync(dir+'/phone-reply.png',PNG.sync.write(p))
  fs.writeFileSync(dir+'/design.json',JSON.stringify({state:'reviewed',issues:[
    issue,{...issue,frame:'../private'},{...issue,box:[-1,0,500,700]},{...issue,frame:'desktop-feed'}
  ]}))
  const {findings,critics}=collect(dir,'next',dir)
  assert.equal(findings.length,1)
  assert.equal(critics.skim,'unavailable')
  assert.deepEqual(findings[0].rect,{x:25,y:0,width:50,height:40})
  assert.equal(PNG.sync.read(fs.readFileSync(dir+'/'+findings[0].image)).data[0],27)
})

const {findings,frames,previousChecks,workFindings,workCases}=await import('./browser/findings.mjs')
test('all eleven permanent checks require evidence even on a passing journey',()=>{
  const dir=scratch+'/absent'
  const checks=findings(dir)
  assert.deepEqual(Object.keys(checks).sort(),['access','automation','feed','latency','mockup','models','projects','requests','sleep','trust','working'])
  assert(Object.values(checks).every(c=>c.ok===null))
})
function workEvidence(){
  const data={startupCaptured:true}
  for(const [key,n] of Object.entries(workCases)){
    const row={sky:n,pixels:n,rows:n,loose:n===3?1:0}
    data[key]={expected:n,phone:{...row},desktop:{...row}}
  }
  data.unpinned.machine=3
  return data
}
test('missing rows, stale stars and inconsistent machine totals cannot silently pass',()=>{
  const data=workEvidence()
  const check=()=>workFindings(data,()=>true)
  assert.equal(check().ok,true)
  assert.equal(workFindings(data,(_,name)=>name!=='youngrows').ok,null)
  for(const [part,field] of [['young','rows'],['loose','loose'],['finished','pixels'],['offline','sky']]){
    data[part].phone[field]++
    assert.equal(check().ok,false,part)
    data[part].phone[field]--
  }
  delete data.unpinned.machine
  assert.equal(check().ok,null)
  data.unpinned.machine=2
  assert.equal(check().ok,false)
  data.unpinned.machine=3
  Object.assign(data.young.phone,{rows:2,loose:0})
  assert.equal(check().cases.young.ok,false)
  assert.equal(check().cases.loose.ok,true)
})
test('measure independently, keep failed tasks distinct from successful copies, trace prior greens',()=>{
  const parent=scratch+'/history'
  const id='20261201T090000000Z'
  const dir=parent+'/'+id+'/release'
  fs.mkdirSync(dir,{recursive:true})
  const data={load:2000,proposalSleep:false,defaultSleep:false,listed:true,pinned:true,folders:true,exact:true,visibleResult:true}
  const conviction={clear:true,why:'Le bouton explique le choix.'}
  const stats={phone:data,desktop:{...data},git:true,grouped:true,failedTask:true,mislabelled:false,detailOnly:true,
    access:conviction,requests:conviction,feedreview:conviction}
  const write=(key,value)=>fs.writeFileSync(dir+'/'+key+'.json',JSON.stringify(value))
  write('run',{revision:'abcd123'})
  const work=workEvidence()
  write('working',work)
  write('probes',stats)
  write('timings',{claude:1609,codex:5000})
  for(const view of views)for(const step of Object.values(frames).flat())
    fs.writeFileSync(dir+'/'+view+'-'+step+'.png',PNG.sync.write(new PNG({width:1,height:1})))
  for(const view of views) write(view+'-fields',[true,true,true])
  const recurring=Object.entries(findings(dir)).filter(([k])=>!['trust','mockup'].includes(k))
  assert(recurring.every(([,c])=>c.ok===true))
  write('desktop-fields',[true,false,true])
  assert.equal(findings(dir).feed.ok,false)
  write('desktop-fields',[true,true,true])
  stats.phone.visibleResult=false
  write('probes',stats)
  assert.equal(findings(dir).feed.ok,false)
  stats.phone.visibleResult=true
  for(const field of ['pinned','folders']){
    stats.phone[field]=false
    write('probes',stats)
    assert.equal(findings(dir).projects.ok,false)
    stats.phone[field]=true
  }
  const current={latency:{ok:false},access:{ok:null},projects:{ok:true}}
  assert.deepEqual(previousChecks(parent,id,'release',current),{})
  assert.deepEqual(previousChecks(parent,'20261202T090000000Z','release',current),{latency:{id,revision:'abcd123'}})
  Object.assign(stats.phone,{proposalSleep:true,load:2001,exact:false})
  Object.assign(stats,{mislabelled:true,grouped:false,access:{clear:true,why:'https://private.example'},requests:{clear:false,why:'Rien ne dit quoi faire.'}})
  write('probes',stats)
  work.unpinned.desktop.rows=2
  write('working',work)
  write('timings',{claude:1500,codex:5001})
  const checks=findings(dir)
  assert.equal(checks.access.ok,null)
  assert(!JSON.stringify(checks).includes('private.example'))
  for (const [k] of recurring)if(k!=='access')assert.equal(checks[k].ok,false,k)
  stats.mislabelled=false
  stats.detailOnly=false
  write('probes',stats)
  assert.equal(findings(dir).feed.ok,null)
})

const {trustResult,mockupResult}=await import('./browser/first-use.mjs')
const {prompts}=await import('./browser/trust.mjs')
const clear={clear:true,why:'Le choix est explicite.'}
test('a saved account, an early badge or an API fallback cannot substitute for a visible choice',()=>{
  const text='weevils · weevils is installed ✓ Open this link on this computer (it logs you in, keep it to yourself):\nhttps://example.test/#k=redacted'
  const stagesText='… saving the language and network settings for weevils\n… building the web app on this machine\n… setting up weevils to run in the background for your phone'
  assert.deepEqual(prompts(stagesText),['preferences','build','background'])
  assert.deepEqual(prompts('… your settings\n… getting it ready\n… the background service'),['settings','prepare','service'])
  const inventory=prompts(text)
  assert.deepEqual(inventory,['open','link'])
  assert.deepEqual(prompts('Password for private account?'),['unknown'])
  const stage=(claude,codex)=>{
    const row=on=>({ready:on,accepted:on})
    const badge=on=>({choice:!on,connected:on})
    const screen=()=>({claude:badge(claude),codex:badge(codex)})
    return {claude:row(claude),codex:row(codex),phone:screen(),desktop:screen()}
  }
  for(const first of ['claude','codex']){
    const other=first==='claude'?'codex':'claude'
    const second=stage(first==='claude',first==='codex')
    const stages={beforeai:stage(false,false),['after'+first]:second,['after'+other]:stage(true,true)}
    const audit={prompts:inventory,taps:{[first]:true,[other]:true},stages}
    const reader={install:clear,explained:clear,claude:clear,codex:clear}
    const check=()=>trustResult(audit,{},reader,()=>true)
    assert.equal(check().ok,true)
    assert.equal(trustResult(audit,{},reader,()=>false).ok,null)
    for(const [obj,key] of [[stages.beforeai.phone[first],'connected'],[stages.beforeai[other],'ready'],
      [second[other],'accepted'],[second.desktop[other],'connected'],[audit.taps,first]]){
      obj[key]=!obj[key]
      assert.equal(check().accepted,false)
      obj[key]=!obj[key]
    }
    reader.install={clear:false,why:'Aucun détail sur les fichiers.'}
    assert.equal(check().ok,false)
    assert.equal(check().accepted,true)
    reader.install=clear
    audit.prompts=['prepare',...inventory]
    assert.equal(check().ok,false)
    audit.prompts=[...inventory,'sensitive']
    assert.equal(check().ok,null)
    assert(!JSON.stringify(check()).includes('sensitive'))
  }
})
test('measure both phone scenes, including the tablet and the camera cutout',()=>{
  const frame=()=>({width:230,height:464,offset:0,viewport:0,fit:true,clipped:false,overlap:0})
  const site=Object.fromEntries([390,768,1440].map(w=>[w,{voice:frame(),mockup:frame()}]))
  const designer={small:clear,medium:clear,large:clear}
  const check=()=>mockupResult(site,designer,()=>true)
  site[1440].voice.offset=226
  assert.equal(check().ok,true)
  assert.equal(mockupResult(site,designer,(_,key)=>key!=='herotablet').ok,null)
  for(const change of [{width:90},{overlap:14},{clipped:true},{fit:false},{offset:-3}]){
    site[768].mockup={...frame(),...change}
    assert.equal(check().ok,false)
  }
  site[768].mockup=frame()
  delete designer.large
  assert.equal(check().ok,null)
  designer.small={clear:false,why:'Le titre est coupé.'}
  assert.equal(check().ok,false)
})
