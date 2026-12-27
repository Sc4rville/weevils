// A connected account on the main machine authorizes a provider. Only the machine launching
// the session can confirm the CLI is signed in, including when a peer's snapshot is stale.
import type { Snapshot, Tool } from '../shared/api.ts'
import { accounts, MAIN } from './claude-accounts.ts'
import { refreshClaudeStatus } from './claude-credentials.ts'
import { providerStatus, refreshCodexStatus } from './provider.ts'

export function signedInThere(snap: Snapshot | null | undefined, tool: Tool): boolean {
  const status = snap?.machines[0]?.[tool]
  // Older machines report Codex in setup only. A past conversation is never proof of a login.
  return status ? status.installed && status.logged : snap?.setup?.[tool] === true
}

export async function signedInHere(tool: Tool): Promise<boolean> {
  if (tool === 'codex') {
    if (!await refreshCodexStatus()) return false
  } else {
    const acc = accounts()
    if (acc?.on()) {
      const binding = acc.bindingSnapshot()
      if (binding.slotId !== MAIN || binding.configDir) return providerStatus(tool).installed && acc.logged(binding.slotId)
    }
    await refreshClaudeStatus(true)
  }
  const status = providerStatus(tool)
  return status.installed && status.logged
}
