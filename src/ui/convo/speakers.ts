// Who is named over a turn, in every thread (a session's page, weevboss's, a post's conversation beside For you, a side
// talk): a name only where the voice changes, and the thread's own agent never after your words or at the top, only
// where it follows another voice (weevboss's brief, another model). A thread where only you and one agent talk shows
// no « claude » over each reply: the page's head says who answers. Pure, tested (speakers.test.ts).
// 2026-12-17: For you's side and the side talks had their own loops and named every turn again; they use this now.

/** A turn's voice: « you », the thread's own agent, or anyone else (a key per author, e.g. `o:weevboss`, `devil`). */
export type Voice = 'you' | 'agent' | (string & {})

/** Whether this turn carries its speaker's name, given the voice of the turn just above it (undefined at the top). */
export function namesVoice(by: Voice, prev: Voice | undefined): boolean {
  if (by === prev) return false
  if (by === 'agent') return prev !== undefined && prev !== 'you'
  return true
}
