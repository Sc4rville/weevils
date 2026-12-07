// weevils compare: one before/after a phone can read at a glance (docs/foryou.md). Two pictures → one image: the two
// states side by side on a calm, even ground (stacked when the captures are wide, so each stays readable on a phone),
// each a fine mockup (small radius, a hairline edge, one soft clean shadow) under a plain bold « Before » / « After »
// in weevils' type, both at the same scale, cropped and zoomed on what changed. Two clips → one clip laid out the same
// way, both playing at once (the shorter one holds its last frame). The output name ends in .compare.png /
// .compare.mp4: `weevils show` knows a before/after made this way. Uses the same playwright-core as `weevils capture`
// (server/capture.mjs) and ffmpeg for clips. The layout is fixed (shared/compare-layout.ts): For you finds the two frames
// from the picture's size and floats them on the post's colour, without the ground.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { browser } from './picture.mjs'
import { COMPARE, UNEVEN_MARK } from '../shared/compare-layout.ts'

export { browser }

export const USAGE = 'usage: weevils compare <before.png|.mp4|.mmd> <after.png|.mp4|.mmd> <out.compare.png|.mp4> [--crop x,y,w,h] [--crop-before x,y,w,h] [--crop-after x,y,w,h] [--layout auto|stack|side] [--lang en|fr]'
/** The calm ground: an even, neutral light grey (no warmth, no texture), like a studio backdrop. */
export const CALM = '#e6e6e4'
/** The two words, in the app's language (WEEVILS_LANG, given by `weevils compare`; --lang wins). */
// i18n-ignore: the labels drawn into the picture, both languages here
export const LABELS = { en: { before: 'Before', after: 'After' }, fr: { before: 'Avant', after: 'Après' } }
export const labelsFor = (lang) => LABELS[String(lang ?? '').slice(0, 2).toLowerCase()] ?? LABELS.en

/** "x,y,w,h" in the source's pixels → a box, or undefined. */
export function parseCrop(s) {
  if (!s) return undefined
  const n = String(s).split(',').map(Number)
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v) || v < 0) || !n[2] || !n[3]) throw new Error(`bad crop « ${s} » (x,y,w,h in pixels)`)
  return { x: n[0], y: n[1], w: n[2], h: n[3] }
}

/** A crop must fit in its source: said plainly, with the source's size, before any drawing. */
export function checkCrop(c, size, which) {
  if (c.x + c.w > size.w || c.y + c.h > size.h) throw new Error(`the ${which} crop ${c.x},${c.y},${c.w},${c.h} goes past its ${size.w}×${size.h} source`)
  return c
}

/** Side by side unless the captures are wide (a desktop shot, a thin strip): then stacked, so each stays big enough. */
export function layoutFor(a, b, asked = 'auto') {
  if (asked === 'stack' || asked === 'side') return asked
  return a.h / a.w >= 0.75 && b.h / b.w >= 0.75 ? 'side' : 'stack'
}


/** Each frame's box on the page: both at one scale (the larger crop fills the column), so the two read alike. */
export function frameBoxes(frames, layout) {
  const W = COMPARE[layout].column
  const s = W / Math.max(...frames.map((f) => f.crop.w))
  return frames.map((f) => ({ ...f, s, bw: Math.round(f.crop.w * s), bh: Math.round(f.crop.h * s) }))
}

