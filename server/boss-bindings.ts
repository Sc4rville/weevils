// Server-only account snapshots. No credentials, account changes or provider calls.
import crypto from 'node:crypto'
import path from 'node:path'
import type { Tool } from '../shared/api.ts'
import type { ClaudeAccounts } from './claude-accounts.ts'
import { accountOf } from './weevbook/sync.ts'
import type { ProviderBinding } from './provider-health.ts'
import { bindingFileRevision } from './binding-revision.ts'

export interface BossBindingSnapshot extends ProviderBinding {
  machine: string
  generation: string
  readRevision: string
  ownerRevision?:string
  /** Private launch configuration, never returned in API availability. */
  env: Record<string, string | null>
  ownerSlot?: string
}
interface BindingSources {
  home: string
  codexHome: string
  machine: string
  accounts?: Pick<ClaudeAccounts, 'bindingSnapshot'>
  bootEpoch?: string
  env?: NodeJS.ProcessEnv
}
const processEpoch=crypto.randomUUID()
/** Codex's canonical login/config revision, from the exact CODEX_HOME used for launch. */
export function codexBindingSnapshot(codexHome: string): {configDir:string;accountKey:string;revision:string;readRevision:string} {
  const revision=bindingFileRevision(path.join(codexHome,'auth.json'))
  return{configDir:codexHome,accountKey:accountOf('codex','',codexHome),revision,readRevision:revision}
}
/** Capture BEFORE awaits and use this exact environment for launch. An existing native process needs its own recorded launch proof. */
export function captureBossBinding(tool: Tool, sources: BindingSources): BossBindingSnapshot | null {
  const { machine, accounts } = sources
  const snapshot=tool==='claude'?accounts?.bindingSnapshot():codexBindingSnapshot(sources.codexHome)
  if(!snapshot||!machine||snapshot.accountKey==='unknown')return null
  const env:Record<string,string|null>=tool==='claude'?{CLAUDE_CONFIG_DIR:snapshot.configDir}:{CODEX_HOME:snapshot.configDir}
  const ownerSlot='slotId' in snapshot?snapshot.slotId:undefined
  const generation=crypto.createHash('sha256').update(JSON.stringify([tool,snapshot.accountKey,machine,snapshot.configDir,snapshot.revision,sources.bootEpoch??processEpoch])).digest('hex')
  return{tool,accountKey:snapshot.accountKey,machine,generation,readRevision:snapshot.readRevision,ownerRevision:snapshot.revision,env,...(ownerSlot?{ownerSlot}:{})}

}
export function sameBossBinding(a: BossBindingSnapshot | null | undefined, b: BossBindingSnapshot | null | undefined): boolean {
  return !!a && !!b && a.tool === b.tool && a.accountKey === b.accountKey && a.machine === b.machine && a.generation === b.generation
}
