import fs from 'node:fs'
import { findings as namedChecks, frames, previousChecks } from './findings.mjs'
import { collect, rank } from './rank.mjs'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { area, views, roles, names, read } from '../evidence.mjs'

const channels = ['release','next','mac-release','mac-next']
const images = views.flatMap(v => names.map(n => v+'-'+n))
const proofImages = views.flatMap(v => [...new Set(Object.values(frames).flat())].map(n=>v+'-'+n))
const allImages = [...new Set([...images,...proofImages])]
const baseline = area+'/baseline'
const exists = fs.existsSync

// Approval refers to one reviewed run, never "latest".
export function approve(id) {
  const dir = area+'/runs/'+id
  const active = channels.filter(c => exists(dir+'/'+c+'/run.json'))
  if (!active.length) throw Error('Run not found')
  for (const c of active) {
    const checks = JSON.parse(read(dir+'/'+c+'/checks.json','{}'))
    if (!images.filter(i => !i.endsWith('-failure')).every(i => checks[i] === 'ok' && exists(dir+'/'+c+'/'+i+'.png')))
      throw Error('Incomplete screen set')
  }
  for (const c of active) {
    const dest = baseline+'/'+c
    fs.mkdirSync(dest, {recursive:true})
    for (const i of allImages) {
      const file = dir+'/'+c+'/'+i+'.png'
      if (exists(file)) fs.copyFileSync(file, dest+'/'+i+'.png')
      else fs.rmSync(dest+'/'+i+'.png',{force:true})
    }
    fs.writeFileSync(dest+'/approved',id)
  }
}
function compare(before, now, file) {
  const [a,b] = [before, now].map(f => PNG.sync.read(fs.readFileSync(f)))
  const width = Math.max(a.width,b.width), height = Math.max(a.height,b.height)
  function pad(image) {
    const canvas = new PNG({width,height})
    PNG.bitblt(image,canvas,0,0,image.width,image.height,0,0)
    return canvas.data
  }
  const diff = new PNG({width,height})
  const count = pixelmatch(pad(a),pad(b),diff.data,width,height,{threshold:0.14,alpha:0.38,diffColor:[224,32,89]})
  fs.writeFileSync(file, PNG.sync.write(diff))
  return {count, percent: (100*count/(width*height)).toFixed(2)}
}
export function render(id, publish = false) {
  const output = publish ? area+'/report' : area+'/runs/'+id+'/report'
  const data = {}
  const dir = area+'/runs/'+id
  if (!exists(dir)) throw Error('Run not found')
  const staging = area+'/build-'+id
  fs.mkdirSync(staging, {recursive:true})
  let changed = 0
  const observations = []
  for (const channel of channels) {
    const src = dir+'/'+channel
    if (!exists(src+'/run.json')) continue
    const base = baseline+'/'+channel
    const approved = read(base+'/approved')
    const ref = approved ? base : channel.endsWith('next') ? dir+'/'+channel.replace('next','release') : ''
    const result = JSON.parse(read(src+'/run.json'))
    const checks = JSON.parse(read(src+'/checks.json','{}'))
    const shots = {}, testers = {}
    for (const i of allImages) {
      const file = i+'.png'
      if (!exists(src+'/'+file)) continue
      const path = channel+'-'+file
      fs.copyFileSync(src+'/'+file,staging+'/'+path)
      const shot = shots[i] = {path, ok:checks[i]==='ok'}
      if (ref && exists(ref+'/'+file)) {
        shot.diff = compare(ref+'/'+file,src+'/'+file,staging+'/diff-'+path)
        if (approved) {
          fs.copyFileSync(ref+'/'+file,staging+'/ref-'+path)
          if (shot.diff.count) changed++
        }
      }
    }
    for (const r of roles) {
      const notes = []
      const status = read(src+'/'+r+'.status')
      for (const line of read(src+'/'+r+'.jsonl').split('\n').filter(Boolean)) {
        const {name,note} = JSON.parse(line)
        if (!new RegExp('^'+r+'-\\d{2}$').test(name) || !exists(src+'/'+name+'.png')) continue
        const path = channel+'-'+name+'.png'
        fs.copyFileSync(src+'/'+name+'.png',staging+'/'+path)
        // The note describes the pixels Opus just saw. A transient warning can
        // disappear by the time the model has finished writing the note.
        const prev = r+'-'+String(Number(name.split('-')[1])-1).padStart(2,'0')+'.png'
        if (exists(src+'/'+prev)) fs.copyFileSync(src+'/'+prev,staging+'/'+channel+'-'+prev)
        notes.push({note,path,seen:exists(src+'/'+prev) ? channel+'-'+prev : path})
      }
      testers[r] = {status,notes}
    }
    const fields = Object.fromEntries(views.map(v => [v,JSON.parse(read(src+'/'+v+'-fields.json','null'))]))
    const {routes,critics,findings} = collect(src,channel,staging)
    observations.push(...findings)
    const named=namedChecks(src)
    const previous=previousChecks(area+'/runs',id,channel,named)
    data[channel] = {result,checks,approved,shots,testers,fields,routes,critics,previous,findings:named}
  }
  const json = JSON.stringify({id,data,ranked:rank(observations)}).replaceAll('<','\\u003c')
  const view = ['critique-view.js','checks-view.js'].map(name=>read(new URL('./'+name,import.meta.url))).join('\n')
  const template = read(new URL('./report.html',import.meta.url)).replace('/*CRITICS*/',()=>view)
  if (!template || !Object.keys(data).length) throw Error('No results')
  fs.writeFileSync(staging+'/index.html',template.replace('/*RESULTS*/',()=>json))
  if (exists(output)) fs.renameSync(output,staging+'-old')
  fs.renameSync(staging,output)
  fs.rmSync(staging+'-old',{recursive:true,force:true})
  return changed
}
