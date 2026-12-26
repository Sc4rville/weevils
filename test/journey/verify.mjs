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
