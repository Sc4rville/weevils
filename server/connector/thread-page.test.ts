// `/t/<thread id>`: the page a connector link opens (docs/spec/05-connector.md, « The link »).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { THREAD_LINK_RE, readable, threadFolder, threadPage } from './thread-page.ts'

let wb: string
const ID = '01M9PHTEP95HKB87CGWQPEB5P6'
beforeEach(() => {
  wb = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-page-'))
  const dir = path.join(wb, 'projects', 'garden', '2026-12', `${ID}-watering`)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'thread.md'), '# Watering <the> tomatoes\n\n**You** · 2026-12-13 01:56 UTC\n\n<script>alert(1)</script> & more\n')
})
afterEach(() => fs.rmSync(wb, { recursive: true, force: true }))

it('finds a thread by id and shows its thread.md as text, nothing in it running', async () => {
  expect(THREAD_LINK_RE.exec(`/t/${ID}`)?.[1]).toBe(ID)
  expect(THREAD_LINK_RE.test('/t/../etc/passwd')).toBe(false)
  expect(await threadFolder(wb, ID)).toBe(path.join(wb, 'projects', 'garden', '2026-12', `${ID}-watering`))
  const html = (await threadPage(wb, ID))!
  expect(html).toContain('<title>Watering &lt;the&gt; tomatoes</title>')
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; more')
  expect(html).not.toContain('<script>')
  expect(await threadPage(wb, '01M9PHTEP95HKB87CGWQPEB5P7')).toBeNull()
  expect(await threadPage(wb, '../../etc')).toBeNull()
})

it('reads as a chat: speakers and their words, never the thread id, a placeholder project or a hidden block', () => {
  const md = `# Try something\n\nProject: _unsorted · Started 2026-12-13 03:50 UTC · Thread ${ID}\n\n---\n\n**You** · 2026-12-13 03:50 UTC\n\nsend a message to weevboss ⟦weevils — Explicit app locale: English (en).⟧\n\n**ChatGPT** · 2026-12-13 03:51 UTC\n\nDone.\n`
  const { title, body } = readable(md)
  expect(title).toBe('Try something')
  expect(body).toBe('<h1>Try something</h1><p class="meta">2026-12-13 03:50 UTC</p><p class="who"><b>You</b> <span>2026-12-13 03:50 UTC</span></p><div class="text">send a message to weevboss</div><p class="who"><b>ChatGPT</b> <span>2026-12-13 03:51 UTC</span></p><div class="text">Done.</div>')
  expect(readable(md.replace('_unsorted', 'garden')).body).toContain('<p class="meta">garden · 2026-12-13 03:50 UTC</p>')
})
