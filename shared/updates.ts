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
  last?: { outcome: 'updated' | 'set-aside' | 'rolled-back' | 'went-back' | 'waiting'; at: number; to?: VersionRef }
  /** A tap still on its way (the updater runs in the background). */
  request?: 'now' | 'previous'
  checkedAt?: number
}

/** The settings band's line: the version, and whether one waits for « Update now ». */
export interface VersionBrief {
  label: string
  ready?: boolean
}

/** The maintainer's own install (WEEVILS_EDGE_REPORT=1, server/edge-report.ts): the next stable release. */
export interface ReleaseView {
  /** The commit that goes out next, absent when nothing waits. */
  sha?: string
  /** Since when it runs here (ms). */
  since?: number
  /** When it goes out by itself (ms); absent while paused or not yet clean. */
  promotesAt?: number
  held: boolean
}
export type ReleaseOp = 'promote' | 'skip' | 'hold' | 'resume'

/** « 0.4 » for a release (v0.4.0), « 0.4.1 » for a patch; nothing for an edge commit (shown by its date instead). */
export function versionLabel(v?: string): string | undefined {
  const m = v && /^v(\d+)\.(\d+)\.(\d+)$/.exec(v)
  return m ? (m[3] === '0' ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`) : undefined
}
