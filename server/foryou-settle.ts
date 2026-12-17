// A card that waits on the person stays true to the live state (18 Dec, the owner: « pourquoi c'est encore là si je l'ai
// déjà fait, faut que les retours soient à jour »). A post that waits on them (a sign-in, a device code, an approval)
// says how to know it is done: a check the poster gives (`weevils post --until "<command>"`), run again by the server
// in the poster's folder until it succeeds; and when it stops being valid: a time (`--expires 15m`), or by itself 15
// minutes after it was posted when it carries a device code (GitHub's, a TV's, any « enter this code »). Once done or
// expired, the card is settled: it reads as one plain line (done, or expired), it counts as seen, and it leaves the
// « new results » list and weevboss's results for good (shared/results.ts isResult). The real state decides, never
// the card's age alone: a check that fails keeps the card as it is.
import { execFile } from 'node:child_process'
import os from 'node:os'

/** What a waiting card is checked against. until: a shell check, done when it exits 0. expiresAt: when it lapses.
 *  resolved: the line it reads once done (the poster's words), else a plain « done ». */
export interface Wait {
  until?: string
  expiresAt?: number
  resolved?: string
  /** The folder the check runs in (the posting session's). */
  cwd?: string
}

/** Settled: done (its check passed) or expired (its time passed first). */
export interface Settled {
  at: number
  as: 'done' | 'expired'
}

/** A device code is good this long when the post says nothing else (GitHub's lasts 15 minutes). */
export const DEVICE_CODE_MS = 15 * 60_000
/** How long a check may run. */
export const CHECK_TIMEOUT_MS = 20_000
/** A waiting card is checked again at most this often. */
export const CHECK_EVERY_MS = 60_000
/** Past this, a card's check is no longer run (it stays as it is). */
export const CHECK_DAYS = 3
export const UNTIL_MAX = 300

// « Enter this code », a device login page, a code like ABCD-1234: detection only, never shown.
const DEVICE = /\b(?:device[- ]code|login\/device|enter (?:the|this) code|one-time code|activation code|code\s*:?\s*[A-Z0-9]{4}-[A-Z0-9]{4})\b|github\.com\/login\/device/i // i18n-ignore

/** A duration as people write it: « 15m », « 2h », « 30 » (minutes), « 1d ». null when it is none of these. */
export function durationMs(raw: unknown): number | null {
  const m = typeof raw === 'string' || typeof raw === 'number' ? /^\s*(\d+(?:\.\d+)?)\s*(s|m|min|h|d)?\s*$/i.exec(String(raw)) : null
  if (!m) return null
  const n = Number(m[1])
  const unit = (m[2] ?? 'm').toLowerCase()
  const ms = n * (unit === 's' ? 1000 : unit === 'h' ? 3_600_000 : unit === 'd' ? 86_400_000 : 60_000)
  return ms > 0 && ms <= 30 * 86_400_000 ? ms : null
}

/** A post's wait, from what it was given and what it says. undefined: it waits on nothing checkable. A jailed poster's
 *  check is never run (its expiry still counts). */
export function waitOf(given: { until?: unknown; expires?: unknown; resolved?: unknown }, text: string, now: number, opts: { cwd?: string; jailed?: boolean } = {}): Wait | undefined {
  const until = !opts.jailed && typeof given.until === 'string' ? given.until.trim().slice(0, UNTIL_MAX) : ''
  const span = durationMs(given.expires)
  const expiresAt = span ? now + span : DEVICE.test(text) ? now + DEVICE_CODE_MS : undefined
  const resolved = typeof given.resolved === 'string' ? given.resolved.replace(/\s+/g, ' ').trim().slice(0, 140) : ''
  if (!until && !expiresAt) return undefined
  return { ...(until ? { until } : {}), ...(expiresAt ? { expiresAt } : {}), ...(resolved ? { resolved } : {}), ...(until && opts.cwd ? { cwd: opts.cwd } : {}) }
}

/** Runs a check: true when it exits 0 within its time. */
export type CheckRunner = (command: string, cwd: string) => Promise<boolean>

export const runCheck: CheckRunner = (command, cwd) => new Promise((resolve) => {
  execFile('bash', ['-lc', command], { cwd, timeout: CHECK_TIMEOUT_MS, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } }, (err) => resolve(!err))
})

/**
 * The waiting cards' checks: each card at most every CHECK_EVERY_MS, one check at a time; expired ones settle without
 * a check. Calls `settle` for each card done or expired.
 */
export class SettleCheck {
  private last = new Map<string, number>()
  private running = false

  private readonly runner: CheckRunner

  constructor(runner: CheckRunner = runCheck) {
    this.runner = runner
  }

  async run(cards: { id: string; at: number; wait?: Wait; settled?: Settled; gone?: boolean }[], now: number, settle: (id: string, s: Settled) => void): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      for (const c of cards) {
        if (!c.wait || c.settled || c.gone || now - c.at > CHECK_DAYS * 86_400_000) continue
        if (c.wait.until && now - (this.last.get(c.id) ?? 0) >= CHECK_EVERY_MS) {
          this.last.set(c.id, now)
          if (await this.runner(c.wait.until, c.wait.cwd || os.homedir())) { settle(c.id, { at: now, as: 'done' }); continue }
        }
        if (c.wait.expiresAt && now >= c.wait.expiresAt) settle(c.id, { at: now, as: 'expired' })
      }
    } finally {
      this.running = false
    }
  }
}
