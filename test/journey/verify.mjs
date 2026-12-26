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
