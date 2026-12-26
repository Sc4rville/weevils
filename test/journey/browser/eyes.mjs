// A vision-only transport for Microsoft's Playwright MCP. Opus gets pixels
// after each interaction. No URL, accessibility tree, scripts or file access.
import { createConnection } from '@playwright/mcp'
import { chromium } from 'playwright'
import { createInterface } from 'node:readline'
import { appendFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { disposable, openApp, out, capture } from './live.mjs'

import { galleries } from './first-use.mjs'
import { groups, personas } from './rubric.mjs'
import { references, referenceImage } from './references.mjs'

disposable()
const role = process.argv[2]
const review = {
  ...galleries,
  access:['access'], requests:['requests','expanded'],
  feedreview:['feed','clutter','invoice','missing']
}
const focused = Object.hasOwn(review,role)
const critic = focused || Object.hasOwn(personas,role)
if (!critic && !['mac','mobile','fr'].includes(role)) process.exit(1)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await openApp(browser, !['mac','design'].includes(role))
// Once signed in, critics may browse this local app but never submit changes.
if (critic) await page.context().route('**/*', route =>
  ['GET','HEAD'].includes(route.request().method()) ? route.fallback() : route.abort())
const server = await createConnection({ capabilities: ['vision'], browser: { isolated: false }, codegen: 'none' }, async () => page.context())
let n = 0
const allowed = new Set(['browser_mouse_click_xy', 'browser_mouse_wheel', 'browser_mouse_move_xy'])
const calls = new Set()
function send(message) { process.stdout.write(JSON.stringify(message) + '\n') }
function answer(id, result) { send({ jsonrpc: '2.0', id, result }) }
const text = text => ({type:'text',text})
function seen(name) { appendFileSync(out+'/.'+role+'-seen',name+'\n') }
async function gallery(id, part) {
  const content = []
  const add = name => {
    if (!existsSync(out+'/'+name+'.png')) return
    content.push(text(name),{type:'image',mimeType:'image/png',data:readFileSync(out+'/'+name+'.png').toString('base64')})
  }
  if (focused) {
    if (!['phone','desktop'].includes(part)) return answer(id,{isError:true,content:[]})
    for (const key of review[role][part]??review[role]) add(part+'-'+key)
    if (!content.length) return answer(id,{isError:true,content:[]})
  } else if (part==='benchmarks' && role==='compare') {
    for (const [name,ref] of Object.entries(references)) {
      try {
        const image = await referenceImage(name)
        const ext = image.mimeType==='image/png' ? 'png' : 'jpg'
        writeFileSync(out+'/reference-'+name+'.'+ext,Buffer.from(image.data,'base64'))
        add(ref.frame)
        content.push(text(name+' · App Store'),image)
        seen(name)
      } catch { content.push(text(name+' unavailable, skip')) }
    }
  } else {
    const [device,step] = String(part).split('-')
    if (!['phone','desktop'].includes(device) || !Object.hasOwn(groups,step)) return answer(id,{isError:true,content:[]})
    for (const key of groups[step]) add(device+'-'+key)
  }
  seen(part)
  answer(id,{content:content.length ? content : [text('No images available')]})
}
async function view(id, note) {
  const name = role + '-' + String(++n).padStart(2, '0')
  const bytes = await capture(page, out + '/' + name + '.png')
  if (note && note.length <= 280 && !/https?:|@|#k=|sk-ant-|[\w-]{35,}/i.test(note)) {
    appendFileSync(out + '/' + role + '.jsonl', JSON.stringify({ name, note }) + '\n')
  }
  if (critic) seen(name)
  answer(id, { content: [...(critic?[text(name)]:[]),{ type: 'image', data: bytes.toString('base64'), mimeType: 'image/png' }] })
}
const transport = {
  async start() {},
  async close() {},
  async send(message) {
    if (message.result?.tools) {
      message.result.tools = message.result.tools.filter(t => allowed.has(t.name))
      if (critic) message.result.tools.push({
        name:'gallery',description:'See the captured journey frames for one part. Each name precedes its screenshot.',
        inputSchema:{type:'object',properties:{part:{type:'string',enum:focused?['phone','desktop']:['phone-start','phone-work','desktop-start','desktop-work',...(role==='compare'?['benchmarks']:[])]}},required:['part']}
      })
      if (focused) message.result.tools=message.result.tools.filter(t=>t.name==='gallery')
      else message.result.tools.push(
        { name: 'look', description: 'See the current screen in pixels.', inputSchema: { type: 'object', properties: {} } },
        ...(critic ? [] : [{ name: 'friction', description: 'Record a difficulty on the current screen, with a screenshot.', inputSchema:
          { type: 'object', properties: { note: { type: 'string', maxLength: 280 } }, required: ['note'] } }]) )
    }
    if (calls.delete(message.id)) await view(message.id)
    else send(message)
  },
}
await server.connect(transport)
try {
  for await (const line of createInterface({ input: process.stdin })) {
    const m = JSON.parse(line)
    if (m.method === 'tools/call') {
      const { name, arguments: args } = m.params
      if (n >= 24) break
      if (critic && name === 'gallery') {
        await gallery(m.id,args?.part)
        continue
      }
      if (focused) { answer(m.id,{isError:true,content:[]}); continue }
      if (name === 'look' || (!critic && name === 'friction')) {
        await view(m.id, name === 'friction' ? args?.note : undefined)
        continue
      }
      if (!allowed.has(name)) { answer(m.id, { isError: true, content: [] }); continue }
      calls.add(m.id)
    }
    transport.onmessage(m)
  }
} finally { await browser.close() }
