// The intelligence Codex gets when it stands in for Claude (server/relay.ts): weevboss's turns, the sessions it takes
// over, the plans it writes. Started bare, Codex ran whatever ~/.codex/config.toml said, or its own default, the
// fastest effort (« low » on its newest models, 2026-12): a weak stand-in for an Opus that had been doing the work.
//
// The model: the strongest one this account can use, read from Codex's own catalog (models_cache.json, which Codex
// writes for the signed-in account: the models of its plan, each with its rank). Listed models only, never one being
// retired. The effort: « high », or the effort the Claude side was running at when it was higher. Never « ultra »
// (it hands the work to sub-agents of its own). No catalog: the effort alone, on Codex's default model.
import fs from 'node:fs'
import path from 'node:path'
import { CODEX_DIR } from './config.ts'

const ORDER = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
type Effort = (typeof ORDER)[number]
const SLUG = /^[A-Za-z0-9][\w.:-]{0,63}$/

export interface CodexModel { model: string; label: string; efforts: Effort[] }

interface CatalogEntry {
  slug?: unknown
  display_name?: unknown
  visibility?: unknown
  priority?: unknown
  upgrade?: unknown
  supported_reasoning_levels?: unknown
}

/** The strongest model in Codex's catalog for this account; undefined when there is no readable catalog. */
export function strongestCodex(home = path.dirname(CODEX_DIR)): CodexModel | undefined {
  let list: CatalogEntry[]
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, 'models_cache.json'), 'utf8')) as { models?: unknown }
    list = Array.isArray(raw.models) ? (raw.models as CatalogEntry[]) : []
  } catch {
    return undefined
  }
  const usable = list
    .filter((m) => typeof m.slug === 'string' && SLUG.test(m.slug) && m.visibility === 'list' && !m.upgrade)
    .map((m) => ({
      model: m.slug as string,
      label: typeof m.display_name === 'string' ? m.display_name : (m.slug as string),
      rank: typeof m.priority === 'number' && Number.isFinite(m.priority) ? m.priority : 1e9,
      efforts: (Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : [])
        .map((l) => (l && typeof l === 'object' ? (l as { effort?: unknown }).effort : undefined))
        .filter((e): e is Effort => (ORDER as readonly unknown[]).includes(e)),
    }))
    .sort((a, b) => a.rank - b.rank)
  const best = usable[0]
  return best ? { model: best.model, label: best.label, efforts: best.efforts } : undefined
}

/** The effort to run at: « high », or `claudeEffort` when it is higher; the nearest one the model has, never above. */
export function relayEffort(efforts: readonly string[] | undefined, claudeEffort?: string): Effort {
  const at = (e?: string) => ORDER.indexOf(e as Effort)
  const target = Math.max(at('high'), at(claudeEffort))
  if (!efforts?.length) return ORDER[target]
  for (let i = target; i >= 0; i--) if (efforts.includes(ORDER[i])) return ORDER[i]
  return (efforts.find((e) => at(e) >= 0) as Effort | undefined) ?? 'high'
}

/** Codex's flags for a relay launch (interactive, resume or exec): its strongest model and the effort above. */
export function relayCodexArgs(claudeEffort?: string, home?: string): string[] {
  const best = strongestCodex(home)
  const effort = relayEffort(best?.efforts, claudeEffort)
  return [...(best ? ['-m', best.model] : []), '-c', `model_reasoning_effort="${effort}"`]
}
