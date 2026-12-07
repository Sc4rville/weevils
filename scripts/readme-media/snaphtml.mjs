// node snaphtml.mjs <in.html> <out.png> [WxH] [scale]: a still of a local page (the made-up shop For you shows).
import { playwright } from './lib.mjs'
const pw = playwright()
const [inp, out, size='390x844', scale='3'] = process.argv.slice(2)
const [w,h]=size.split('x').map(Number)
const b = await pw.chromium.launch(); const p = await b.newPage({ viewport:{width:w,height:h}, deviceScaleFactor:Number(scale) })
await p.goto('file://'+inp); await p.waitForTimeout(500); await p.screenshot({ path: out, omitBackground: true }); await b.close(); console.log(out)
