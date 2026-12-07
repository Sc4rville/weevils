// Serves the built next app (next/dist) with a demo /api (demo.mjs): the real interface, made-up data.
// Unknown GETs answer {} and are logged. Started by make.sh.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { demo } from './demo.mjs'
import { ROOT, WORK, PORT } from './lib.mjs'

const DIST = path.join(ROOT, 'next', 'dist')
const MEDIA = path.join(WORK, 'media')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.ttf': 'font/ttf' }
const seen = new Set()

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  const p = u.pathname
  const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (p.startsWith('/api/')) {
    const theme = /demo_theme=(\w+)/.exec(req.headers.cookie || '')?.[1]
    const d = demo(theme)
    if (p === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      res.write(`event: version\ndata: ${d.snapshot.version}\n\n`)
      const iv = setInterval(() => res.write(': ping\n\n'), 15000)
      req.on('close', () => clearInterval(iv))
      return
    }
    if (p === '/api/me') return json({ authed: true })
    if (p === '/api/snapshot') return json(d.snapshot)
    if (p === '/api/foryou') return json(d.foryou)
    const fm = /^\/api\/foryou\/media\/([\w-]+)/.exec(p)
    if (fm) {
      const f = path.join(MEDIA, fm[1] + '.png')
      if (fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(fs.readFileSync(f)) }
      return json({}, 404)
    }
    const sm = /^\/api\/sessions\/([\w-]+)$/.exec(p)
    if (sm && d.details[sm[1]]) return json(d.details[sm[1]])
    if (req.method !== 'GET') return json({ ok: true })
    if (!seen.has(p)) { seen.add(p); console.log('unknown', p) }
    return json({})
  }
  let f = path.join(DIST, decodeURIComponent(p))
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' })
  res.end(fs.readFileSync(f))
}).listen(PORT, '127.0.0.1', () => console.log('demo on', PORT))
