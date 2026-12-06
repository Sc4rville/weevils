// The sync line of the onboarding (docs/spec/07-vault.md « The onboarding »): once the person chose to keep their
// conversations and GitHub is connected, weevboss's thread shows how far the first copy is (« 35% on your GitHub »)
// under its words, by itself, until every chosen conversation is in the vault; Settings shows the same while it runs,
// and nothing once it is done (2026-12-07: the backup after it is silent). Read from real state only: the person's
// answer, the first import's progress file, the vault's own status.
import { DATA_DIR } from './config.ts'
import { backfillProgress, importedAt } from './weevbook/backfill.ts'
import { readConsent } from './weevbook/consent.ts'
import { vaultStatus } from './weevbook/vault.ts'
import { vaultHere } from './weevbook/vault-cli.ts'

export interface SyncProgress {
  /** off: no vault on this machine; running: conversations still on their way; done: every one is in the vault. */
  state: 'off' | 'running' | 'done'
  synced: number
  total: number
  /** The person said yes to keeping their conversations (weevbook/consent.ts); off and kept: GitHub still to connect. */
  kept: boolean
}

/**
 * Pure (tested): the line from the import's progress, whether it finished, and the vault's count of what it never got.
 * A conversation already in the vault is synced, even with a turn the next push takes; one still being written
 * (`writing`) is in neither number: counting them made « 1683 of 1684 » chase the live conversations forever.
 */
export function syncState(o: { importing: { done: number; total: number } | null; imported: boolean; vault: { threads: number; unsent: number; writing?: number } | null; kept?: boolean }): SyncProgress {
  const kept = o.kept ?? !!o.vault
  if (!o.vault) return { state: 'off', synced: 0, total: 0, kept }
  const writing = o.vault.writing ?? 0
  const threads = Math.max(0, o.vault.threads - writing)
  const total = o.imported ? threads : Math.max(o.importing?.total ?? 0, threads)
  const synced = Math.min(total, Math.max(0, threads - o.vault.unsent))
  return { state: o.imported && o.vault.unsent === 0 ? 'done' : 'running', synced, total, kept }
}

let cache: { at: number; v: SyncProgress } | null = null

/** This machine's sync, read at most every 3 seconds (the app asks every few seconds while it runs). */
export async function syncProgress(dataDir = DATA_DIR): Promise<SyncProgress> {
  if (cache && Date.now() - cache.at < 3000) return cache.v
  const o = vaultHere([])
  let v: SyncProgress
  try {
    const at = importedAt(dataDir)
    const status = o ? await vaultStatus({ dir: o.dir, staging: o.staging, remote: o.remote, key: true, importedAt: at }) : null
    v = syncState({ importing: backfillProgress(dataDir), imported: at !== null, vault: status, kept: !!readConsent(dataDir) || !!o })
  } catch {
    v = { state: 'off', synced: 0, total: 0, kept: !!readConsent(dataDir) }
  }
  cache = { at: Date.now(), v }
  return v
}
