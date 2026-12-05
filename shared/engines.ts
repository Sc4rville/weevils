import type { Tool } from './api.ts'

/** What a person calls each engine: Codex runs on a ChatGPT subscription, so the app says ChatGPT. */
export const ENGINE_NAME: Record<Tool, string> = { claude: 'Claude', codex: 'ChatGPT' }

/** The other engine, the one weevboss quietly falls back to when the chosen one is out. */
export const otherEngine = (tool: Tool): Tool => (tool === 'claude' ? 'codex' : 'claude')
