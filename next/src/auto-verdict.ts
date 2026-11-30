// What an automation has brought lately, in one plain verdict, for the overview of all of them (next/src/autos.tsx).
// Read from what is already there, never a model call: its runs (newest first in the snapshot), the numbers its run
// cards left (docs/automations/PROTOCOL.md, section 6: « leads », « new_leads »…) and the first sentence of what each
// run said. Pure, tested in auto-verdict.test.ts.
import type { AutoRun, Optimizer } from '../../shared/api.ts'
import { clip } from '../../shared/asks.ts'
import { runLine } from '../../shared/run-line.ts'
import { onOffOf } from './auto-state.ts'

export type Verdict =
  /** Its last runs did nothing: they failed, or stopped short on the same wall (« Stopped: … », « I couldn't … »). */
  | { kind: 'stuck'; runs: number; reason: string }
  /** It counts something (leads, ideas): how many in all, how many new since `since`. */
  | { kind: 'count'; noun: string; total?: number; fresh: number; since: number }
  /** What its last run said, in one sentence. */
  | { kind: 'said'; text: string; at: number }
  | { kind: 'none' }

const DAY = 86_400_000
/** How far back « lately » goes. */
const WINDOW = 7 * DAY
/** Runs in a row that did nothing before it reads as stuck: a weekend's two skips are not a wall. */
const STUCK_AFTER = 3

/** A run that did nothing, as it says so itself: its first words (any language an agent writes in). */
const HELD = /^(?:\p{L}+\s)?(?:stopped|skipped|blocked|halted)\b|^(?:i\s)?(?:didn['’]t|did not|couldn['’]t|could not|can['’]t|cannot|was unable)\b|^i\s(?:skipped|stopped)\b|^(?:arrêtée?|ignorée?|bloquée?|sautée?)\b|^(?:je\s)?(?:n['’]ai pas|n['’]ai rien|ne peux pas|n['’]arrive pas)|^(?:pas pu|impossible)\b/iu // i18n-ignore: words read in a run's report, never shown

/** Its one line: the run card's summary, else the first sentence of what it said. */
const lineOf = (r: AutoRun): string => (r.summary?.trim() || runLine(r.note ?? '', r.ok)).replace(/\s+/g, ' ')

/** It did nothing: it failed, or said it stopped short. */
export const held = (r: AutoRun): boolean => !r.ok || HELD.test(lineOf(r))

/**
 * Why it stopped, short and plain: « usage still not readable from automation runs ». A label before a colon
 * (« Stopped at the usage check: ») goes, a closing aside in brackets goes, and a long sentence keeps what follows
 * its « because » up to the next clause.
 */
export function reasonOf(r: AutoRun): string {
  let s = lineOf(r)
  const label = /^([^:]{1,48}):\s+(\S.*)$/u.exec(s)
  if (label && label[1].trim().split(/\s+/).length <= 6) s = label[2]
  const because = /\b(?:because|car|parce qu['’]?e?)\s+(.+)$/iu.exec(s) // i18n-ignore: words read in a run's report, never shown
  if (because && s.length > 70) s = because[1].split(/,\s*(?:so|and|donc|et)\b|[;.]\s/u)[0]
  s = s.replace(/\s*\([^)]*\)\s*\.?$/u, '').replace(/[.…\s]+$/u, '').trim()
  // Lowercase after the colon (« Usage still… » → « usage still… »), never « I » nor a name in capitals.
  return clip(/^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLocaleLowerCase() + s.slice(1) : s, 90)
}

/** A key that counts what is new (« new », « new_leads », « ideas_new »): the thing it counts, maybe empty. */
const NEW_KEY = /^new(?:_([a-z]+))?$|^([a-z]+)_new$/
/** A key that counts all of them (« total_leads », « ideas_total »). */
const TOTAL_KEY = /^total_(.+)$|^(.+)_total$/
const words = (k: string) => k.replace(/_/g, ' ').trim()

/** What its runs count, when their cards keep a « new » number: in all, and new since the window began. */
function countOf(runs: AutoRun[], now: number): Extract<Verdict, { kind: 'count' }> | null {
  const counted = runs.filter((r) => r.metrics && now - r.at <= WINDOW)
  const newest = counted[0]?.metrics
  if (!newest) return null
  const keys = Object.keys(newest)
  const fresh = keys.find((k) => NEW_KEY.test(k))
  if (!fresh) return null
  const m = NEW_KEY.exec(fresh)!
  let noun = words(m[1] ?? m[2] ?? '')
  // Its total: « total_<noun> » or « <noun>_total », else the plain key of that name, else the one other plain key
  // when the new one names nothing (« new » beside « leads »).
  const total = keys.find((k) => { const t = TOTAL_KEY.exec(k); return !!t && (!noun || words(t[1] ?? t[2]) === noun) })
    ?? keys.find((k) => k !== fresh && words(k) === noun)
    ?? (!noun ? keys.filter((k) => k !== fresh && !k.includes('_')).at(0) : undefined)
  if (!noun && total) { const t = TOTAL_KEY.exec(total); noun = words(t ? (t[1] ?? t[2]) : total) }
  const sum = counted.reduce((n, r) => n + (r.metrics?.[fresh] ?? 0), 0)
  // New (or nothing new) since its oldest run of the week.
  return { kind: 'count', noun, total: total !== undefined ? newest[total] : undefined, fresh: sum, since: counted.at(-1)!.at }
}

/** Its verdict: stuck (its last runs did nothing), what it counts, else what its last run said. */
export function verdictOf(o: Pick<Optimizer, 'state' | 'paused' | 'waiting' | 'every' | 'window' | 'onSleep' | 'runs'>, now: number): Verdict {
  const runs = [...(o.runs ?? [])].sort((a, b) => b.at - a.at)
  if (!runs.length) return { kind: 'none' }
  let streak = 0
  while (streak < runs.length && held(runs[streak])) streak++
  if (streak >= STUCK_AFTER || (streak > 0 && onOffOf(o) === 'stopped')) return { kind: 'stuck', runs: streak, reason: reasonOf(runs[0]) }
  const count = countOf(runs, now)
  if (count) return count
  const last = runs[0]
  const text = clip(runLine(last.note ?? '', last.ok) || last.summary?.trim() || '', 160)
  return text ? { kind: 'said', text, at: last.at } : { kind: 'none' }
}
