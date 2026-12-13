// `/t/<thread id>`: a weevbook thread to read, for the person signed in (docs/spec/05-connector.md, « The link »). The
// link the connector gives the chat app and the line it hands weevboss both point here. The page is the thread's own
// thread.md (the journal rendered, server/weevbook/journal.ts renderThread), shown as text: nothing in it runs.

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

/** The page of a thread: its thread.md as plain text in a readable column; null when there is no such thread. */
export async function threadPage(weevbookDir: string, id: string): Promise<string | null> {
  const dir = await threadFolder(weevbookDir, id)
  if (!dir) return null
  const md = await fsp.readFile(path.join(dir, 'thread.md'), 'utf8').catch(() => null)
  if (md === null) return null
  const title = /^#\s+(.+)$/m.exec(md)?.[1]?.trim() || id
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>body{margin:0;background:#faf9f6;color:#1d1b18;font:15px/1.55 system-ui,-apple-system,sans-serif}main{max-width:46rem;margin:0 auto;padding:1.2rem 1rem 3rem;white-space:pre-wrap;overflow-wrap:anywhere}@media(prefers-color-scheme:dark){body{background:#151412;color:#ece9e3}}</style></head><body><main>${esc(md)}</main></body></html>`
}
