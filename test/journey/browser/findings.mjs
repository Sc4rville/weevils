import {firstFrames,trustResult,mockupResult} from './first-use.mjs'
import fs from 'node:fs'
import { textSafe } from './rubric.mjs'

const read = file => {
  try { return JSON.parse(fs.readFileSync(file,'utf8')) ?? {} } catch { return {} }
}
const elapsed = n => Number.isInteger(n) && n>0 && n<=180000
const seconds = n => n==='timeout' ? 'aucune réponse exacte en 150 s' : elapsed(n) ? (n/1000).toFixed(2).replace('.',',')+' s' : 'non mesuré'
// A measured failure survives incomplete evidence elsewhere. Never turn
// missing data, a rejected screenshot or a model outage into a green check.
const both = values => values.includes(false) ? false : values.every(v=>v===true) ? true : null
const bool = v => typeof v==='boolean' ? v : null
const verdict = v => textSafe(v?.why) ? bool(v.clear) : null
const note = v => verdict(v)===null ? 'Avis Opus indisponible.' : 'Avis Opus · '+v.why
const when = (v,yes,no) => bool(v)===null ? 'Non vérifié.' : v ? yes : no
export const workCases={young:3,loose:3,unpinned:3,finished:2,offline:2}
const counts=n=>Number.isInteger(n) && n>=0 && n<=10
export function workFindings(report,has){
  const cases={}
  for(const [key,expected] of Object.entries(workCases)){
    const state=report[key]
    const test=cases[key]={}
    const checks=['phone','desktop'].map(view=>{
      const raw=state?.[view]
      if(!raw || !has(view,key+'stars') || !has(view,key+'rows') ||
         ![raw.sky,raw.pixels,raw.rows,raw.loose].every(counts))return null
      const {sky,pixels,rows,loose}=raw
      const ok=state.expected===expected && pixels===expected && sky===expected && rows===expected &&
        loose===(['young','loose','unpinned'].includes(key)?1:0)
      test[view]={sky,pixels,rows,loose,ok}
      return ok
    })
    if(key==='unpinned'){
      if(counts(state?.machine) && has('desktop','machinecount'))test.machine=state.machine
      checks.push(test.machine===undefined?null:test.machine===expected)
    }
    test.ok=both(checks)
  }
  const ok=both(Object.values(cases).map(t=>t.ok))
  const captured=report.startupCaptured===true
  const revision=/^[a-f0-9]{7,40}$/.test(report.revision) ? report.revision : ''
  const run=/^\d{8}T\d{9}Z$/.test(report.run) ? report.run : ''
  return {ok,cases,captured,revision,run}
}
export const frames = {
  ...firstFrames,
  working:[...Object.keys(workCases).flatMap(k=>[k+'stars',k+'rows']),'machinecount'],
  access:['access'], latency:['reply','codexreply','claudetimeout','codextimeout'], automation:['automation','covered'],
  sleep:['sleep','automation'], models:['models'], projects:['projects','pinnedproject','projectfiles'],
  requests:['requests','expanded'], feed:['clutter','invoice','missing','feed','session']
}
export function findings(src) {
  const stats=read(src+'/probes.json'), times=read(src+'/timings.json')
  const devices=['phone','desktop']
  const rows={}
  const has=(v,k)=>fs.existsSync(src+'/'+v+'-'+k+'.png')
  const measured=(key,test)=>both(devices.map(v=>has(v,key)?test(stats[v]??{}):null))
  function row(key,ok,detail) {
    const pictures=frames[key].flatMap(k=>devices.filter(v=>has(v,k)).map(v=>v+'-'+k))
    rows[key]={ok:pictures.length?ok:null,detail,pictures}
  }
  for(const key of ['access','requests'])
    row(key,measured(key,()=>verdict(stats[key])),note(stats[key]))
  const speed=both(['claude','codex'].map(k=>times[k]==='timeout' && has('phone',k+'timeout') ? false : elapsed(times[k]) && has('phone',k==='claude'?'reply':'codexreply') ? times[k]<=5000 : null))
  row('latency',speed,'Claude '+seconds(times.claude)+' · Codex '+seconds(times.codex)+'.')
  const loads=devices.map(v=>stats[v]?.load)
  const load=measured('automation',s=>elapsed(s.load)?s.load<=2000:null)
  row('automation',load,'Téléphone '+seconds(loads[0])+' · ordinateur '+seconds(loads[1])+'. '+
    (stats.phone?.extraTap?'Sur le téléphone, le menu reste devant la page. Il faut le fermer pour la lire.':''))
  if(elapsed(stats.initialLoad))rows.automation.firstLoad=seconds(stats.initialLoad)
  const sleep=both(['defaultSleep','proposalSleep'].map((field,i)=>measured(i?'sleep':'automation',s=>
    bool(s[field])===null?null:!s[field])))
  const scope=key=>devices.some(v=>stats[v]?.[key]===true)?'présent':devices.every(v=>stats[v]?.[key]===false)?'absent':'non vérifié'
  row('sleep',sleep,'« Sleep mode » sur la fiche par défaut — '+scope('defaultSleep')+'. Sur la proposition dans l’interface classique — '+scope('proposalSleep')+'.')
  const models=measured('models',s=>bool(s.exact))
  row('models',models,when(models,'Chaque choix porte sa version.','Les choix ne précisent pas tous la version du modèle.'))
  const projects=both([bool(stats.git),bool(stats.grouped),measured('projects',s=>bool(s.listed)),
    measured('pinnedproject',s=>bool(s.pinned)),measured('projectfiles',s=>bool(s.folders))])
  row('projects',projects,when(projects,'Les deux dépôts sont à jour et accessibles ensemble, même après épinglage.','La liste, le regroupement ou la révision diffère de GitHub.'))
  const failed=stats.failedTask===true && has('phone','missing') ? bool(stats.mislabelled) : null
  // A missing item can be late. Require affirmative exclusion to claim a fix.
  const excluded=failed===true ? false : failed===false && stats.detailOnly===true ? true : null
  const visible=both(devices.map(view=>{
    const fields=read(src+'/'+view+'-fields.json')
    return has(view,'feed') && Array.isArray(fields) && fields.length===3 ? both(fields.map(bool)) : null
  }))
  const intact=both([visible,measured('clutter',s=>bool(s.visibleResult))])
  const feed=both([measured('clutter',()=>verdict(stats.feedreview)),excluded,intact])
  row('feed',feed,when(excluded,'✓ Facture absente. La tentative est explicitement écartée des résultats.','✗ Facture absente. For you classe pourtant la tentative comme résultat.')+' '+when(intact,'Le résultat complet reste visible sans défiler.','Le résultat est incomplet ou hors écran.')+' '+note(stats.feedreview))
  rows.feed.excluded=excluded
  const work=workFindings(read(src+'/working.json'),has)
  row('working',work.ok,when(work.ok,'Les compteurs et la liste concordent.','Le nombre affiché et les sessions visibles ne concordent pas.'))
  rows.working.work=work
  const site=read(src+'/site.json')
  const trust=trustResult(read(src+'/trust.json'),site,read(src+'/newcomer.json'),has)
  const mockup=mockupResult(site,read(src+'/designer.json'),has)
  const revision=/^[a-f0-9]{7,40}$/.test(site.revision)?site.revision:''
  const run=/^\d{8}T\d{9}Z$/.test(site.run)?site.run:''
  row('trust',trust.ok,when(trust.accepted,'Chaque IA attend son propre clic.','Un compte ou un bouton ne suit pas le choix attendu.'))
  rows.trust.audit={...trust,revision,run}
  row('mockup',mockup.ok,site.channel==='next'?'Aperçu du site lancé depuis la version installée.':site.channel==='release'?'Site public en ligne.':'Source non vérifiée.')
  rows.mockup.audit={...mockup,revision,run}
  return rows
}

// Compare like with like. An intermittent failure at the same revision is
// useful evidence against blaming an intervening commit. Never infer causation.
export function previousChecks(parent,stamp,channel,current) {
  const pending=new Set(Object.keys(current).filter(key=>current[key].ok===false))
  const previous={}
  for(const id of fs.readdirSync(parent).filter(x=>/^\d{8}T\d{9}Z$/.test(x) && x<stamp).sort().reverse()){
    if(!pending.size)break
    const src=parent+'/'+id+'/'+channel
    const {revision}=read(src+'/run.json')
    if(!/^[a-f0-9]{7,40}$/.test(revision))continue
    const before=findings(src)
    for(const key of pending){
      if(before[key].ok!==true)continue
      previous[key]={id,revision}
      pending.delete(key)
    }
  }
  return previous
}
