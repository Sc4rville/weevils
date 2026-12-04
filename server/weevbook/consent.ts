// Consent first (asked 2026-12-04, after a friend's new Mac showed every conversation being copied right at install,
// with no word of why): nothing of the person's Claude Code and Codex conversations is copied into the weevbook until
// they said yes in the app (server/setup.ts, step 2 of the pass, or /#do=sync later), and then only what they chose:
// everything, since a date, or the conversations they picked (with the new ones from then on). An install that already
// kept them on GitHub (a vault) or on a hub said yes before: taken as « everything », and nothing changes for it.
//
// DATA_DIR/weevbook-consent.json holds the answer. The helpers here are pure or read that one file (consent.test.ts);
// weevilsd starts its writer and the first import on the signal (whenConsented).

import fs from 'node:fs'
import path from 'node:path'
import type { BackfillFilter } from './backfill.ts'

export type ConsentMode = 'all' | 'since' | 'pick'
export interface Consent {
  mode: ConsentMode
  /** since: the first day of the history kept (ms). */
  since?: number
  /** pick: the session files chosen. */
  picked?: string[]
  /** When it was given: conversations that start after it are kept too, whatever the mode. */
  at: number
  /** person: chosen in the app; vault / hub: an install that kept them before, everything as it did. */
  by: 'person' | 'vault' | 'hub'
}

export const consentFile = (dataDir: string) => path.join(dataDir, 'weevbook-consent.json')

function valid(c: unknown): c is Consent {
  if (!c || typeof c !== 'object') return false
  const o = c as Partial<Consent>
  if (o.mode !== 'all' && o.mode !== 'since' && o.mode !== 'pick') return false
  if (typeof o.at !== 'number' || !['person', 'vault', 'hub'].includes(o.by as string)) return false
  if (o.mode === 'since' && typeof o.since !== 'number') return false
  if (o.mode === 'pick' && !(Array.isArray(o.picked) && o.picked.every((f) => typeof f === 'string'))) return false
  return true
}

/** The answer given on this machine; null: not asked yet, or not answered (nothing is copied). */
export function readConsent(dataDir: string): Consent | null {
  try {
    const c: unknown = JSON.parse(fs.readFileSync(consentFile(dataDir), 'utf8'))
    return valid(c) ? c : null
  } catch {
    return null
  }
}

function writeConsent(dataDir: string, c: Consent) {
  fs.mkdirSync(dataDir, { recursive: true })
  const f = consentFile(dataDir)
  const tmp = `${f}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(c)}\n`, { mode: 0o600 })
  fs.renameSync(tmp, f)
}

/** A conversation as the writer sees it (a TranscriptStore entry, or a session file and its times). */
export interface Conv {
  file: string
  openedAt?: number
  lastActivityAt?: number
}

/** Whether one conversation may be copied: null (no answer) never; « since » by its last activity; « pick » the ones
 *  chosen. In every mode, a conversation started after the answer is kept (what « keep my conversations » means). */
export function allows(c: Consent | null): (s: Conv) => boolean {
  if (!c) return () => false
  if (c.mode === 'all') return () => true
  const picked = new Set(c.picked ?? [])
  return (s) => (!!s.openedAt && s.openedAt >= c.at) || (c.mode === 'since' ? (s.lastActivityAt ?? 0) >= (c.since ?? Infinity) : picked.has(s.file))
}

/** What the first import takes after the answer. An answer the person gave: exactly their choice. An install that
 *  kept them before (vault, hub): null, the import's own default (backfill.json of a join line, else the last 30 days). */
export function consentFilter(c: Consent): BackfillFilter | null {
  if (c.by !== 'person') return null
  if (c.mode === 'since') return { since: c.since }
  if (c.mode === 'pick') return { files: c.picked ?? [] }
  return {}
}

// ---------------------------------------------------------------- the answer, and what weevilsd starts on it

