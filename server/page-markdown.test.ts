import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { inline, markdownToHtml } from './page-markdown.ts'
import { Pages } from './pages.ts'

const REPORT = `# UX check: 17 Dec

- **Revision:** \`next\` at \`97720e0a\`, see [the trace](trace.log)
- a second item
  that runs over two lines

| Box | Same? |
|---|---|
| weevboss | **yes** |
| side talk | no |

![a shot](shot.png)

<script>alert(1)</script> and [bad](javascript:alert(1))

\`\`\`
const a = '**not bold**'
\`\`\`
`

describe('Markdown to a page', () => {
  it('formats headings, bold, code, lists, tables, links and pictures', () => {
    const html = markdownToHtml(REPORT)
    expect(html).toContain('<h1>UX check: 17 Dec</h1>')
    expect(html).toContain('<li><strong>Revision:</strong> <code>next</code> at <code>97720e0a</code>, see <a href="trace.log">the trace</a></li>')
    expect(html).toContain('<li>a second item that runs over two lines</li>')
    expect(html).toContain('<thead><tr><th>Box</th><th>Same?</th></tr></thead><tbody><tr><td>weevboss</td><td><strong>yes</strong></td></tr><tr><td>side talk</td><td>no</td></tr></tbody>')
    expect(html).toContain('<img src="shot.png" alt="a shot" loading="lazy">')
    expect(html).toContain("<pre><code>const a = &#39;**not bold**&#39;</code></pre>".replace(/&#39;/g, "'"))
    // No raw Markdown left in what a person reads.
    expect(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')).not.toMatch(/\*\*|^#|\|---/m)
  })
  it('never runs HTML or a script address found in the text', () => {
    const html = markdownToHtml(REPORT)
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('javascript:')
    expect(inline('[x](data:text/html,hi) and **b**')).toBe('x and <strong>b</strong>')
  })
  it('opens web links outside the page', () => {
    expect(inline('see https://example.com/a.')).toBe('see <a href="https://example.com/a" target="_blank" rel="noopener">https://example.com/a</a>.')
  })
})

describe('a page published from a Markdown file', () => {
  let tmp: string
  let pages: Pages
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-pagemd-'))
    pages = new Pages({ dataDir: path.join(tmp, 'data'), secret: 'secret', roots: [path.join(tmp, 'projects')] })
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('is served as a formatted HTML page, never as raw text', async () => {
    const dir = path.join(tmp, 'projects/app/reports')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, '2026-12-17.md'), REPORT)
    fs.writeFileSync(path.join(dir, 'shot.png'), 'PNG')
    const p = pages.publish({ path: path.join(dir, '2026-12-17.md'), title: 'UX check', kind: 'report' })
    const url = `/api/page/${pages.key(p.slug)}/${p.slug}/`
    const server = http.createServer((req, res) => pages.serve(req, res, pages.key(p.slug), p.slug, '/'))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as any).port}${url}`)
      const body = await res.text()
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
      expect(body).toMatch(/^<!doctype html>/)
      expect(body).toContain('<meta name="viewport"')
      expect(body).toContain('<h1>UX check: 17 Dec</h1>')
      expect(body).toContain('<table>')
      expect(body).not.toContain('| Box |')
    } finally {
      server.close()
    }
  })
})
