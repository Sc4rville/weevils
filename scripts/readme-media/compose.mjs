// Frames the demo captures as calm floating mockups (phone, laptop) for the README and the social preview.
// node compose.mjs [outdir]
import fs from 'node:fs'
import path from 'node:path'
import { playwright, ROOT, WORK } from './lib.mjs'
const pw = playwright()
const CAP = path.join(WORK, 'cap')
const out = process.argv[2] || path.join(WORK, 'out')
fs.mkdirSync(out, { recursive: true })
const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(CAP, f)).toString('base64')
const LOGO = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, 'public', 'branding', 'weevboss.svg')).toString('base64')
const FONT = 'file://' + path.join(ROOT, 'src', 'fonts', 'adwaita-sans-latin-normal.woff2')

const css = (dark) => `
@font-face { font-family: 'Adwaita Sans'; src: url(${FONT}) format('woff2'); font-weight: 100 900; }
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; font-family: 'Adwaita Sans', sans-serif; -webkit-font-smoothing: antialiased; }
.stage { position: relative; }
.phone { position: absolute; padding: var(--b); background: #0b0b0d; border-radius: calc(var(--w) * .16);
  box-shadow: 0 0 0 1px ${dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.10)'}, 0 calc(var(--w)*.12) calc(var(--w)*.22) calc(var(--w)*-.08) rgba(16,12,40,${dark ? '.75' : '.32'}), 0 calc(var(--w)*.03) calc(var(--w)*.06) calc(var(--w)*-.02) rgba(16,12,40,${dark ? '.5' : '.18'}); }
.screen { position: relative; overflow: hidden; border-radius: calc(var(--w) * .135); background: var(--top); }
.status { height: calc(var(--sw) * 47 / 390); display: flex; align-items: center; justify-content: space-between; padding: 0 calc(var(--sw)*.085) 0 calc(var(--sw)*.11);
  color: var(--ink); font-weight: 600; font-size: calc(var(--sw) * 15 / 390); letter-spacing: -.01em; }
.status i { display: inline-block; width: calc(var(--sw)*.07); height: calc(var(--sw)*.032); border: 1.2px solid var(--ink); border-radius: 3px; position: relative; opacity: .9 }
.status i::after { content: ''; position: absolute; inset: 1.5px; right: 25%; background: var(--ink); border-radius: 1px }
.island { position: absolute; top: calc(var(--sw) * 11 / 390); left: 50%; transform: translateX(-50%); width: calc(var(--sw) * .3); height: calc(var(--sw) * 30 / 390); background: #000; border-radius: 99px; }
.screen img { display: block; width: 100%; }
.laptop { position: absolute; }
.lid { background: #0b0b0d; border-radius: calc(var(--lw)*.022) calc(var(--lw)*.022) 0 0; padding: calc(var(--lw)*.018) calc(var(--lw)*.018) calc(var(--lw)*.026);
  box-shadow: 0 0 0 1px ${dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.10)'}; }
.lid img { display: block; width: 100%; border-radius: 3px; }
.base { position: relative; height: calc(var(--lw)*.021); margin: 0 calc(var(--lw)*-.06); border-radius: 0 0 calc(var(--lw)*.03) calc(var(--lw)*.03) / 0 0 calc(var(--lw)*.016) calc(var(--lw)*.016);
  background: linear-gradient(${dark ? '#4a4b52, #2a2b30' : '#e4e5ea, #b4b6be'}); box-shadow: 0 calc(var(--lw)*.05) calc(var(--lw)*.07) calc(var(--lw)*-.03) rgba(16,12,40,${dark ? '.75' : '.35'}); }
.base::before { content: ''; position: absolute; left: 50%; top: 0; transform: translateX(-50%); width: 16%; height: 45%; border-radius: 0 0 8px 8px; background: ${dark ? '#26272b' : '#a5a7b0'}; }
`

/** A phone at css width w, its screen a capture, with an iPhone status bar in the app's own top colour. */
const phone = (f, w, x, y, z = 1) => `<div class="phone" data-cap="${f}" style="--w:${w}px;--b:${Math.round(w * 0.032)}px;--sw:${w - 2 * Math.round(w * 0.032)}px;left:${x}px;top:${y}px;width:${w}px;z-index:${z}">
  <div class="screen"><div class="status"><span>9:41</span><i></i></div><div class="island"></div><img src="${img(f)}"></div></div>`
const laptop = (f, w, x, y) => `<div class="laptop" style="--lw:${w}px;left:${x}px;top:${y}px;width:${w}px"><div class="lid"><img src="${img(f)}"></div><div class="base"></div></div>`

/** Each phone's status bar takes the colour of its capture's first row; the text is black or white on it. */
const tint = `(() => Promise.all([...document.querySelectorAll('.phone')].map((p) => new Promise((ok) => {
  const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = 4; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const [r, gg, b] = g.getImageData(Math.round(im.width * .5), 1, 1, 1).data; const l = (0.2126*r + 0.7152*gg + 0.0722*b) / 255
    p.style.setProperty('--top', 'rgb(' + r + ',' + gg + ',' + b + ')'); p.style.setProperty('--ink', l > .55 ? '#000' : '#fff'); ok() }
  im.src = p.querySelector('.screen img').src }))))()`

async function render(name, w, h, body, dark, { bg = 'transparent', scale = 2 } = {}) {
  const b = await pw.chromium.launch()
  const page = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale })
  await page.setContent(`<!doctype html><html><head><style>${css(dark)} body{background:${bg}}</style></head><body><div class="stage" style="width:${w}px;height:${h}px">${body}</div></body></html>`)
  await page.evaluate(tint)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  const file = path.join(out, `${name}.png`)
  await page.screenshot({ path: file, omitBackground: bg === 'transparent' })
  await b.close()
  return file
}

for (const th of ['light', 'dark']) {
  const dark = th === 'dark'
  // Hero: the laptop shows For you with the session beside it; the phone, weevboss handing the work out.
  await render(`hero-${th}`, 880, 600, laptop(`desk-${th}.png`, 680, 56, 40) + phone(`home-${th}.png`, 206, 642, 104, 2), dark)
  // Feature pairs: two phones, side by side, calm.
  const pair = (a, b2) => phone(a, 262, 160, 22) + phone(b2, 262, 458, 22)
  await render(`say-${th}`, 880, 650, pair(`home-${th}.png`, `session-${th}.png`), dark)
  await render(`team-${th}`, 880, 650, pair(`side-${th}.png`, `ask-${th}.png`), dark)
  await render(`foryou-${th}`, 880, 650, pair(`foryou-${th}.png`, `foryou2-${th}.png`), dark)
}

// Social preview, 1280x640, on a solid ground (GitHub and link cards show no transparency).
const social = `<div style="position:absolute;left:84px;top:150px;width:560px">
  <div style="display:flex;align-items:center;gap:18px"><img src="${LOGO}" style="width:84px;height:84px"><span style="font-size:76px;font-weight:800;letter-spacing:-.045em;color:#111">weevils</span></div>
  <div style="margin-top:30px;font-size:50px;line-height:1.04;font-weight:750;letter-spacing:-.035em;color:#111">Your own AI team,<br>run from your phone.</div>
  <div style="margin-top:26px;font-size:23px;line-height:1.35;color:#2b2540;font-weight:450">One agent to talk to. Every machine you own.<br>Your AI subscriptions. Open source.</div>
</div>` + laptop('desk-light.png', 520, 680, 150) + phone('home-light.png', 172, 1036, 214, 2)
await render('social-preview', 1280, 640, social, false, { bg: '#efeaff', scale: 1 })
console.log('done', out)
