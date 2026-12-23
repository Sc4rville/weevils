import { KEYS } from './your-factory.ts'

export const connectionKeys = KEYS.filter(k => k.name !== 'XAI_API_KEY') // Only providers with a read-only probe.
export type Account = 'claude' | 'codex' | 'github'
export type ConnectionIssue = 'install' | 'expired' | 'signIn' | 'refused' | 'unknown' | 'address' | 'ssh' | 'lost' | 'busy'
export type ConnectionStep =
  | { kind: 'installing' | 'checking' | 'key' }
  | { kind: 'device'; url: string; code: string }
  | { kind: 'oauth'; url: string }
  | { kind: 'pair'; line: string }

export type ConnectionState =
  | { status: 'disconnected' }
  | { status: 'connecting'; step: ConnectionStep }
  | { status: 'connected' }
  | { status: 'broken'; reason: ConnectionIssue }

export type Member = { id: string; status: 'installing' | 'installed' | 'failed' }
export type Connection = ConnectionState & { id: string; members?: Member[]; action: 'connect' | 'retry' | 'cancel' | 'check' }
export type ConnectionRequest = { id: string; action: Connection['action'] | 'submit'; value?: string }
