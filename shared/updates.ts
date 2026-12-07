// This weevils' version and its updates, as Settings → Version shows them (server/updates.ts, docs/updates.md).

export type UpdateMode = 'auto' | 'ask' | 'off'
export type UpdateChannel = 'stable' | 'edge'
/** Why updates wait here: a copy being worked on (other worktrees, another branch), or no key to check them. */
export type UpdateBlocked = 'worktree' | 'branch' | 'nokey'

export interface VersionRef {
  sha: string
  /** A release's tag (v0.4.0); absent for an edge commit. */
  version?: string
  /** When the commit was made (ms). */
  at?: number
}

export interface UpdateInfo {
  channel: UpdateChannel
  mode: UpdateMode
  current: VersionRef | null
  /** What « Go back » installs: the version before, which ran here. */
  previous: VersionRef | null
  /** Ask mode: a version checked and waiting for « Update now ». */
  ready: VersionRef | null
  blocked?: UpdateBlocked
  /** The person's own change set aside by an update (it no longer fitted, or kept the new version from starting). */
  kept?: { branch: string; title: string; at: number }
  last?: { outcome: 'updated' | 'set-aside' | 'rolled-back' | 'went-back' | 'waiting' | 'reapplied' | 'reapply-failed'; at: number; to?: VersionRef }
  /** The set-aside change, brought back by the person's own agent (server/reapply.ts): an agent at it now (its session),
   *  ready for « Reapply my changes », or not possible here (a copy being worked on). */
  reapply?: { state: 'working'; session: string } | { state: 'ready' } | { state: 'blocked' }
  /** A tap still on its way (the updater runs in the background). */
  request?: 'now' | 'previous'
  checkedAt?: number
  /** When this install last took a version in (ms). */
  updatedAt?: number
  /** Not getting new versions for longer than it should: why, and since when (ms). One calm line, one tap to fix. */
  stuck?: { why: StuckWhy; since: number }
}

/** Why this install is not getting new versions (server/weevils-update records it, server/updates.ts judges how long). */
export type StuckWhy = 'unreachable' | 'signature' | 'manifest' | 'missing' | 'sideways' | 'download' | 'own-changes' | 'nodir' | 'failed' | 'busy' | 'no-check'
export const STUCK_WHYS: readonly StuckWhy[] = ['unreachable', 'signature', 'manifest', 'missing', 'sideways', 'download', 'own-changes', 'nodir', 'failed', 'busy', 'no-check']

/** The settings band's line: the version, and whether one waits for « Update now ». */
export interface VersionBrief {
  label: string
  ready?: boolean
}

/** « 0.4 » for a release (v0.4.0), « 0.4.1 » for a patch; nothing for an edge commit (shown by its date instead). */
export function versionLabel(v?: string): string | undefined {
  const m = v && /^v(\d+)\.(\d+)\.(\d+)$/.exec(v)
  return m ? (m[3] === '0' ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`) : undefined
}
