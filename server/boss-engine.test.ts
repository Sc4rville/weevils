// weevboss on the engine the person connected (r1006, r1007, reported 2026-12-05): never an engine they did not tap to
// connect, silently the other connected one while the chosen one is out, and the switch they ask for.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tool } from '../shared/api.ts'
import { setInstalledAt } from './config.ts'
import { allowAi, engineOn, forgetAiConsent, readSwitches } from './ai-consent.ts'
import { availableTool, preferredTool } from './provider.ts'
import { chooseEngine, engineOf, EngineError } from './boss-engine.ts'
import { Relay, type RelayDeps, type RelayHost } from './relay.ts'
import { claudeQuota, codexQuota } from './usage.ts'
import type { ProviderHealth } from './provider-health.ts'

const fresh = (...engines: Tool[]) => {
  setInstalledAt(Date.now())
  for (const t of engines) allowAi(t)
}

/** A relay with only what weevboss's routing reads: which engines can answer now, and an episode on Claude or not. */
function relay(o: { blocked?: Tool[]; mode?: 'ask' | 'auto' | 'never'; episode?: boolean } = {}) {
  const said: string[] = []
  const notes: string[] = []
  const host = { sessions: () => [], say: (t: string) => void said.push(t), notify: (t: string) => void notes.push(t), bump: () => {}, bossStop: () => undefined, resolve: (id: string) => id } as unknown as RelayHost
  const health = { canUse: (t: Tool) => !o.blocked?.includes(t), view: () => ({}), refresh: async () => {}, block: () => undefined, retryAt: () => 0 } as unknown as ProviderHealth
  const deps = { quota: async () => ({ ok: false, windows: [], source: 't', at: 0 }), codexReady: () => true, write: async () => '', git: async () => '', probe: async () => true, health } as RelayDeps
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-boss-engine-')), 'relay.json')
  const now = Date.now()
  fs.writeFileSync(file, JSON.stringify({ mode: o.mode ?? 'ask', switchAt: 97, plans: [], ...(o.episode ? { episode: { kind: 'limit', since: now - 60_000, until: now + 3600_000, source: 'transcript', announced: true } } : {}) }))
  return { r: new Relay(host, deps, file), said, notes }
}

beforeEach(() => {
  forgetAiConsent()
  vi.stubEnv('WEEVILS_PROVIDER', '')
})
afterEach(() => {
  forgetAiConsent()
  setInstalledAt(0)
  readSwitches(() => [])
  vi.unstubAllEnvs()
})

// Your factory › Intelligence (2026-12-07: « the Claude band has no on/off switch, unlike every other band »): Claude
// switched off takes no new work; weevboss, the helpers and new sessions go to the other connected AI, quietly, and
// the person's choice stays as it was, so switching it back on brings them back.
describe('an engine switched off in Your factory takes no new work', () => {
  it('Claude off: weevboss, the helpers and new work go to ChatGPT; the choice itself is not rewritten', () => {
    readSwitches(() => ['claude'])
    expect(engineOn('claude')).toBe(false)
    expect(preferredTool()).toBe('codex')
    expect(availableTool('claude')).toBe('codex')
    expect(relay().r.bossTool(preferredTool())).toBe('codex')
    expect(relay().r.bossTool('claude')).toBe('codex')
    expect(process.env.WEEVILS_PROVIDER).toBe('')
    readSwitches(() => [])
    expect(preferredTool()).toBe('claude')
  })

  it('ChatGPT chosen for weevboss and switched off: back on Claude', () => {
    vi.stubEnv('WEEVILS_PROVIDER', 'codex')
    readSwitches(() => ['codex'])
    expect(preferredTool()).toBe('claude')
    expect(relay().r.bossTool(preferredTool())).toBe('claude')
  })

  it('asked to move weevboss onto an engine switched off: nothing changes, and it says where to switch it on', () => {
    readSwitches(() => ['claude'])
    const write = vi.fn()
    expect(() => chooseEngine('claude', write)).toThrow(EngineError)
    expect(() => chooseEngine('claude', write)).toThrow(/factory|usine/)
    expect(write).not.toHaveBeenCalled()
    expect(chooseEngine('chatgpt', write)).toBe('codex')
  })

  it('a switch never leaves weevils with no AI: the other one not connected (or off too), the one off still works', () => {
    fresh('claude')
    readSwitches(() => ['claude'])
    expect(engineOn('claude')).toBe(true)
    expect(preferredTool()).toBe('claude')
    forgetAiConsent()
    setInstalledAt(0)
    readSwitches(() => ['claude', 'codex'])
    expect(engineOn('claude')).toBe(true)
    expect(engineOn('codex')).toBe(true)
  })
})

