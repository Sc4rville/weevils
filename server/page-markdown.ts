// A page published from a Markdown file (`weevils page report.md "Title"`, docs/LINKS.md) is read on a phone by
// someone who never sees Markdown: it is served as a formatted page (headings, bold, lists, tables, links, pictures),
// never as the raw text with its #, ** and | (2026-12-17: an audit report reached the owner as monospace source).
// A small renderer, enough for the reports agents write; any HTML inside the text is shown as text, never run.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A link or picture address kept only when it is harmless: the web, a mail, an anchor or a file beside the page. */
function safeUrl(u: string): string | null {
  const url = u.trim().replace(/^<|>$/g, '')
  if (/^(?:https?:|mailto:|#)/i.test(url)) return url
  if (/^[a-z][\w+.-]*:/i.test(url)) return null
  return url
}

/** Bold, italics, code, links and pictures inside one line of text. */
export function inline(text: string): string {
  const codes: string[] = []
  // Code first, so nothing inside it is read as Markdown.
  let s = text.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, _t, c: string) => `\u0000${codes.push(c.trim()) - 1}\u0000`)
  s = esc(s)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_m, alt: string, href: string) => {
    const url = safeUrl(href.replace(/&amp;/g, '&'))
    return url === null ? alt : `<img src="${esc(url)}" alt="${alt}" loading="lazy">`
  })
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_m, label: string, href: string) => {
    const url = safeUrl(href.replace(/&amp;/g, '&'))
    if (url === null) return label
    const away = /^https?:/i.test(url)
    return `<a href="${esc(url)}"${away ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`
  })
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_m, pre: string, url: string) => `${pre}<a href="${url}" target="_blank" rel="noopener">${url}</a>`)
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>')
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${esc(codes[Number(i)])}</code>`)
}

const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
const isRule = (row: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(row)

/** Markdown to the body of a page. */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  const listItem = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const fence = /^\s*(```|~~~)\s*([\w-]*)/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++])
      i++
      out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`)
      continue
    }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue }
    if (line.includes('|') && i + 1 < lines.length && isRule(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]))
      out.push(`<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
      continue
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''))
      out.push(`<blockquote>${markdownToHtml(body.join('\n'))}</blockquote>`)
      continue
    }
    if (listItem.test(line)) {
      // A list, its items possibly running over several lines and holding a nested list (indented).
      const items: { indent: number; ordered: boolean; text: string }[] = []
      while (i < lines.length) {
        const m = listItem.exec(lines[i])
        if (m) { items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] }); i++; continue }
        if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1].text += ' ' + lines[i].trim(); i++; continue }
        break
      }
      out.push(renderList(items))
      continue
    }
    const para: string[] = [line.trim()]
    i++
    while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|```|~~~|>|([-*+]|\d+[.)])\s)/.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isRule(lines[i + 1]))) para.push(lines[i++].trim())
    out.push(`<p>${para.map(inline).join(' ')}</p>`)
  }
  return out.join('\n')
}

function renderList(items: { indent: number; ordered: boolean; text: string }[]): string {
  if (!items.length) return ''
  const base = items[0].indent
  const tag = items[0].ordered ? 'ol' : 'ul'
  let html = `<${tag}>`
  let k = 0
  while (k < items.length) {
    const it = items[k++]
    const nested: typeof items = []
    while (k < items.length && items[k].indent > base) nested.push(items[k++])
    html += `<li>${inline(it.text)}${renderList(nested)}</li>`
  }
  return `${html}</${tag}>`
}

/** The whole page: a designed document, phone first (docs/design/contrast-not-lines.md): the person's theme for its
 *  ground, ink and type (weevils.css, served beside every page; the device's light or dark without it), one accent from
 *  the theme, and structure from size, weight, space and soft tone, never a line: no underline, no rule, no cell
 *  border, no outlined box. Wide tables scroll on their own. */
export function markdownPage(md: string, title: string): string {
  const firstHeading = /^#\s+(.+)$/m.exec(md)?.[1]?.replace(/[*_`]/g, '').trim()
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(firstHeading || title)}</title>
<link rel="stylesheet" href="weevils.css"><style>
:root{color-scheme:light dark;--g:var(--bg,Canvas);--t:var(--ink,CanvasText);--soft:color-mix(in oklab,var(--t) 64%,var(--g));--tint:color-mix(in oklab,var(--t) 6%,var(--g));--tint2:color-mix(in oklab,var(--t) 11%,var(--g));--acc:color-mix(in oklab,var(--agent,#7a5cff) 48%,var(--t))}
html{background:var(--g);color:var(--t)}
body{margin:0;font:17px/1.62 var(--font,system-ui,-apple-system,"Segoe UI",sans-serif);-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased}
main{max-width:680px;margin:0 auto;padding:32px 20px calc(64px + env(safe-area-inset-bottom));overflow-wrap:anywhere}
h1,h2,h3,h4,h5,h6{font-weight:800;text-wrap:balance}
h1{font-size:clamp(1.9rem,7.4vw,2.7rem);line-height:1.06;letter-spacing:-.03em;margin:0 0 .55em}
h1+p{font-size:1.14em;line-height:1.5;color:var(--soft);margin-bottom:1.6em}
h2{font-size:1.32em;line-height:1.2;letter-spacing:-.018em;margin:2.1em 0 .55em}
h3{font-size:1.1em;line-height:1.3;letter-spacing:-.01em;margin:1.7em 0 .4em}
h4,h5,h6{font-size:1em;margin:1.4em 0 .3em;color:var(--soft)}
p,ul,ol,blockquote,pre,.table{margin:0 0 1em}ul,ol{padding-left:1.25em}li{margin:.35em 0}li::marker{color:var(--soft)}
strong{font-weight:750}
a{color:var(--acc);font-weight:700;text-decoration:none}
code{font:.86em/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--tint2);padding:.12em .36em;border-radius:6px}
pre{background:var(--tint);padding:14px 16px;border-radius:14px;overflow-x:auto}pre code{background:none;padding:0}
blockquote{background:var(--tint);border-radius:14px;padding:14px 16px;margin-left:0;margin-right:0}blockquote>:last-child{margin-bottom:0}
.table{overflow-x:auto;border-radius:14px}table{border-collapse:collapse;font-size:.93em;min-width:100%}
th,td{border:0;padding:9px 12px;text-align:left;vertical-align:top;overflow-wrap:normal}
th{font-weight:700;color:var(--soft);font-size:.92em}tbody tr:nth-child(odd) td{background:var(--tint)}
img{max-width:100%;height:auto;border-radius:14px}
hr{border:0;height:0;margin:2.4em 0}
@media (min-width:900px){main{padding-top:56px}}
</style></head><body><main>
${markdownToHtml(md)}
</main></body></html>`
}
