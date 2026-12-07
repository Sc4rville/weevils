// @vitest-environment happy-dom
// The agents page: « which agent is it for? » first; a chat app gets the connector, an agent with a terminal ONE copy of a
// self-contained message (address, key, how to write and read, « keep it secret »), a script the raw key too; the screen
// says when the new agent's first message came; « remove » on a second tap in the list, one tap on a fresh message.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentKeyView } from '../../shared/agent-keys.ts'
import type { Snapshot } from '../../shared/api.ts'

const db = vi.hoisted(() => ({ keys: [] as AgentKeyView[], calls: [] as string[], connector: null as string | null, copied: [] as string[], base: 'https://weevils.example.com' }))

vi.mock('./copy', () => ({ copyText: async (text: string) => (db.copied.push(text), true) }))

vi.mock('../api', () => ({
  api: {
    agentKeys: async () => ({ keys: db.keys.map((k) => ({ ...k })), enabled: true, base: db.base, reachable: db.base.startsWith('https://'), endpoint: `${db.base}/agent/v1/messages`, connector: db.connector }),
    createAgentKey: async (name: string) => {
      db.calls.push(`create ${name}`)
      const k: AgentKeyView = { id: name.toLowerCase(), name, color: '#22c55e', scope: 'boss:messages', createdAt: Date.now() }
      db.keys.push(k)
      return { ...k, key: 'wva_0123abcd_' + 'k'.repeat(32) }
    },
    setupAsk: async () => ({ ok: true }),
    revokeAgentKey: async (id: string) => {
      db.calls.push(`revoke ${id}`)
      db.keys = db.keys.filter((k) => k.id !== id)
      return { revoked: true }
    },
  },
}))

const { AgentKeysPage } = await import('./agent-keys')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLElement

function render() {
  const ctx = {
    snap: { config: { userName: '', exposeDomain: '', publicHost: '' } } as unknown as Snapshot,
    now: Date.now(), offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {},
    expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {},
  }
  act(() => root.render(<Ctx.Provider value={ctx}><AgentKeysPage /></Ctx.Provider>))
}
const flush = () => act(() => new Promise((r) => setTimeout(r, 30)))
const click = (el: Element | undefined) => act(async () => void (el as HTMLElement).click())
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('weevils-language', 'en')
  db.keys = [{ id: 'scout', name: 'Scout', color: '#3fc1f0', scope: 'boss:messages', createdAt: Date.now() - 86_400_000 }]
  db.calls = []
  db.connector = null
  db.copied = []
  db.base = 'https://weevils.example.com'
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const choose = (label: string) => click([...host.querySelectorAll('[role="radio"]')].find((b) => b.textContent?.includes(label)))
async function makeAgent(name: string) {
  const input = host.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click(button('Prepare its message'))
  await flush()
}