describe('weevboss runs on an engine the person connected, never another', () => {
  it('fresh install, only ChatGPT connected: weevboss, the helpers and new work go to it, even with Claude asked for', () => {
    fresh('codex')
    expect(preferredTool()).toBe('codex')
    expect(availableTool('claude')).toBe('codex')
    const { r } = relay()
    expect(r.bossTool('claude')).toBe('codex')
    // The sessions' route never picks an engine the person did not connect either.
    expect(r.executionTool('claude')).toBeNull()
  })

  it('fresh install, nothing connected yet: nothing runs at all', () => {
    fresh()
    expect(() => availableTool()).toThrow()
    expect(relay().r.bossTool(preferredTool())).toBeNull()
  })

  it('fresh install, Claude out and ChatGPT never connected: weevboss waits, it never borrows ChatGPT', () => {
    fresh('claude')
    expect(relay({ blocked: ['claude'] }).r.bossTool('claude')).toBeNull()
    expect(relay({ episode: true }).r.bossTool('claude')).toBeNull()
  })

  it('an engine not connected: its usage is never asked, its token never read', async () => {
    fresh('codex')
    const fetch = vi.spyOn(globalThis, 'fetch')
    expect(await claudeQuota()).toMatchObject({ ok: false, windows: [] })
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockRestore()
    forgetAiConsent()
    fresh('claude')
    expect(await codexQuota()).toMatchObject({ ok: false, source: 'codex' })
  })

  it('an install from before the rule is unchanged: Claude by default, both engines usable', () => {
    setInstalledAt(0)
    expect(preferredTool()).toBe('claude')
    expect(relay().r.bossTool('claude')).toBe('claude')
  })
})

describe('silent fallback: the chosen engine is out, the other connected one answers, with no word in the thread', () => {
  it('Claude at its limit: weevboss goes to ChatGPT even in mode « ask » (the mode is about sessions, not weevboss)', () => {
    fresh('claude', 'codex')
    const { r, said } = relay({ episode: true, mode: 'ask' })
    expect(r.bossTool('claude')).toBe('codex')
    expect(said).toEqual([])
  })

  it('ChatGPT refused or at its limit: weevboss goes to Claude', () => {
    fresh('claude', 'codex')
    expect(relay({ blocked: ['codex'] }).r.bossTool('codex')).toBe('claude')
  })

  it('back on the chosen engine as soon as it can answer', () => {
    fresh('claude', 'codex')
    expect(relay().r.bossTool('codex')).toBe('codex')
    expect(relay().r.bossTool('claude')).toBe('claude')
  })

  it('a fresh install starts its relay in mode « auto »: nothing to approve, nothing to read', () => {
    fresh('claude', 'codex')
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-boss-engine-')), 'relay.json')
    const r = new Relay({ sessions: () => [], bump: () => {} } as unknown as RelayHost, { quota: async () => ({ ok: false, windows: [], source: 't', at: 0 }), codexReady: () => true } as unknown as RelayDeps, file)
    expect(r.mode).toBe('auto')
    setInstalledAt(0)
    expect(new Relay({ sessions: () => [], bump: () => {} } as unknown as RelayHost, { quota: async () => ({ ok: false, windows: [], source: 't', at: 0 }), codexReady: () => true } as unknown as RelayDeps, `${file}.old`).mode).toBe('ask')
  })
})

describe('the switch the person asks for', () => {
  it('« use ChatGPT »: weevboss moves to it from its next turn', () => {
    fresh('claude', 'codex')
    const write = vi.fn((c: Record<string, string>) => { for (const [k, v] of Object.entries(c)) process.env[k] = v })
    expect(chooseEngine('ChatGPT', write)).toBe('codex')
    expect(write).toHaveBeenCalledWith({ WEEVILS_PROVIDER: 'codex' })
    expect(preferredTool()).toBe('codex')
    expect(relay().r.bossTool(preferredTool())).toBe('codex')
    expect(chooseEngine('claude', write)).toBe('claude')
    expect(preferredTool()).toBe('claude')
  })

  it('an engine not connected: nothing changes, the answer says to connect it first', () => {
    fresh('claude')
    const write = vi.fn()
    let err: unknown
    try { chooseEngine('chatgpt', write) } catch (e) { err = e }
    expect(err).toBeInstanceOf(EngineError)
    expect((err as EngineError).connect).toBe('codex')
    expect((err as Error).message).toContain('ChatGPT')
    expect((err as Error).message).not.toContain('Codex')
    expect(write).not.toHaveBeenCalled()
    expect(() => chooseEngine('gemini', write)).toThrow(EngineError)
    // Connected once, but not installed or signed in on this machine any more: nothing changes either.
    allowAi('codex')
    expect(() => chooseEngine('chatgpt', write, () => false)).toThrow(EngineError)
    expect(write).not.toHaveBeenCalled()
  })

  it('the names people use', () => {
    expect(['claude', 'Claude', 'chatgpt', 'ChatGPT', 'codex', 'openai', 'gpt'].map(engineOf)).toEqual(['claude', 'claude', 'codex', 'codex', 'codex', 'codex', 'codex'])
    expect(engineOf('')).toBeNull()
  })
})
