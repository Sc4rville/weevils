// Display the evidence from the same run as the journey. No external requests.
const criticNames = {ceo:'Busy CEO',clicks:'Click counter',design:'Designer',compare:'Comparator',skim:'Newcomer'}
const frequency = ['','Setup or preferences','Navigating work','Each request or result']
const routes = {send:'Send a request',result:'See the result card',session:'Open a session',theme:'Switch theme','connect-claude':'Connect Claude','connect-codex':'Connect Codex'}
const label = key => (key.startsWith('mac-')?'Mac · ':'')+data[key].result.version
function add(parent,tag,copy,cls) {
  const item=document.createElement(tag)
  if(copy)item.textContent=copy
  if(cls)item.className=cls
  parent.append(item)
  return item
}
function picture(parent,path,alt,target=path,rect) {
  const b=add(parent,'button')
  b.type='button'
  b.onclick=()=>open(target,rect)
  const img=add(b,'img')
  img.loading='lazy'
  img.src=path
  img.alt=alt
  return b
}
function evidence(parent,item,secondary=false) {
  const {role,image,full,rect,why,fix,channel,frame}=item
  const body=add(parent,'div',null,'issue')
  const crop=add(body,'div',null,'crop')
  picture(crop,image,'Open the full screenshot',full,rect)
  add(crop,'small','x '+rect.x+' · y '+rect.y+' · '+rect.width+' × '+rect.height+' px')
  const words=add(body,'div')
  const position=/^(phone|desktop)-/.test(frame)?frame.replace('phone-','iPhone · ').replace('desktop-','Desktop · '):'Live view'
  add(words,'small',criticNames[role]+' · '+label(channel)+' · '+position+(item.peer?' · '+item.peer:'')+(secondary?' · '+item.severity:''))
  add(words,'p',why,'why')
  const action=add(words,'p',null,'action')
  add(action,'strong','Fix  ')
  action.append(fix)
}
function renderCritics(){
  const panel=$('critics')
  panel.replaceChildren()
  const records = all.flatMap(x=>Object.values(x.critics))
  const reviewed = records.filter(x=>x==='reviewed').length
  const partial = records.filter(x=>x==='partial').length
  add(panel,'h2','What a real person would hate')
  add(panel,'p',ranked.length+' issues · '+reviewed+' of '+records.length+' reviews complete'+(partial?' · '+partial+' partial':''),'hint')
  const meta=document.createElement('details')
  add(meta,'summary','How the ranking works')
  add(meta,'p','Each cause appears once. Severity (would-quit 3, annoying 2, cosmetic 1) × expected exposure (each request 3, navigation 2, setup 1). Exposure is estimated, not usage data. If scores tie, severity wins, then the number of distinct critics. Tap any crop for the full screenshot.')
  for(const [k,v] of Object.entries(data))add(meta,'p',label(k)+' · '+Object.entries(v.critics).map(([role,value])=>criticNames[role]+' — '+value).join(' · '),'hint')
  const links=add(panel,'nav')
  for(const [id,title] of [['taps','Tap counts'],['peers','Comparisons'],['journey','Journey']]){
    const b=add(links,'button',title)
    b.onclick=()=>$(id).scrollIntoView()
  }
  panel.append(meta)
  const first=add(panel,'div')
  const more=add(panel,'details')
  if(ranked.length>10)add(more,'summary','Show '+(ranked.length-10)+' more issues')
  else more.hidden=true
  ranked.forEach(({items,frequency:f,score},i)=>{
    const row=add(i<10?first:more,'article')
    const h=add(row,'h3')
    add(h,'span',String(i+1).padStart(2,'0')+' · '+items[0].severity,items[0].severity==='would-quit'?'fail':'')
    add(h,'small',frequency[f]+' · '+score+'/9')
    evidence(row,items[0])
    if(items.length>1){
      const rest=add(row,'details')
      add(rest,'summary', 'More evidence ('+(items.length-1)+')')
      items.slice(1).forEach(item=>evidence(rest,item,true))
    }
  })
  const taps=add(panel,'section')
  taps.id='taps'
  add(taps,'h2','Tap counts')
  add(taps,'p','iPhone · Starting in the thread, or on Welcome for AI connections with existing sign-ins. Typing and scrolling excluded. A visible card can still lack the result.','hint')
  for(const [k,v] of Object.entries(data)){
    if(!Object.keys(v.routes).length)continue
    add(taps,'h3',label(k))
    for(const [task,title] of Object.entries(routes)){
      const path=v.routes[task], n=path?.taps.length
      const row=add(taps,'div',null,'route')
      add(row,'strong',path?(path.complete?n.toString():n+'+'): '—', n>2?'fail':'')
      const desc=add(row,'div')
      add(desc,'div',title+(n>2?' · Over two taps':''))
      add(desc,'small',path?path.taps.map(t=>t.replace('Connect claude','Connect Claude').replace('Connect codex','Connect Codex')).join(' → ')+(path.complete?'':' · incomplete'):'Not observed')
      if(n>2){
        const issue=ranked.flatMap(g=>g.items).find(x=>x.channel===k&&x.role==='clicks'&&x.cause===task+'-route')
        if(issue)add(desc,'p',issue.fix)
      }
    }
  }
  const peers=add(panel,'section')
  peers.id='peers'
  add(peers,'h2','Side by side')
  add(peers,'p','The comparator judged the visible iPhone screens against the publishers’ App Store images. Competitor apps were not run live.','hint')
  const comparisons=ranked.flatMap(g=>g.items).filter(x=>x.peer)
    .sort((a,b)=>a.peer.localeCompare(b.peer)||a.channel.localeCompare(b.channel))
  for(const item of comparisons){
    const row=add(peers,'details')
    add(row,'summary',item.peer+' · '+label(item.channel)+' · weevils '+item.verdict)
    const pair=add(row,'div',null,'pair')
    picture(pair,item.full,'weevils')
    picture(pair,item.example,item.peer)
    add(row,'p',item.why)
    add(row,'p',item.fix)
    const source=add(row,'a',item.peer+' on the App Store')
    source.href=item.source
    source.target='_blank'
    source.rel='noopener noreferrer'
  }
  if(!comparisons.length)add(peers,'p','No comparison available for this run.')
}
renderCritics()
