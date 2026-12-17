// Model names and efforts a start may name (`weevils new --model/--effort`), the spend ledger's figures, and the
// monthly money cap's bounds.

export type ClaudeModel = 'haiku' | 'sonnet' | 'opus' | 'fable'
export const CLAUDE_MODELS: readonly ClaudeModel[] = ['haiku', 'sonnet', 'opus', 'fable']
export const isClaudeModel = (x: unknown): x is ClaudeModel => typeof x === 'string' && (CLAUDE_MODELS as readonly string[]).includes(x)

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
export const isEffort = (x: unknown): x is Effort => typeof x === 'string' && (EFFORTS as readonly string[]).includes(x)

// ---------------------------------------------------------------- money

/** Money weevils may spend in a month beyond the plans (fast mode, GPU pods, extra usage), in dollars. Starts at 0:
 *  only the person switches it on. */
export const MONEY_CAP_DEFAULT = 0
/** The highest cap the app accepts, dollars a month. */
export const MAX_MONEY_CAP_USD = 10_000

// ---------------------------------------------------------------- figures (the spend ledger's)

/** How sure a figure is: measured over enough history, rough (little history), or a careful default. */
export type Confidence = 'measured' | 'rough' | 'default'

/** A number with its range, where it came from and when. */
export interface Figure {
  value: number
  lo: number
  hi: number
  confidence: Confidence
  /** Plain words: « Claude's usage meter », « 3 weeks of your sessions », « default ». */
  source: string
  at: number
  /** Days of history behind it. */
  days?: number
}
