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
  last?: { outcome: UpdateOutcome; at: number; to?: VersionRef }
  /** The set-aside change, brought back by the person's own agent (server/reapply.ts): an agent at it now (its session),
   *  ready for « Reapply my changes », or not possible here (a copy being worked on). */
  reapply?: { state: 'working'; session: string } | { state: 'ready' } | { state: 'blocked' }
  /** A tap still on its way (the updater runs in the background). */
  request?: 'now' | 'previous'
  /** A new version meets the person's own changes and waits for their answer (docs/updates.md « When an update meets
   *  your own changes »): « apply it, keeping what you added? », or, when both changed the same lines, keep my version /
   *  take the new one / let weevboss rebuild my change. Unanswered by <until>, it goes on by itself. */
  question?: UpdateQuestion
  /** This install's history, newest first: the person's own changes and the versions it ran, each one a version to go
   *  back (or forward) to. */
  history?: HistoryRow[]
  /** Files changed here and not saved as a version yet (they travel with updates all the same). */
  loose?: boolean
  checkedAt?: number
  /** When this install last took a version in (ms). */
  updatedAt?: number
  /** Not getting new versions for longer than it should: why, and since when (ms). One calm line, one tap to fix. */
  stuck?: { why: StuckWhy; since: number }
}

export type UpdateOutcome = 'updated' | 'set-aside' | 'rolled-back' | 'went-back' | 'waiting' | 'reapplied' | 'reapply-failed' | 'kept-mine'
export const UPDATE_OUTCOMES: readonly UpdateOutcome[] = ['updated', 'set-aside', 'rolled-back', 'went-back', 'waiting', 'reapplied', 'reapply-failed', 'kept-mine']

export interface UpdateQuestion {
  kind: 'apply' | 'conflict'
  to: VersionRef
  /** Their own change, in their words (its first commit's subject); absent when it was never saved as a version. */
  title?: string
  since: number
  until: number
}

/** A row of the history: a change of the person's own (mine), the weevils version under them (base), a version this
 *  install ran (update), or what it left when it went back (left). « Go back to this version » installs <head>. */
export interface HistoryRow {
  kind: 'mine' | 'base' | 'update' | 'left'
  head: string
  at: number
  /** mine: its subject. The others: the weevils version's name (« 1.2 », a short commit). */
  title: string
  /** What this install runs now. */
  current?: true
  /** The version before as an older install recorded it: reached through « Go back » (weevils-update --previous). */
  previous?: true
}

/** Why this install is not getting new versions (server/weevils-update records it, server/updates.ts judges how long). */
export type StuckWhy = 'unreachable' | 'signature' | 'manifest' | 'missing' | 'sideways' | 'download' | 'own-changes' | 'nodir' | 'failed' | 'busy' | 'no-check'
export const STUCK_WHYS: readonly StuckWhy[] = ['unreachable', 'signature', 'manifest', 'missing', 'sideways', 'download', 'own-changes', 'nodir', 'failed', 'busy', 'no-check']

/** The settings band's line: the version, and whether one waits for « Update now ». */
export interface VersionBrief {
  label: string
  ready?: boolean
  /** A new version waits for the person's answer (it meets their own changes). */
  question?: boolean
}

/** « 0.4 » for a release (v0.4.0), « 0.4.1 » for a patch; nothing for an edge commit (shown by its date instead). */
export function versionLabel(v?: string): string | undefined {
  const m = v && /^v(\d+)\.(\d+)\.(\d+)$/.exec(v)
  return m ? (m[3] === '0' ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`) : undefined
}
