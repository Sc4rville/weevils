import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { chatDigest, chatLinks, chatMessages } from './chat-digest.ts'

const ID = '01MA37FQECSJ27AHD01K2VC22Y' // i18n-ignore
const md = [
  '# Outreach station', // i18n-ignore
  `Project: weevils · Started 2026-12-18 00:05 UTC · Thread ${ID}`, // i18n-ignore
  '---',
  '**You** · 2026-12-18 00:05 UTC', 'What did you learn?', // i18n-ignore
  '**ChatGPT** · 2026-12-18 00:05 UTC', 'Mostly how to pitch it. ⟦weevils — hidden⟧', // i18n-ignore
  '- Searched the web',
  '**You** · 2026-12-18 00:06 UTC', 'A grid of profiles\nwith a DM draft each', // i18n-ignore
  '**ChatGPT** · 2026-12-18 00:06 UTC', 'x'.repeat(3000),
  '**You** · 2026-12-18 00:07 UTC', 'Send weevboss on it', // i18n-ignore
].join('\n\n')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-digest-'))
const folder = path.join(dir, 'projects', 'weevils', '2026-12', `${ID}-outreach`)
fs.mkdirSync(folder, { recursive: true })
fs.writeFileSync(path.join(folder, 'thread.md'), md)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

// i18n-ignore
describe('the chat behind « The full chat »', () => {
  it('finds each linked thread once', () => {
    expect(chatLinks(`hi\n\n[The full chat](/t/${ID}) and https://x.example/t/${ID}`)).toEqual([ID]) // i18n-ignore
    expect(chatLinks('nothing here')).toEqual([]) // i18n-ignore
  })

  it('reads the messages, never the tool steps nor the hidden blocks', () => {
    const { title, messages } = chatMessages(md)
    expect(title).toBe('Outreach station') // i18n-ignore
    expect(messages.map((m) => m.who)).toEqual(['You', 'ChatGPT', 'You', 'ChatGPT', 'You'])
    expect(messages[1].text).toBe('Mostly how to pitch it.') // i18n-ignore
    expect(messages[2].text).toBe('A grid of profiles\nwith a DM draft each') // i18n-ignore
  })

  it('gives the last messages within its budget, newest kept, with the file for the rest', async () => {
    const out = await chatDigest(dir, `Send it [The full chat](/t/${ID})`, { budget: 950, each: 900 }) // i18n-ignore
    expect(out).toContain('"Outreach station", 5 messages')
    expect(out).toContain('You: Send weevboss on it') // i18n-ignore
    expect(out).toContain('ChatGPT: xxx')
    expect(out).toContain('…')
    expect(out).toContain(path.join(folder, 'thread.md'))
    expect(out).not.toContain('What did you learn') // i18n-ignore
    expect(out.length).toBeLessThan(1600)
  })

  it('says nothing for a message without a link, or a thread this weevbook does not hold', async () => {
    expect(await chatDigest(dir, 'hello')).toBe('') // i18n-ignore
    expect(await chatDigest(dir, '/t/01MA37FQECSJ27AHD01K2VC22Z')).toBe('')
  })
})
