import fs from 'node:fs'
import { PNG } from 'pngjs'
import { references } from './references.mjs'
import { exposure, severity, valid, personas, groups } from './rubric.mjs'

function read(file) {
  try { return JSON.parse(fs.readFileSync(file,'utf8')) }
  catch { return null }
}
const frames = new Set(['phone','desktop'].flatMap(view => Object.values(groups).flat().map(k=>view+'-'+k)))
function crop(file,box,dest) {
  const img = PNG.sync.read(fs.readFileSync(file))
  const [x,y,right,bottom] = box.map((n,i)=>Math.round(n*(i%2 ? img.height : img.width)/1000))
  const width = right-x, height = bottom-y
  if (width<1 || height<1) throw Error()
  const cut = new PNG({width,height})
  PNG.bitblt(img,cut,x,y,width,height,0,0)
  fs.writeFileSync(dest, PNG.sync.write(cut))
  return {x,y,width,height}
}
export function collect(src,channel,staging) {
  const routes = read(src+'/routes.json') || {}
  const critics = {}, findings = []
  for (const role of Object.keys(personas)) {
    const file = read(src+'/'+role+'.json')
    critics[role] = file?.state || 'unavailable'
    if (!Array.isArray(file?.issues)) continue
    for (const row of file.issues) {
      if (!valid(row) || typeof row.frame!=='string') continue
      const {cause,severity,frame,why,fix,box,verdict,peer} = row
      if (!frames.has(frame) && !new RegExp('^'+role+'-\\d{2}$').test(frame)) continue
      const full = channel+'-'+frame+'.png'
      const image = channel+'-crop-'+findings.length+'.png'
      const source = src+'/'+frame+'.png'
      if (!fs.existsSync(source)) continue
      let rect
      try { rect = crop(source,box,staging+'/'+image) }
      catch { critics[role] = 'partial'; continue }
      if (!fs.existsSync(staging+'/'+full)) fs.copyFileSync(source,staging+'/'+full)
      const item = {cause,severity,channel,role,frame,why,fix,image,full,rect}
      if (role==='compare' && Object.hasOwn(references,peer) && references[peer].frame===frame &&
          ['better','equal','worse'].includes(verdict)) {
        const name = ['png','jpg'].map(ext=>'reference-'+peer+'.'+ext).find(f=>fs.existsSync(src+'/'+f))
        if (name) {
          fs.copyFileSync(src+'/'+name,staging+'/'+channel+'-'+name)
          Object.assign(item,{peer,verdict,source:references[peer].source,example:channel+'-'+name})
        }
      }
      findings.push(item)
    }
  }
  return {routes,critics,findings}
}

export function rank(findings) {
  const byCause = new Map()
  for (const issue of findings) {
    // Keep distinct layout defects on different screens. The same complaint
    // about a result stays together across phone, desktop and both versions.
    const local = ['overflow','contrast','alignment','small-targets','empty-space']
    const frame = issue.frame.replace(/^(?:phone|desktop)-/,'')
    const key = local.includes(issue.cause) ? issue.cause+'-'+frame : issue.cause
    if (!byCause.has(key)) byCause.set(key,[])
    byCause.get(key).push(issue)
  }
  return Array.from(byCause.values(),items=>{
    const cause = items[0].cause
    items.sort((a,b)=>severity[b.severity]-severity[a.severity] ||
      Number(b.channel.endsWith('next'))-Number(a.channel.endsWith('next')))
    const weight = severity[items[0].severity]
    const voices = new Set(items.map(item=>item.role)).size
    return {cause,items,voices,weight,frequency:exposure[cause],score:weight*exposure[cause]}
  }).sort((a,b)=>b.score-a.score || b.weight-a.weight || b.voices-a.voices || a.cause.localeCompare(b.cause))
}
