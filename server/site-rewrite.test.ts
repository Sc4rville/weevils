import { describe, expect, it } from 'vitest'
import { pagePath, resourcePath, rewriteCss, rewriteHtml, rewritePage, siteShim } from './site-rewrite.ts'

const M = 'k3y4317.vps'

describe('a site’s page, rewritten for the frame', () => {
  it('puts the marker on the site’s own addresses: pages keep their path, the rest goes under the prefix', () => {
    const html = `<link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script>
<img src="/logo.png" srcset="/logo.png 1x, /logo@2x.png 2x"><a href="/settings?tab=1#top">s</a><form action="/login" method="post"></form>
<img src='http://localhost:4317/x.png'><a href=/bare>b</a>`
    const out = rewriteHtml(html, M)
    expect(out).toContain(`href="/__wv/${M}/assets/app.css"`)
    expect(out).toContain(`src="/__wv/${M}/assets/app.js"`)
    expect(out).toContain(`srcset="/__wv/${M}/logo.png 1x, /__wv/${M}/logo@2x.png 2x"`)
    expect(out).toContain(`href="/settings?tab=1&__wv=${M}#top"`)
    expect(out).toContain(`action="/login?__wv=${M}"`)
    expect(out).toContain(`src='/__wv/${M}/x.png'`)
    expect(out).toContain(`href="/bare?__wv=${M}"`)
  })
  it('leaves other sites, relative addresses, fragments and what already has the marker', () => {
    const html = `<a href="https://example.com/x">e</a><img src="//cdn.example.com/a.png"><img src="img/a.png"><a href="#top">t</a><img src="/__wv/${M}/a.png"><a href="mailto:a@b.c">m</a>`
    expect(rewriteHtml(html, M)).toBe(html)
  })
  it('rewrites a stylesheet’s url() and @import, and nothing else', () => {
    const css = `@import "/base.css"; body{background:url(/bg.png)} .a{background:url('img/x.png')} .b{background:url("https://cdn.example.com/y.png")}`
    expect(rewriteCss(css, M)).toBe(`@import "/__wv/${M}/base.css"; body{background:url(/__wv/${M}/bg.png)} .a{background:url('img/x.png')} .b{background:url("https://cdn.example.com/y.png")}`)
  })
  it('puts the script and an import map on top, before any of the page’s own', () => {
    const page = Buffer.from('<!doctype html><html><head><meta charset="utf-8"><script type="module" src="/main.js"></script></head><body>é</body></html>', 'utf8')
    const out = rewritePage(page, M).toString('utf8')
    const shim = out.indexOf('<script>(function(){')
    const map = out.indexOf('<script type="importmap">')
    expect(shim).toBeGreaterThan(out.indexOf('<meta charset="utf-8">'))
    expect(map).toBeGreaterThan(shim)
    expect(map).toBeLessThan(out.indexOf(`/__wv/${M}/main.js`))
    expect(JSON.parse(out.slice(map + 25, out.indexOf('</script>', map)))).toEqual({ imports: { '/': `/__wv/${M}/`, [`/__wv/${M}/`]: `/__wv/${M}/` } })
    expect(out).toContain('<body>é</body>')
  })
  it('completes the page’s own import map instead of adding a second one', () => {
    const page = Buffer.from('<html><head><script type="importmap">{"imports":{"react":"/vendor/react.js","lit":"https://cdn.example.com/lit.js"}}</script></head></html>')
    const out = rewritePage(page, M).toString()
    expect(out.match(/type="importmap"/g)).toHaveLength(1)
    const map = JSON.parse(/<script type="importmap">([^<]*)<\/script>/.exec(out)![1])
    expect(map.imports).toEqual({ react: `/__wv/${M}/vendor/react.js`, lit: 'https://cdn.example.com/lit.js', '/': `/__wv/${M}/`, [`/__wv/${M}/`]: `/__wv/${M}/` })
  })
  it('names both forms of address the same way the server reads them', () => {
    expect(pagePath('/a?x=1#h', M)).toBe(`/a?x=1&__wv=${M}#h`)
    expect(resourcePath('/a.js', M)).toBe(`/__wv/${M}/a.js`)
    expect(siteShim(M)).toContain(JSON.stringify(M))
  })
})
