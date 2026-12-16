import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DirectConnector } from './direct.ts'
import type { Grant } from './oauth.ts'

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'connector-direct-')) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
const grant = (id: string, app: Grant['app'] = 'chatgpt'): Grant => ({ id, app, client: 'test', created: 0, used: 0, refresh: null, access: [] })
const g = grant('g-one')
const base = 'https://weevils.example.com'
const text = (result: { content: { text: string }[] }) => result.content[0].text
const sessions = () => [{ id: 'existing-session', title: 'Build scene', repo: 'sample', projectId: 'sample', status: 'working' }]
const deliver = () => vi.fn(async (id: string, _prompt: string, _app: string) => ({ id }))
describe('direct connector messages', () => {
  it('uses the real boss by default and the exact selected session, with stable receipts across restarts', async () => {
    const send = deliver()
    const o = { dir, allowed: () => true, sessions, deliver: send }
    const c = new DirectConnector(o)
    const prompt = '  Long brief\n' + '🌍'.repeat(5100)
    const boss = { request: 'request-one', text: prompt }
    expect(text(await c.call('send_message', boss, g, base))).toContain('accepted')
    expect(text(await c.call('find_sessions', { query: 'scene' }, g, base))).toContain('existing-session')
    await c.call('send_message', { request: 'request-two', text: 'Do the work', session: 'existing-session' }, g, base)
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    await vi.waitFor(async () => expect(text(await c.call('message_receipt', { request: boss.request }, g, base))).toContain('delivered'))
    expect(send).toHaveBeenCalledWith('__main', prompt, 'chatgpt')
    expect(send).toHaveBeenCalledWith('existing-session', 'Do the work', 'chatgpt')
    const restarted = new DirectConnector(o)
    expect(text(await restarted.call('message_receipt', {}, g, base))).toContain('request-one')
    expect(text(await restarted.call('message_receipt', {}, grant('g-other'), base))).not.toContain('request-one')
    const first = text(await restarted.call('message_receipt', { request: boss.request }, g, base))
    const second = text(await restarted.call('message_receipt', { request: boss.request, offset: 5000 }, g, base))
    expect(first.slice(first.indexOf('\n\n') + 2) + second.slice(second.indexOf('\n\n') + 2)).toBe(prompt)
    await restarted.call('send_message', boss, g, base)
    expect(send).toHaveBeenCalledTimes(2)
    expect((await restarted.call('send_message', { ...boss, text: 'different' }, g, base)).isError).toBe(true)
    expect((await restarted.call('message_receipt', { request: boss.request }, grant('g-other'), base)).isError).toBe(true)
  })
  it('refuses unauthorized connections, unknown sessions and test messages before sending', async () => {
    const send = deliver(), c = new DirectConnector({ dir, allowed: id => id === g.id, sessions, deliver: send })
    const prompt = { request: 'request-one', text: 'hello' }
    expect((await c.call('send_message', prompt, grant('g-other'), base)).isError).toBe(true)
    expect((await c.call('send_message', { ...prompt, session: 'guessed' }, g, base)).isError).toBe(true)
    expect((await c.call('send_message', { ...prompt, text: '[test] hello' }, g, base)).isError).toBe(true)
    expect(send).not.toHaveBeenCalled()
  })
})
