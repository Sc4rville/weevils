// A vision-only transport for Microsoft's Playwright MCP. Opus gets pixels
// after each interaction. No URL, accessibility tree, scripts or file access.
import { createConnection } from '@playwright/mcp'
import { chromium } from 'playwright'
import { createInterface } from 'node:readline'
import { appendFileSync, mkdirSync } from 'node:fs'
import { disposable, openApp, out, capture } from './live.mjs'

disposable()
const role = process.argv[2]
if (!['mac','mobile','fr'].includes(role)) process.exit(1)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await openApp(browser, role !== 'mac')
const server = await createConnection({ capabilities: ['vision'], browser: { isolated: false }, codegen: 'none' }, async () => page.context())
let n = 0
const allowed = new Set(['browser_mouse_click_xy', 'browser_mouse_wheel', 'browser_mouse_move_xy'])
const calls = new Set()
function send(message) { process.stdout.write(JSON.stringify(message) + '\n') }
function answer(id, result) { send({ jsonrpc: '2.0', id, result }) }
async function view(id, note) {
  const name = role + '-' + String(++n).padStart(2, '0')
  const bytes = await capture(page, out + '/' + name + '.png')
  if (note && note.length <= 280 && !/https?:|@|#k=|sk-ant-|[\w-]{35,}/i.test(note)) {
    appendFileSync(out + '/' + role + '.jsonl', JSON.stringify({ name, note }) + '\n')
  }
  answer(id, { content: [{ type: 'image', data: bytes.toString('base64'), mimeType: 'image/png' }] })
}
const transport = {
  async start() {},
  async close() {},
  async send(message) {
    if (message.result?.tools) {
      message.result.tools = message.result.tools.filter(t => allowed.has(t.name))
      message.result.tools.push(
        { name: 'look', description: 'See the current screen in pixels.', inputSchema: { type: 'object', properties: {} } },
        { name: 'friction', description: 'Record a difficulty on the current screen, with a screenshot.', inputSchema:
          { type: 'object', properties: { note: { type: 'string', maxLength: 280 } }, required: ['note'] } })
    }
    if (calls.delete(message.id)) await view(message.id)
    else send(message)
  },
}
await server.connect(transport)
try {
  for await (const line of createInterface({ input: process.stdin })) {
    const m = JSON.parse(line)
    if (m.method === 'tools/call') {
      const { name, arguments: args } = m.params
      if (n >= 24) break
      if (name === 'look' || name === 'friction') {
        await view(m.id, name === 'friction' ? args?.note : undefined)
        continue
      }
      if (!allowed.has(name)) { answer(m.id, { isError: true, content: [] }); continue }
      calls.add(m.id)
    }
    transport.onmessage(m)
  }
} finally { await browser.close() }
