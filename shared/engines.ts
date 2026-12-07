import type { Message, Tool } from './api.ts'

/** What a person calls each engine: Codex runs on a ChatGPT subscription, so the app says ChatGPT. */
export const ENGINE_NAME: Record<Tool, string> = { claude: 'Claude', codex: 'ChatGPT' }

/** The other engine, the one weevboss quietly falls back to when the chosen one is out. */
export const otherEngine = (tool: Tool): Tool => (tool === 'claude' ? 'codex' : 'claude')

/** weevboss's thread: the replies where the engine changed from the reply before (that one known), id → the new engine.
 *  The app names the engine there once (src/ui/engine-handover.tsx). */
export function handovers(messages: readonly Message[]): Map<string, Tool> {
  const out = new Map<string, Tool>()
  let last: Tool | undefined
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.engine) continue
    if (last && m.engine !== last) out.set(m.id, m.engine)
    last = m.engine
  }
  return out
}
