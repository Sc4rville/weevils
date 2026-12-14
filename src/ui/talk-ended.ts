// Talks that ended under the person's eyes (wrapped up, an action sent, taken to weevboss): the card stays where it is
// for this visit of For you, with its last line and what happened; it leaves the stream on the next visit. Kept on
// the device only, in memory. No import here: the stream's format rules (foryou-format.ts) read it too.

const ended = new Set<string>()

/** True for a talk (its id) that ended here during this visit. */
export const endedHere = (id: string) => ended.has(id)

export function noteEnded(id: string) {
  ended.add(id)
}

/** The visit is over (For you left): the ended talks leave with it. */
export function forgetEnded() {
  ended.clear()
}
