// Which AI subscription works where (r1008, Reported 2026-12-05): a quiet word, « Claude » or « ChatGPT », on a session
// that works (its row's line in the side bar, its thread's model line). weevboss's own AI carries no word on its band
// (2026-12-07: the word sat over the logo, its « use ChatGPT » link looked like a big button): it is chosen in its model
// picker, with the engines the person connected (src/ui/model-controls.tsx BossEnginePicker). Nothing at all before the
// person connected an engine: a sign-in found on the machine is never named (server/engines-view.ts).
import type { Session, Snapshot, Tool } from '../../shared/api.ts'
import { ENGINE_NAME } from '../../shared/engines.ts'

/** The engines the person connected (absent from an older weevilsd: none, so nothing is named). */
export const connectedEngines = (snap: Pick<Snapshot, 'engines'>): Tool[] => snap.engines ?? []

type BossSnap = Pick<Snapshot, 'engines' | 'setup'> & { bossEngine?: Tool }

/** The engine weevboss runs on, read in this one place: the server's own word for it when it says it (`bossEngine`),
 *  else the chosen provider; always one the person connected, never one before the first tap. */
export function bossEngine(snap: BossSnap): Tool | undefined {
  const on = connectedEngines(snap)
  if (!on.length) return undefined
  const t = snap.bossEngine ?? snap.setup?.provider
  return t && on.includes(t) ? t : on[0]
}

/** The engine to name on a session: its own, once the person connected an engine. */
export const sessionEngine = (snap: Pick<Snapshot, 'engines'>, s: Pick<Session, 'tool'>): Tool | undefined =>
  connectedEngines(snap).length ? s.tool : undefined

/** The word itself: small, the ink of the meta lines, no box. */
export function EngineName({ tool }: { tool: Tool }) {
  return <span className="engine-name">{ENGINE_NAME[tool]}</span>
}

/** The engines weevboss can be moved to now: connected by the person and still signed in on this machine (main machine
 *  only; empty elsewhere and before any connection). Any engine weevils knows, in the order the server gives them. */
export const bossEngines = (snap: Pick<Snapshot, 'connectedEngines' | 'setup'>): Tool[] =>
  (snap.connectedEngines ?? []).filter((t) => snap.setup?.[t] !== false)
