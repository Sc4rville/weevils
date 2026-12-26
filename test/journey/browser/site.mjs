// Run before credentials arrive. The public site serves HTML to browsers and
// the bootstrap to curl. Preview the actual get server in the signed next build.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { chromium, devices } from 'playwright'
import { disposable, out } from './live.mjs'

disposable()
fs.mkdirSync(out,{recursive:true})
const channel=process.argv[2]
if(!['release','next'].includes(channel))throw Error()
const site={channel}
const save=()=>fs.writeFileSync(out+'/site.json',JSON.stringify(site))
let origin='https://tryweevils.com', server
if(channel==='next'){
  const get=await import(homedir()+'/weevils/get/server.mjs')
  server=get.createServer(get.config({})).server
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  origin='http://127.0.0.1:'+server.address().port
}

function measure(phase) {
  const box=el=>el.getBoundingClientRect()
  const phone=document.querySelector(phase==='voice'?'#v-b':'#stage .phone')
  const stage=box(phone.closest('.stage,.vstage'))
  const rect=box(phone), screen=box(phone.querySelector('.scr')), app=box(phone.querySelector('.ap'))
  const island=phone.querySelector('.isl')
  const round=Math.round
  // Only ink under the cutout counts. A bar spanning the frame is fine.
  let overlap=0
  if(island){
    const mask=box(island)
    const nodes=document.createTreeWalker(phone,NodeFilter.SHOW_TEXT)
    for(let n=nodes.nextNode();n;n=nodes.nextNode()){
      if(!n.textContent.trim() || !n.parentElement.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
      const range=document.createRange()
      range.selectNodeContents(n)
      for(const r of range.getClientRects()){
        const l=Math.max(mask.left,r.left), t=Math.max(mask.top,r.top)
        const w=Math.min(mask.right,r.right)-l,h=Math.min(mask.bottom,r.bottom)-t
        if(w>1&&h>1&&document.elementFromPoint(l+w/2,t+h/2)===island)overlap=Math.max(overlap,round(w))
      }
    }
  }
  return {
    width:round(rect.width), height:round(rect.height), top:round(rect.top),
    offset:round((rect.left+rect.right-stage.left-stage.right)/2),
    viewport:round((rect.left+rect.right-innerWidth)/2),
    clipped:rect.left<0 || rect.right>innerWidth || rect.top<0 || rect.bottom>innerHeight,
    fit:['left','right','top','bottom'].every(k=>Math.abs(screen[k]-app[k])<=2),
    overlap
  }
}
async function scan(browser,width,height,view){
  const page=await browser.newPage({
    ...(width===390?devices['iPhone 13']:{}),viewport:{width,height},deviceScaleFactor:1,
    locale:'en-US',reducedMotion:'reduce',acceptDownloads:false,serviceWorkers:'block'
  })
  page.setDefaultTimeout(10000)
  const name=key=>out+'/'+view+'-'+key+(width===768?'tablet':'')+'.png'
  const shot=async key=>{
    if(new URL(page.url()).origin!==origin || /#k=|sk-ant-|\S+@\S+\.\w+|[\w-]{35,}/i.test(await page.locator('body').innerText()))throw Error()
    await page.screenshot({path:name(key),animations:'disabled',caret:'hide'})
  }
  try{
    await page.goto(origin)
    await page.evaluate(()=>document.fonts.ready)
    const info=site[width]={}
    for(const [key,id] of [['hero','hero'],['voice','voice'],['mockup','iface']]){
      await page.locator('#'+id).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      if(key!=='hero')await page.locator(key==='voice'?'#vb-rep':'#p-sess .strip').waitFor({state:'visible'})
      await page.waitForTimeout(600)
      await shot(key)
      if(key!=='hero')info[key]=await page.evaluate(measure,key)
      save()
    }
    if(width===768)return
    await page.locator('#install').click()
    const command=page.locator('.install > .cmd:visible code').first()
    await command.waitFor()
    if(!/^curl -fsSL https:\/\/[a-z0-9.-]+ \| sh$/.test(await command.innerText()))throw Error()
    await page.waitForTimeout(700)
    await shot('install')
    const summary=page.getByText('What does this do?',{exact:true})
    info.fold=await summary.evaluate(el=>!el.closest('details').open)
    await summary.click()
    await page.locator('.install details[open] ul').scrollIntoViewIfNeeded()
    await shot('explained')
    save()
  } finally { await page.close() }
}
const browser=await chromium.launch()
try {
  for(const size of [[390,844,'phone'],[768,1024,'desktop'],[1440,900,'desktop']]){
    try { await scan(browser,...size) } catch { /* Missing frames stay unknown. */ }
  }
} finally { await browser.close(); server?.close() }
