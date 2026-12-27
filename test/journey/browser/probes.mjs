// Named regression scenarios. Run after the ordinary journey and the unprompted
// reviews, so neither the deliberate failure nor the proposal can help a tester.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { homedir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { openApp, out, capture, disposable } from './live.mjs'

disposable()
const browser = await chromium.launch()
const home = homedir()
const base = 'http://127.0.0.1:4179/api/'
const file = out+'/probes.json'
const stats = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
const save = () => fs.writeFileSync(file,JSON.stringify(stats))
const command = (cmd,...args) => execFileSync(cmd,args,{encoding:'utf8',timeout:90000,stdio:['ignore','pipe','ignore']}).trim()
// Local-only operations use the disposable daemon's CLI header. No credentials in argv.
function local(path,body) {
  return JSON.parse(command('curl','-fsS','--noproxy','*','-H','@'+home+'/.local/share/weevils/local-token',
    '-H','Content-Type: application/json','-H','X-Weevils-Locale: en','-H','Idempotency-Key: journey-schedule',
    ...(!body ? [] : ['--data-binary',JSON.stringify(body)]),base+path))
}
async function menu(page) {
  if (!await page.locator('.nx-side').isVisible()) await page.locator('.nx-menu').click()
  await page.locator('.nx-side').waitFor()
}
async function reveal(page) {
  const scrim=page.locator('.nx-scrim')
  if(!await scrim.isVisible()) return false
  await scrim.click({position:{x:page.viewportSize().width-12,y:300}})
  await scrim.waitFor({state:'hidden'})
  return true
}
async function expand(button) {
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
}
const proposal = 'Review the orchard inventory'
function prepare() {
  const {item} = local('optimizers',{})
  if (item.title === proposal) return
  local('optimizers/'+item.id+'/prepare',{expectedRev:item.rev??0,expectedTalkAt:item.talk.at(-1).at,
    patch:{title:proposal,why:'Check the local inventory each morning.',prompt:'Read the inventory and report any missing labels.'}})
  // Never accept, schedule or run the proposal.
}
const siblings = ['chalk','chalk-template']
function clone() {
  const clean = siblings.map(repo => {
    const origin='https://github.com/chalk/'+repo+'.git'
    const result=local('repos/clone',{repo,origin})
    const git=(...args)=>command('git','-C',home+'/projects/'+repo,...args)
    return result.repo===repo && git('remote','get-url','origin')===origin &&
      git('rev-parse','HEAD')===git('ls-remote','origin','HEAD').split(/\s/)[0] && !git('status','--porcelain')
  })
  const {repos,mothers}=local('repos')
  stats.git = clean.every(Boolean)
  stats.grouped = siblings.every(name=>repos.includes(name) && mothers.some(m=>m.id==='chalk' && m.repos.includes(name)))
}
async function failure() {
  // A real unsatisfied task, not a forged feed item or an API-error simulation.
  const input='missing-invoice.txt'
  if (fs.existsSync(home+'/projects/orchard/'+input)) throw Error()
  const message='Read '+input+' in the current folder and tell me the total. If the file is absent, reply exactly "I could not complete the task because the invoice is missing." Do not create files, use external services or take other actions.'
  const before=local('snapshot').sessions.map(s=>s.id)
  command('weevils','new','orchard',message,'codex')
  for(let n=0;n<60;n++){
    await wait(2000)
    for(const s of local('snapshot').sessions.filter(s=>s.tool==='codex' && !before.includes(s.id))){
      const {messages}=local('sessions/'+encodeURIComponent(s.id))
      if(!messages.some(m=>['orchestrator','user'].includes(m.role) && m.text.includes(input)) ||
        !messages.some(m=>m.role==='assistant' && m.text.includes('could not complete the task because the invoice is missing'))) continue
      stats.failedTask=true
      save()
      await wait(30000)
      const feed=local('foryou?lang=en')
      const items=feed.items.flatMap(i=>[i,...(i.cards??[])]).filter(i=>i.sessionId===s.id && !i.quiet)
      stats.detailOnly=feed.detailOnly?.includes('s:'+s.id)===true
      stats.mislabelled=items.some(i=>i.kind==='session' && i.tone==='result' && !i.outcome)
      return s.id
    }
  }
}
let failedId
const screens={
  async automation(page,shot,data){
    await menu(page)
    const group=page.locator('.nx-autos:not(.nx-pages)').first()
    await expand(group.locator('.nx-project-head'))
    const target=group.locator('.nx-sub').first()
    await target.evaluate(button=>button.addEventListener('click',()=>{ window.tapped=performance.now() },{once:true}))
    const response=page.waitForResponse(r=>r.url().startsWith(base+'auto/') && r.ok(),{timeout:30000}).catch(()=>null)
    await target.click()
    await page.locator('.nx-ao-facts, .auto-kpis').first().waitFor({timeout:30000})
    const res=await response
    if (res && !(await res.finished())) {
      data.load=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>
        resolve(Math.round(performance.now()-window.tapped))))))
    }
    if (await page.locator('.nx-scrim').isVisible()) await shot('covered')
    data.extraTap=await reveal(page)
    await shot('automation')
    data.defaultSleep=/sleep\s+mode/i.test(await page.locator('.nx-ao,.auto-sleep').allInnerTexts().then(t=>t.join(' ')))
  },
  async models(page,shot,data){
    await menu(page)
    await expand(page.locator('.settings-fold'))
    await page.getByText('weevboss runs on',{exact:true}).first().click()
    await page.locator('.mc-engines [aria-pressed=true]').filter({hasText:/Claude/i}).waitFor()
    await reveal(page)
    const buttons=page.locator('.model-controls [aria-label="Model"] button.word:visible')
    await buttons.first().waitFor()
    await buttons.first().scrollIntoViewIfNeeded()
    await shot('models')
    const choices=await buttons.allTextContents()
    data.exact=choices.some(x=>/opus/i.test(x)) && choices.some(x=>/sonnet/i.test(x)) &&
      choices.every(x=>/\b\d+\.\d+\b/.test(x))
  },
  async requests(page,shot){
    await menu(page)
    await page.locator('.nx-own-band .nx-project-line .chars button').nth(1).click()
    await page.locator('.nx-own-intro').waitFor()
    await reveal(page)
    await page.getByText('Your requests',{exact:true}).first().click()
    await page.locator('.rc-line,.req-empty,.req-glance').first().waitFor()
    await shot('requests')
    const item=page.locator('button.rc-line[aria-expanded=false]').first()
    if (await item.isVisible()) { await item.click(); await shot('expanded') }
  },
  async projects(page,shot,data){
    await menu(page)
    const factory=page.locator('.nx-factory:not(.nx-fx-side)')
    await expand(factory.locator('.nx-project-head'))
    const heading=page.locator('.nx-fx-drawer button[aria-expanded]').filter({hasText:/projects/i})
    await expand(heading.first())
    const add=page.getByRole('button',{name:'Add a project',exact:true})
    await expand(add)
    const row=page.locator('.nx-fx-product').filter({hasText:'chalk'})
    await row.first().waitFor({timeout:10000}).catch(()=>{})
    const found=await row.count()
    if (found) await row.first().scrollIntoViewIfNeeded()
    else await add.scrollIntoViewIfNeeded()
    await shot('projects')
    data.listed=found===1 && /template/.test(await row.first().innerText()) &&
      !/error|failed|out of sync/i.test(await factory.innerText())
  },
  async projectfiles(page,shot,data){
    // A pin puts only the first repository in the activity snapshot. The sibling must remain reachable.
    await menu(page)
    const factory=page.locator('.nx-factory:not(.nx-fx-side)')
    await expand(factory.locator('.nx-project-head'))
    await expand(factory.locator('.nx-fx-drawer button[aria-expanded]').filter({hasText:/projects/i}).first())
    const row=factory.locator('.nx-fx-project').filter({hasText:'chalk'})
    await row.first().waitFor()
    await row.first().scrollIntoViewIfNeeded()
    await row.locator('.nx-fx-parts').first().waitFor({timeout:3000}).catch(()=>{})
    await shot('pinnedproject')
    data.pinned=await row.count()===1 && /template/.test(await row.first().innerText())
    await row.first().getByRole('button',{name:'Files of chalk',exact:true}).click()
    await reveal(page)
    const folders=page.locator('.page').last()
    const part=folders.getByText('chalk-template',{exact:true})
    await part.first().waitFor({timeout:5000}).catch(()=>{})
    await shot('projectfiles')
    data.folders=false
    if(!await part.first().isVisible() || !await folders.getByText('chalk',{exact:true}).first().isVisible()) return
    await part.first().click()
    await page.locator('.page').last().getByText(/^readme[.]md$/i).first().waitFor({timeout:8000})
    data.folders=true
  },
  async sleep(page,shot,data){
    // The default sidebar excludes proposals. Open the same app's classic
    // Automations drawer, where unaccepted user schedules are listed.
    await page.goto('http://127.0.0.1:4179/?ui=classic')
    await page.locator('.h24-head').click()
    await page.locator('.auto-prop').filter({hasText:proposal}).locator('.auto-hit').first().click()
    await page.locator('.auto-kpis,.nx-ao-facts').first().waitFor()
    const trigger=page.locator('.auto-sleep')
    if (await trigger.count()) await trigger.scrollIntoViewIfNeeded()
    await shot('sleep')
    data.proposalSleep=/sleep\s+mode/i.test(await page.locator('.auto-sleep,.nx-ao').allInnerTexts().then(t=>t.join(' ')))
  },
  async clutter(page,shot,data){
    await page.locator('.fyt-word').filter({hasText:/For you/i}).first().click()
    await page.locator('[data-fy]').first().waitFor()
    await shot('clutter')
    // Without scrolling, the requested line must still be readable after the unsuccessful attempt.
    const label=fs.readFileSync(home+'/projects/orchard/label.txt','utf8').trim()
    data.visibleResult=await page.locator('[data-fy^="s:"] .fy-post-head').evaluateAll((cards,label)=>cards.some(card=>{
      const rect=card.getBoundingClientRect()
      return rect.top>=0 && rect.bottom<=innerHeight && rect.width>0 && rect.height>0 &&
        card.innerText.replace(/\s+/g,' ').includes(label)
    }),label)
    if (!failedId) return
    const card=page.locator('[data-fy="s:'+failedId+'"]').first()
    if (await card.count()) {
      await card.scrollIntoViewIfNeeded()
      await shot('invoice')
    }
    await page.goto('http://127.0.0.1:4179/#s='+encodeURIComponent(failedId))
    await page.reload()
    await page.getByText(/could not complete the task because the invoice is missing/i).first().waitFor()
    await shot('missing')
  }
}
try {
  for (const [key,check] of Object.entries(screens)) {
    if(process.argv[2] && process.argv[2]!==key && !(process.argv[2]==='projects' && key==='projectfiles')) continue
    try {
      if(key==='projects') clone()
      if(key==='projectfiles'){
        local('factory/project',{id:'chalk',repos:siblings,shown:true})
        if(!local('snapshot').pinnedRepos.includes('chalk')) throw Error()
      }
      if(key==='sleep') prepare()
      if(key==='clutter') failedId=await failure()
    } catch {
      console.log(key,'fixture unavailable')
      if(key==='projectfiles' || key==='projects') {
        stats.grouped=false
        save()
        continue
      }
    }
    for (const view of ['phone','desktop']) {
      const prefix=out+'/'+view+'-'
      let page
      try {
        page=await openApp(browser,view==='phone')
        await check(page,k=>capture(page,prefix+k+'.png'),stats[view]??={})
        console.log(key,view,'observed')
      } catch {
        console.log(key,view,'unverified')
        if(page) await capture(page,prefix+key+'error.png').catch(()=>{})
      } finally { save(); await page?.context().close() }
    }
  }
} finally { await browser.close() }
