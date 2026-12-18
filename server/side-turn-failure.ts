import type { Tool } from '../shared/api.ts'
/** Metadata comes only from a provider-declared failure event, never from normal answer text. */
export interface ProviderFailure {
  engine: Tool
  at: number
  kind?: string
  code?: string
  scope?: 'account' | 'model' | 'unknown'
  model?: string
  evidence?: import('./boss-provider-routing.ts').ProviderQuotaEvidence
  resetAt?: number | null
}
/** Created only by the owned child handle's positive close event, not by a kill request or stream disappearance. */
export interface ProviderExit {
  event: 'close'
  at: number
  code: number | null
  signal: NodeJS.Signals | null
  nativeId?: string
  /** Attestation from the exact owned launch; never a reused conversation id. */
  attemptRef?: string
  generation?: string
  launchSessionId?: string
}
/** Explicit terminal failure is distinct from transport/ack ambiguity, even when some words were already streamed. */
export class SideTurnFailure extends Error {
  partial: string
  terminal: boolean
  provider?: ProviderFailure
  exit?: ProviderExit
  constructor(message: string, partial: string, terminal: boolean, provider?: ProviderFailure, exit?: ProviderExit) { super(message); this.partial=partial; this.terminal=terminal; this.provider=provider; this.exit=exit }
}