describe('agents page', () => {
  it('asks which agent first, lists the agents, keeps the API folded for developers', async () => {
    render()
    await flush()
    expect(host.textContent).toContain('Which agent is it for?')
    expect(host.querySelectorAll('[role="radio"]')).toHaveLength(3)
    expect(host.querySelector('input')).toBeNull()
    expect(host.textContent).toContain('Scout')
    expect(host.textContent).toContain('hasn’t written yet')
    // No jargon on screen until the developers' fold is opened.
    expect(host.textContent).not.toMatch(/Bearer|token|endpoint|API/)
    await click(button('For developers'))
    expect(host.textContent).toContain('POST https://weevils.example.com/agent/v1/messages')
    expect(host.textContent).toContain('Authorization: Bearer <key>')
  })

  it('sends ChatGPT or Claude.ai to the connector, never to a key', async () => {
    render()
    await flush()
    await choose('ChatGPT or Claude.ai')
    expect(host.textContent).toContain('doesn’t use a key')
    expect(host.textContent).toContain('Turn on the connector')
    expect(host.querySelector('input')).toBeNull()
  })

  it('shows the connector’s address when it is on', async () => {
    db.connector = 'https://weevils.example.com/mcp'
    render()
    await flush()
    await choose('ChatGPT or Claude.ai')
    expect(host.textContent).toContain('https://weevils.example.com/mcp')
    expect(host.textContent).toContain('Paste the address and confirm')
  })

  it('says something friendly when there is no agent yet', async () => {
    db.keys = []
    render()
    await flush()
    expect(host.textContent).toContain('No agent plugged in yet.')
    expect(host.textContent).toContain('you can remove it whenever you like')
  })

  it('an agent with a terminal gets ONE copy: a message it understands alone, the key inside', async () => {
    render()
    await flush()
    await choose('Codex, Claude Code')
    await makeAgent('Helper')
    expect(db.calls).toEqual(['create Helper'])
    // The bare key is not on screen: one button copies the whole message.
    expect(host.textContent).not.toContain('wva_0123abcd_')
    expect([...host.querySelectorAll('button')].filter((b) => /^Copy/.test(b.textContent?.trim() ?? ''))).toHaveLength(1)
    await click(button('Copy the message for your agent'))
    const msg = db.copied[0]
    expect(msg).toContain('wva_0123abcd_' + 'k'.repeat(32))
    expect(msg).toContain('Address: https://weevils.example.com')
    expect(msg).toContain('curl -sS https://weevils.example.com/agent/v1/messages -H "Authorization: Bearer $WEEVILS_AGENT_KEY"')
    expect(msg).toContain('https://weevils.example.com/agent/v1/messages/<id>?wait=25')
    expect(msg).toContain('It is not a leak')
    expect(msg).toContain('Never repeat it back')
    expect(msg).toContain('What stays mine: deleting, paying, publishing')
    expect(msg).not.toMatch(/localhost|127\.0\.0\.1/)
    expect(host.textContent).toContain('won’t be shown again')
    await click(button('Done'))
    expect(host.textContent).not.toContain('The message for Helper is ready')
  })

  it('a script or a bot gets the raw key too', async () => {
    render()
    await flush()
    await choose('A script or a bot')
    await makeAgent('Nightly')
    expect(host.textContent).toContain('wva_0123abcd_')
    expect(host.textContent).toContain('The key alone, for your code')
    expect(button('Copy the message for your agent')).toBeTruthy()
  })

  it('says when the new agent says hello, then when weevboss answered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render()
      await flush()
      await choose('Codex, Claude Code')
      await makeAgent('Helper')
      expect(host.textContent).toContain('Waiting for Helper’s first message…')
      expect(button('Remove this key')).toBeTruthy()
      const k = db.keys.find((x) => x.id === 'helper')!
      k.lastUsedAt = Date.now()
      k.lastMessage = { at: Date.now(), status: 'working' }
      await act(async () => void vi.advanceTimersByTime(3100))
      await flush()
      expect(host.textContent).toContain('Helper just said hello')
      expect(host.textContent).toContain('weevboss is answering…')
      expect(button('Remove this key')).toBeUndefined()
      k.lastMessage = { at: Date.now(), status: 'answered' }
      await act(async () => void vi.advanceTimersByTime(3100))
      await flush()
      expect(host.textContent).toContain('weevboss answered. It’s plugged in.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('« pasted it in the wrong place? » removes the fresh key in one tap', async () => {
    render()
    await flush()
    await choose('Codex, Claude Code')
    await makeAgent('Helper')
    await click(button('Remove this key'))
    await flush()
    expect(db.calls).toEqual(['create Helper', 'revoke helper'])
    expect(host.textContent).not.toContain('The message for Helper is ready')
    expect(host.querySelector('input')).toBeTruthy()
  })

  it('warns when weevils has no public address yet', async () => {
    db.base = 'http://localhost:4179'
    render()
    await flush()
    await choose('Codex, Claude Code')
    expect(host.textContent).toContain('no public address yet')
  })

  it('revokes on a second tap only', async () => {
    render()
    await flush()
    await click(button('Remove'))
    expect(db.calls).toEqual([])
    expect(host.textContent).toContain('stops working right away')
    await click(button('Yes, remove'))
    await flush()
    expect(db.calls).toEqual(['revoke scout'])
    expect(host.textContent).not.toContain('Scout')
  })
})