/** The page that draws the image. `hole`: the frames are left empty (a clip plays there), `mask`: only their shapes. */
export function comparePage(frames, layout, { lang = 'en', hole = false, mask = false } = {}) {
  const words = labelsFor(lang)
  const { pad, label } = COMPARE
  // Two frames of different sizes: one more pixel on the right says so to For you (shared/compare-layout.ts).
  const uneven = frames[0].bw !== frames[1].bw || frames[0].bh !== frames[1].bh ? UNEVEN_MARK : 0
  const frame = (f) => {
    const img = hole || mask ? '' : `<img src="${f.src}" style="width:${Math.round(f.w * f.s)}px;left:${-Math.round(f.crop.x * f.s)}px;top:${-Math.round(f.crop.y * f.s)}px">`
    return `<figure><figcaption>${words[f.kind]}</figcaption><div class="frame" data-kind="${f.kind}" style="width:${f.bw}px;height:${f.bh}px">${img}</div></figure>`
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:${mask ? '#000' : CALM};font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Liberation Sans',Helvetica,Arial,system-ui,sans-serif;color:#17171a;display:inline-block;-webkit-font-smoothing:antialiased}
main{display:flex;flex-direction:${layout === 'side' ? 'row' : 'column'};align-items:flex-start;gap:${COMPARE[layout].gap}px;padding:${pad.top}px ${pad.x + uneven}px ${pad.bottom}px ${pad.x}px}
figure{margin:0;display:flex;flex-direction:column;gap:${label.gap}px}
figcaption{font-size:${label.size}px;height:${label.size}px;line-height:1;white-space:nowrap;font-weight:700;letter-spacing:-.015em;padding-left:2px${mask ? ';visibility:hidden' : ''}}
.frame{position:relative;overflow:hidden;border-radius:12px;background:${mask ? '#fff' : hole ? '#111' : '#fff'};${mask ? '' : 'box-shadow:0 0 0 1px rgb(20 20 24 / .07),0 1px 2px rgb(20 20 24 / .06),0 16px 36px -14px rgb(20 20 24 / .32)'}}
.frame img{position:absolute;max-width:none;display:block}
</style></head><body><main>${frames.map(frame).join('')}</main></body></html>`
}

const isDiagram = (f) => /\.(mmd|mermaid)$/i.test(f)
const isVideo = (f) => /\.(mp4|webm|mov|m4v)$/i.test(f)
const probe = (f) => {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'default=nw=1', f], { encoding: 'utf8' })
  const v = (k) => Number((out.match(new RegExp(`^${k}=([\\d.]+)`, 'm')) ?? [])[1])
  return { w: v('width'), h: v('height'), d: v('duration') || 0 }
}

const cropOf = (o, i, size) => checkCrop((i ? o.cropAfter : o.cropBefore) ?? o.crop ?? { x: 0, y: 0, w: size.w, h: size.h }, size, i ? 'after' : 'before')

/** Draws a page from a file next to nothing (the pictures load from disk, no copy in memory) and shoots its body. */
async function shoot(page, html, out, tmp) {
  const file = path.join(tmp, `page-${Math.random().toString(36).slice(2)}.html`)
  fs.writeFileSync(file, html)
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => [...document.images].every((i) => i.complete))
  // Whole CSS pixels, so the picture's size is even at ×2 (a clip needs it).
  await page.evaluate(() => { const r = document.body.getBoundingClientRect(); document.body.style.width = `${Math.ceil(r.width)}px`; document.body.style.height = `${Math.ceil(r.height)}px` })
  await page.locator('body').screenshot({ path: out })
  return page.evaluate(() => [...document.querySelectorAll('.frame')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }))
}

async function images(before, after, out, o) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-compare-'))
  const b = await browser()
  try {
    const page = await b.newPage({ deviceScaleFactor: COMPARE.scale })
    const sizes = []
    for (const f of [before, after]) {
      await page.goto(pathToFileURL(f).href)
      sizes.push(await page.evaluate(() => { const i = document.querySelector('img'); return { w: i.naturalWidth, h: i.naturalHeight } }))
    }
    const frames = [before, after].map((f, i) => ({ kind: i ? 'after' : 'before', src: pathToFileURL(f).href, w: sizes[i].w, h: sizes[i].h, crop: cropOf(o, i, sizes[i]) }))
    const layout = layoutFor(frames[0].crop, frames[1].crop, o.layout)
    await shoot(page, comparePage(frameBoxes(frames, layout), layout, { lang: o.lang }), out, tmp)
  } finally {
    await b.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

async function clips(before, after, out, o) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-compare-'))
  try {
    const src = [before, after].map((f) => ({ f, ...probe(f) }))
    const frames = src.map((s, i) => ({ kind: i ? 'after' : 'before', w: s.w, h: s.h, crop: cropOf(o, i, s) }))
    const layout = layoutFor(frames[0].crop, frames[1].crop, o.layout)
    const boxed = frameBoxes(frames, layout)
    // The still parts drawn once: the ground with its labels and the frames' shadows, and a mask of the frames' shapes.
    const K = COMPARE.scale
    let boxes
    const b = await browser()
    try {
      const page = await b.newPage({ deviceScaleFactor: K })
      boxes = await shoot(page, comparePage(boxed, layout, { lang: o.lang, hole: true }), path.join(tmp, 'ground.png'), tmp)
      await shoot(page, comparePage(boxed, layout, { lang: o.lang, mask: true }), path.join(tmp, 'mask.png'), tmp)
    } finally {
      await b.close()
    }
    const px = boxes.map((r) => ({ x: Math.round(r.x * K), y: Math.round(r.y * K), w: Math.round(r.w * K), h: Math.round(r.h * K) }))
    const ground = probe(path.join(tmp, 'ground.png'))
    // Both play at once from the start; the shorter one holds its last frame, and the end holds a beat.
    const dur = Math.max(...src.map((s) => s.d)) + 0.6
    const vf = [
      ...src.map((s, i) => `[${i + 1}:v]crop=${frames[i].crop.w}:${frames[i].crop.h}:${frames[i].crop.x}:${frames[i].crop.y},scale=${px[i].w}:${px[i].h},setsar=1,fps=30,format=rgba[v${i}]`),
      `color=c=black:s=${ground.w}x${ground.h}:r=30,format=rgba[c]`,
      '[c][v0]overlay=' + `${px[0].x}:${px[0].y}:eof_action=repeat[c1]`,
      '[c1][v1]overlay=' + `${px[1].x}:${px[1].y}:eof_action=repeat[c2]`,
      '[3:v]format=gray[m]',
      '[c2][m]alphamerge[clips]',
      '[0:v]format=rgba[g]',
      '[g][clips]overlay=0:0,format=yuv420p[out]',
    ].join(';')
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-framerate', '30', '-i', path.join(tmp, 'ground.png'), '-i', before, '-i', after, '-loop', '1', '-framerate', '30', '-i', path.join(tmp, 'mask.png'),
      '-filter_complex', vf, '-map', '[out]', '-t', dur.toFixed(2), '-an', '-r', '30', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error('ffmpeg could not put the two clips together')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [before, after, out, ...args] = process.argv.slice(2)
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined }
  try {
    if (!before || !after || !out) throw new Error(USAGE)
    if (!/\.compare\.(png|mp4)$/i.test(out)) throw new Error('the output name ends in .compare.png or .compare.mp4')
    if (isDiagram(before) !== isDiagram(after)) throw new Error('two diagrams (.mmd) or two pictures, not one of each')
    if ((!isDiagram(before) && isVideo(before) !== isVideo(after)) || isVideo(before) !== /\.mp4$/i.test(out)) throw new Error('two pictures → .compare.png, two clips → .compare.mp4')
    const o = { crop: parseCrop(opt('crop')), cropBefore: parseCrop(opt('crop-before')), cropAfter: parseCrop(opt('crop-after')), layout: opt('layout') ?? 'auto', lang: opt('lang') ?? process.env.WEEVILS_LANG ?? 'en' }
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
    if (isDiagram(before) && isDiagram(after)) {
      // Two backend diagrams (server/diagram.mjs), drawn first, then laid side by side like two screens.
      const { renderDiagram } = await import('./diagram.mjs')
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-compare-'))
      try {
        const [b, a] = await Promise.all([[before, 'before'], [after, 'after']].map(([f, k]) => renderDiagram(path.resolve(f), path.join(tmp, `${k}.png`), { lang: o.lang })))
        await images(b, a, path.resolve(out), { ...o, layout: o.layout === 'auto' ? 'side' : o.layout })
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
      console.log(path.resolve(out))
      process.exit(0)
    }
    await (isVideo(before) ? clips : images)(path.resolve(before), path.resolve(after), path.resolve(out), o)
    console.log(path.resolve(out))
  } catch (e) {
    console.error(`weevils compare: ${e.message}`)
    process.exit(1)
  }
}
