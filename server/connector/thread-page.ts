// `/t/<thread id>`: a weevbook thread to read, for the person signed in (docs/spec/05-connector.md, « The link »). The
// link the connector gives the chat app and « The full chat » under an agent's message both point here. The page is the
// thread's own thread.md (the journal rendered, server/weevbook/journal.ts renderThread) read as a chat: who spoke and
// when, their words as text (nothing in them runs), never the thread's id or weevils' hidden ⟦weevils …⟧ blocks.

import fsp from 'node:fs/promises'
import path from 'node:path'

export const THREAD_LINK_RE = /^\/t\/([0-9A-HJKMNP-TV-Z]{26})\/?$/

/** The folder of a thread in a weevbook (projects/<project>/<month>/<id>-<slug>), or null. */
export async function threadFolder(weevbookDir: string, id: string): Promise<string | null> {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return null
  const root = path.join(weevbookDir, 'projects')
  for (const project of await fsp.readdir(root).catch(() => [] as string[])) {
    for (const month of await fsp.readdir(path.join(root, project)).catch(() => [] as string[])) {
      const names = await fsp.readdir(path.join(root, project, month)).catch(() => [] as string[])
      const name = names.find((n) => n === id || n.startsWith(`${id}-`))
      if (name) return path.join(root, project, month, name)
    }
  }
  return null
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** thread.md as a chat to read: its title, the project and the day it started, then each speaker over their words. */
export function readable(md: string): { title: string; body: string } {
  const blocks = md.replace(/\s*⟦weevils\b[^⟧]*(?:⟧|$)/g, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
  let title = ''
  const out: string[] = []
  for (const b of blocks) {
    const t = b.trim()
    if (!t) continue
    const h = /^#\s+(.+)$/.exec(t)
    if (h && !title) {
      title = h[1].trim()
      out.push(`<h1>${esc(title)}</h1>`)
      continue
    }
    const meta = /^Project: (.+?) · Started (.+?) · Thread \S+$/.exec(t) // i18n-ignore: thread.md's own words
    if (meta) {
      const project = meta[1] === 'none' || meta[1].startsWith('_') ? '' : `${esc(meta[1])} · `
      out.push(`<p class="meta">${project}${esc(meta[2])}</p>`)
      continue
    }
    if (t === '---') continue
    const who = /^\*\*(.+?)\*\* · (.+)$/.exec(t)
    if (who) {
      out.push(`<p class="who"><b>${esc(who[1])}</b> <span>${esc(who[2])}</span></p>`)
      continue
    }
    out.push(`<div class="text">${esc(t.replace(/^Attachment: \[([^\]]*)\]\([^)]*\)$/, 'Attachment: $1'))}</div>`) // i18n-ignore: thread.md's own words
  }
  return { title, body: out.join('') }
}

/** The page of a thread: its thread.md read as a chat in a readable column; null when there is no such thread. */
export async function threadPage(weevbookDir: string, id: string): Promise<string | null> {
  const dir = await threadFolder(weevbookDir, id)
  if (!dir) return null
  const md = await fsp.readFile(path.join(dir, 'thread.md'), 'utf8').catch(() => null)
  if (md === null) return null
  const { title, body } = readable(md)
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title || 'weevils')}</title><style>body{margin:0;background:#faf9f6;color:#1d1b18;font:15px/1.55 system-ui,-apple-system,sans-serif}main{max-width:46rem;margin:0 auto;padding:1.2rem 1rem 3rem;overflow-wrap:anywhere}h1{font-size:1.3rem;line-height:1.3;margin:.4rem 0 .2rem}.meta{margin:0 0 1.4rem;opacity:.65;font-size:.85rem}.who{margin:1.3rem 0 .25rem;font-size:.85rem}.who span{opacity:.6}.text{white-space:pre-wrap}@media(prefers-color-scheme:dark){body{background:#151412;color:#ece9e3}}</style></head><body><main>${body}</main></body></html>`
}