const listeners = new Set<(c: Consent) => void>()

/** The files of a weevbook copied before any answer (an earlier weevils did it at install), set aside when the person
 *  keeps less than everything: the vault then gets exactly what they chose. Moved, never deleted. */
const BOOK_FILES = ['weevbook', 'weevbook.stamp', 'weevbook-sessions.jsonl', 'weevbook-backfilled', 'weevbook-backfill.json', 'weevbook-budget.json']

/** Moves an unasked copy aside (DATA_DIR/weevbook-before-consent); the folder it went to, or null when there was none. */
export function setAsideUnasked(dataDir: string, now = Date.now()): string | null {
  const there = BOOK_FILES.filter((f) => fs.existsSync(path.join(dataDir, f)))
  if (!there.length) return null
  let to = path.join(dataDir, 'weevbook-before-consent')
  if (fs.existsSync(to)) to = `${to}-${now}`
  fs.mkdirSync(to, { recursive: true, mode: 0o700 })
  for (const f of there) fs.renameSync(path.join(dataDir, f), path.join(to, f))
  return to
}

/**
 * The person said yes (the pass, the list, a link later): their choice written, and weevilsd starts copying exactly
 * that. A first answer that keeps less than everything sets an unasked earlier copy aside first. An answer already
 * given stays (a later one only widens it to everything). `kept`: this machine keeps them already (vault, hub).
 */
export function giveConsent(dataDir: string, choice: Pick<Consent, 'mode' | 'since' | 'picked'>, o: { now?: number; kept?: boolean } = {}): Consent {
  const before = readConsent(dataDir)
  if (before && !(choice.mode === 'all' && before.mode !== 'all')) return before
  const c: Consent = { mode: choice.mode, ...(choice.mode === 'since' ? { since: choice.since } : {}), ...(choice.mode === 'pick' ? { picked: [...new Set(choice.picked ?? [])] } : {}), at: before?.at ?? o.now ?? Date.now(), by: 'person' }
  if (!valid(c)) throw new Error(`not a choice: ${choice.mode}`) // i18n-ignore: a programming error, never shown
  if (!before && c.mode !== 'all' && !o.kept) setAsideUnasked(dataDir, c.at)
  // Everything, over a copy an earlier weevils made of the last 30 days without asking: that copy stays (it is theirs),
  // and the first import is owed again, all of it this time (it skips what the copy holds already).
  if (!before && c.mode === 'all' && !o.kept) for (const f of ['weevbook-backfilled', 'weevbook-backfill.json']) fs.rmSync(path.join(dataDir, f), { force: true })
  writeConsent(dataDir, c)
  for (const l of listeners) l(c)
  return c
}

/**
 * The answer, now or later: `start` runs once, with it. An install that keeps its conversations already (a vault set
 * up here, a hub) is taken as « everything » at once, also when its vault is set up while weevilsd runs (by hand, or a
 * machine that joins). Until then nothing runs and nothing is logged. `change`: every answer after the first (wider).
 */
export function whenConsented(o: { dataDir: string; kept: () => 'vault' | 'hub' | null; pollMs?: number; now?: () => number }, start: (c: Consent) => void, change?: (c: Consent) => void): { stop(): void } {
  let started = false
  const go = (c: Consent) => {
    if (started) return change?.(c)
    started = true
    start(c)
  }
  const look = () => {
    let c = readConsent(o.dataDir)
    if (!c) {
      const by = o.kept()
      if (by) writeConsent(o.dataDir, (c = { mode: 'all', at: (o.now ?? Date.now)(), by }))
    }
    if (c && !started) go(c)
  }
  listeners.add(go)
  look()
  const timer = started ? null : setInterval(() => (started ? clearInterval(timer!) : look()), o.pollMs ?? 10_000)
  timer?.unref?.()
  return {
    stop() {
      listeners.delete(go)
      if (timer) clearInterval(timer)
    },
  }
}
