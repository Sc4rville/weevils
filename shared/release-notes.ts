// What waits for the next version on weevils' author's install (server/release-notes.ts, GET /api/release-notes).

export interface ReleaseNote {
  title: string
  lines: string[]
}
export interface ReleaseNotes {
  /** The last numbered release under the ref read; null before the first one. */
  released: { tag: string; version: string; at: number } | null
  /** On that ref since that release: how many commits, and the changelog's headlines added since. */
  pending: { commits: number; notes: ReleaseNote[] }
}
