// Run only after the other reviews. The three jobs belong to this disposable
// daemon. They wait for bounded local signals, never for a shared tmux server.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { capture, disposable, openApp, out, root } from './live.mjs'

disposable()
const base='http://127.0.0.1:4179'
const views=['phone','desktop']
const browser=await chromium.launch()
const devices=await Promise.all(views.map(view=>openApp(browser,view==='phone')))
const api=async(path,data)=>{
  const response=await devices[0].request.fetch(base+'/api/'+path,{
    method:data?'POST':'GET',headers:{origin:base,'X-Weevils-Locale':'en','Idempotency-Key':randomUUID()},
    data,timeout:60000,maxRedirects:0
  })
  if(!response.ok()) throw Error()
  const value=await response.json()
  await response.dispose()
  return value
}
const projects=['maple','cedar','divers']
const jobs=['Inspect maple labels','Review cedar orders','Check the delivery window']
const active=snap=>snap.sessions.filter(s=>!s.archived && s.status==='working')
const pin=(id,shown)=>api('factory/project',{id,repos:[id],shown})
const run=randomUUID().slice(0,8)
const marker=i=>root+'/ready-'+run+'-'+i
const release=i=>fs.writeFileSync(marker(i),'Ready\n')
async function start(i){
  const projectId=projects[i]
  const text=jobs[i]+'. Say "Checking now", then run this single shell command and wait for its output.\n'+
    'for i in $(seq 1 180); do if test -f '+marker(i)+'; then echo Ready; break; fi; sleep 1; done\n'+
    'Reply only Ready when the check completes. Do not write files, inspect anything else or use network services.'
  return api('sessions',{tool:'codex',title:jobs[i],projectId,text,...(i===2?{}:{repo:projectId})})
}
async function until(seconds,predicate){
  const end=Date.now()+seconds*1000
  while(Date.now()<end){
    const snap=await api('snapshot')
    if(predicate(snap))return snap
    await wait(250)
  }
  throw Error()
}
const report={}
function store(key,val) {
  report[key]=val
  fs.writeFileSync(out+'/working.json',JSON.stringify(report))
}
// Count actual rendered stars as well as the accessible count. Up to three
// stars share one row in this journey, separated by transparent columns.
async function count(page){
  return page.evaluate(()=>{
    const sky=document.querySelector('.nx-sky')
    const label=sky?.getAttribute('aria-label')?.match(/^(\d+) agents? at work$/)
    if(!label)throw Error()
    let pixels=0
    if(sky instanceof HTMLCanvasElement){
      const {width:w,height:h}=sky
      const rgba=sky.getContext('2d').getImageData(0,0,w,h).data
      let inside=false
      for(let x=0;x<w;x++){
        let ink=false
        for(let y=0;y<h;y++)if(rgba[4*(y*w+x)+3]>8){ink=true;break}
        if(ink && !inside)pixels++
        inside=ink
      }
    }else pixels=sky.querySelectorAll('i').length
    // Exclude the repeated stars on project headings, unread titles, history,
    // settings and Factory's alternative copy of the session list.
    const rows=[...document.querySelectorAll('.nx-side button.nx-sub:not(.nx-more)')].filter(row=>
      row.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && row.querySelector('.nx-mark .spin.fluo'))
    return {sky:Number(label[1]),pixels,rows:rows.length,loose:rows.filter(r=>r.closest('.nx-loose')).length}
  })
}
async function menu(page){
  if(!await page.locator('.nx-side').isVisible())await page.locator('.nx-menu').click()
  await page.locator('.nx-side').waitFor()
}
async function machine(page,shot){
  const expand=async button=>{if(await button.getAttribute('aria-expanded')!=='true')await button.click()}
  await expand(page.locator('.nx-factory:not(.nx-fx-side) .nx-project-head'))
  await expand(page.locator('.nx-fx-drawer button[aria-expanded]').filter({hasText:/machines/i}).first())
  await page.locator('button[aria-label$="hold to rename"]').first().click()
  const fig=page.locator('.nx-mo-fig').filter({hasText:/sessions? at work/}).first()
  await fig.waitFor()
  await shot('machinecount')
  return Number(await fig.locator('.nx-mo-n').innerText())
}
async function observe(key,snap,replay=false){
  const expected=active(snap).length
  const result={expected,replay}
  for(const [index,page] of devices.entries()){
    const view=views[index]
    const shot=part=>capture(page,out+'/'+view+'-'+part+'.png')
    try {
      if(replay) {
        // Only this tab sees the held instant. Never write a snapshot to the app.
        await page.unroute('**/api/snapshot')
        await page.route('**/api/snapshot',route=>route.fulfill({json:snap}))
      }
      await page.reload()
      await page.locator('.nx-sky').waitFor({timeout:20000})
      await wait(800)
      await shot(key+'stars')
      const sky=await count(page)
      await menu(page)
      await shot(key+'rows')
      const sidebar=await count(page)
      if(sky.sky!==sidebar.sky) continue
      result[view]={...sidebar,pixels:sky.pixels}
      if(key==='unpinned' && view==='desktop') result.machine=await machine(page,shot)
    } catch { console.log(key,view,'incomplete') }
  }
  if(!replay) {
    const ids=s=>active(s).map(x=>x.id).sort().join(',')
    if(ids(snap)!==ids(await api('snapshot')))return
  }
  store(key,result)
  console.log(key,expected,...views.map(v=>result[v]?.rows??'-'))
}
async function exercise(){
  for(const project of projects.slice(0,2)){
    await api('projects/new',{name:project})
    await pin(project,true)
  }
  const exact=(snap,n)=>active(snap).length===n && projects.slice(0,n).every(id=>active(snap).some(s=>s.projectId===id))
  console.log('projects pinned')
  await Promise.all([start(0),start(1)])
  await until(75,s=>exact(s,2))
  console.log('both projects working')
  const third=start(2).catch(()=>null)
  let early
  const three=await until(80,s=>{
    if(!exact(s,3))return false
    const loose=active(s).find(x=>x.projectId==='divers')
    if(loose.messageCount<2)early??=s
    return loose.messageCount>=2
  })
  if(!await third)throw Error()
  console.log('third session working')
  await observe('loose',three)
  await pin(projects[1],false)
  const hidden=await until(15,s=>exact(s,3) && !s.pinnedRepos.includes(projects[1]) && s.hiddenProjects?.includes(projects[1]))
  await observe('unpinned',hidden)
  await pin(projects[1],true)
  release(2)
  const loose=active(three).find(s=>s.projectId==='divers')
  const finished=await until(75,s=>exact(s,2) && s.sessions.some(x=>x.id===loose.id && ['idle','done'].includes(x.status)))
  await observe('finished',finished)
  release(0)
  release(1)
  // Reproduce the one-message interval even when polling missed the first turn.
  const young=structuredClone(early??three)
  if(!early)young.sessions.find(s=>s.id===loose.id).messageCount=1
  store('startupCaptured',!!early)
  await observe('young',young,true)
  // Exercise the shipped conversion of a remote session, never disconnect a
  // real machine. No agent or account is simulated for the live scenarios.
  const {offlineRow}=await import(homedir()+'/weevils/server/offline-machines.ts')
  const offline=structuredClone(three)
  const peer={id:'detached',name:'Offline laptop',online:false}
  offline.machines.push(peer)
  offline.sessions=offline.sessions.map(s=>s.id===loose.id?offlineRow({...s,machineId:peer.id}):s)
  await observe('offline',offline,true)
}
try { await exercise() }
catch { console.log('working check incomplete'); process.exitCode=1 }
finally {
  for(const i of [0,1,2])release(i)
  await browser.close()
}
