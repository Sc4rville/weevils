// Local routing only: no model call, engine selection, paid mode or project-session policy.
import type { AvailableModel, ModelSelection } from '../shared/model-controls.ts'
import { turnWeight } from './boss-live.ts'

export type Complexity = 'ordinary' | 'complex' | 'deep'
export function bossComplexity(text: string): Complexity {
  const t = text.normalize('NFKC').toLowerCase().trim()
  if (/\b(deep (analysis|research)|think (very )?deeply|exhaustive|rigorous proof|formal proof|analyse approfondie|analyse exhaustive|démontr(?:e|er)|prove|ultrathink)\b/u.test(t)) return 'deep'
  // Unknown fragments, corrections, multi-intent dictation and consequential decisions retain deliberation.
  if (turnWeight(t) !== 'full') return 'ordinary'
  if (t.length > 500 || /[\n;]|\b(actually|instead|correction|i meant|not that|rather|no[,!]|en fait|plutôt|je voulais|non[,!]|corrig|compare|trade.?off|decid|architect|security|privacy|race|quota|diagnos|why|pourquoi|risk|risque|also|then|and|et|ensuite|puis|et aussi)\b/u.test(t)) return 'complex'
  // Only unambiguous routine conversation enters medium. Everything else remains high, however short.
  if (/^(list|show|montre|liste)\b.{0,30}\b(projects?|sessions?|results?|projets?|résultats?)\b/u.test(t) && t.length <= 240) return 'ordinary'
  if (/^(what (time|day)|what is (the (time|date|status)|running|left)|what are (my|the) (projects?|sessions?)|where (is|are) (my|the) (page|report|result)|how (is|are) (my|the) (projects?|sessions?)|show (my|the) (project|session|result)|list (my|the) (projects?|sessions?)|où (est|sont) (le|les|mon|mes) (rapport|résultat)|montre (mes|les) (projets|sessions)|liste (mes|les) (projets|sessions))\b/u.test(t) && t.length <= 240) return 'ordinary'
  return 'complex'
}

export interface BossPolicy { complexity: Complexity; model: string; effort: string; source: 'manual' | 'adaptive'; supported: boolean }
export function bossPolicy(tool: 'claude' | 'codex', text: string, models: readonly AvailableModel[], fallback: ModelSelection, manual?: ModelSelection, complexity: Complexity = bossComplexity(text)): BossPolicy {
  const chosen = manual ?? fallback
  const model = models.find(m => m.id === chosen.model)
  // Explicit choices never silently fall back to another model or effort when a catalog changes.
  if (manual) return { ...manual, complexity, source: 'manual', supported: !!model?.efforts.includes(manual.effort) }
  const target = complexity === 'ordinary' ? 'medium' : complexity === 'complex' ? 'high' : tool === 'claude' ? 'max' : 'xhigh'
  // Missing capability is visible to the caller; it must retain the current setting or refuse, never downgrade.
  return { complexity, model: chosen.model, effort: target, source: 'adaptive', supported: !!model?.efforts.includes(target) }
}
