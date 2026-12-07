/**
 * The engine weevboss runs on, as the person picks it (r1006, reported 2026-12-05): « use ChatGPT » in the chat (weevboss
 * runs `weevils engine chatgpt`) or its model picker's AI row (src/ui/model-controls.tsx BossEnginePicker, opened from
 * the settings line src/ui/prefs.tsx EngineLine). Only an engine the person connected
 * (server/ai-consent.ts) and switched on in Your factory: asked for another one, nothing changes and the answer says to
 * connect it (or switch it back on) first. The choice is
 * WEEVILS_PROVIDER in weevils' config, read live by preferredTool (server/provider.ts); while it is out, weevboss quietly
 * answers through the other connected one (server/relay.ts bossTool) and comes back to it by itself.
 */
import type { Tool } from '../shared/api.ts'
import { ENGINE_NAME } from '../shared/engines.ts'
import { aiAllowed, switchedOff } from './ai-consent.ts'
import { tr } from './i18n.ts'
import M from './i18n/boss-engine.ts'

/** What a person or weevboss calls an engine: « claude », « chatgpt » (or « codex », « openai », « gpt »), any case. */
export function engineOf(name: unknown): Tool | null {
  const n = String(name ?? '').trim().toLowerCase()
  if (n === 'claude' || n === 'anthropic') return 'claude'
  if (['chatgpt', 'codex', 'openai', 'gpt'].includes(n)) return 'codex'
  return null
}

export class EngineError extends Error {
  /** The engine to connect first (absent: a name nobody knows). */
  connect?: Tool
  constructor(message: string, connect?: Tool) {
    super(message)
    if (connect) this.connect = connect
  }
}

/** weevboss runs on `name` from its next turn. `write`: weevils' config writer (server/setup.ts writeConfig); `ready`:
 *  the engine is installed and signed in on this machine (server/provider.ts providerStatus). */
export function chooseEngine(name: unknown, write: (changes: Record<string, string>) => void, ready: (tool: Tool) => boolean = () => true): Tool {
  const tool = engineOf(name)
  if (!tool) throw new EngineError(tr(M).unknown)
  if (!aiAllowed(tool) || !ready(tool)) throw new EngineError(tr(M).notConnected(ENGINE_NAME[tool]), tool)
  // Switched off in Your factory: it takes no new work, weevboss's turns included, until it is switched back on there.
  if (switchedOff(tool)) throw new EngineError(tr(M).switchedOff(ENGINE_NAME[tool]))
  write({ WEEVILS_PROVIDER: tool })
  return tool
}
