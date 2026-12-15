// Your message's stand-in in weevils next: shown the moment you send, until the server's own copy is in the thread.
// The server's copy is never the typed text as is: a photo or a file adds « (photo: /path) » or « (fichier : /path) »,
// weevils adds its ⟦weevils…⟧ context, and the snapshot keeps only the last messages. So a stand-in is not matched on
// its text alone or on a count: it ends when a user message the thread did not have when you sent arrives with the
// same words, or when as many new user messages as stand-ins up to this one have arrived (queued sends, a delayed
// outbox, a reload all keep that order), or when a new user message holds its words among others (a burst weevboss reads
// as one). The server's copy then sits in its true place, its reply under it.
import type { Message } from '../../shared/api.ts'
import type { SentPhoto } from '../../src/ui/bits.tsx'
import { userCaption } from '../../src/ui/format.ts'

/** photos: shown in its bubble as the thread will show them (bits.tsx UserPhotos). */
/** at: when you sent it. */
/** waited: the words of the messages that were waiting behind a turn when you sent this one (the server held them,
 *  out of the thread): when the thread shows them, under ids it never had, they are not this message's copy. */
export type Pending = { key: string; text: string; photos: SentPhoto[]; known: Set<string>; waited?: string[]; at?: number; /** The server answered that it has it. */ accepted?: boolean; /** A turn was already under way when you sent it: it waits behind it. */ behind?: boolean }

/** The words of a message you wrote, without what was attached or added to it. */
export const words = (text: string) =>
  userCaption(text).replace(/\((?:photo|fichier|file)\s*:\s*\/[^)\n]+\)/g, '').replace(/\s+/g, ' ').trim()

export function stillPending(pending: Pending[], messages: Message[]): Pending[] {
  const mine = messages.filter((m) => m.role === 'user')
  const taken = new Set<string>()
  return pending.filter((p, i) => {
    // New to the thread since you sent it, and not one that was already waiting then (a message that waited enters
    // the thread under a new id, alone or with the others read with it).
    const waited = [...(p.waited ?? [])]
    const fresh = mine.filter((m) => !p.known.has(m.id)).filter((m) => {
      // (A copy the server holds now is new by its id alone: those that waited then are in `known`.)
      if ((m as { held?: boolean }).held) return true
      const w = ` ${words(m.text)} `
      const old = waited.filter((x) => x && w.includes(` ${x} `))
      for (const x of old) waited.splice(waited.indexOf(x), 1)
      return !old.length
    })
    const same = fresh.find((m) => !taken.has(m.id) && words(m.text) === words(p.text))
    if (same) { taken.add(same.id); return false }
    // Messages sent while weevboss was still busy reach it together, as one message holding each one's words.
    const said = words(p.text)
    if (said && fresh.some((m) => ` ${words(m.text)} `.includes(` ${said} `))) return false
    return fresh.length < i + 1
  })
}
