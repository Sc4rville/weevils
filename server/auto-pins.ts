// Pins are the person's own (2026-12-23): nothing pins a repo by itself any more. A repo not pinned shows in the side
// bar only while it works and 15 minutes after (shared/side-bar-projects.ts). Until then, a repo met in use was pinned
// once by itself (the former auto-pin rule): autoPinsToClear names those pins, removed once (core.ts clearAutoPins).
//
// A fresh install with nothing pinned and nothing switched off yet pins the person's most recently active GitHub repos
// once (firstGithubPins), so a new user's side bar shows their real projects from the start.
import { familyOf } from './projects.ts'

export const RECENT = 3 * 24 * 3600_000
/** A GitHub repo pushed within this is one the person works on now. */
export const GITHUB_RECENT = 30 * 24 * 3600_000
export const GITHUB_PINS = 3

/** The pins the former auto-pin rule wrote: each pinned repo of a project it had met (`met`: project ids and repos),
 *  weevils' own repo aside. `owner`: the project a repo belongs to. */
export function autoPinsToClear(pinned: readonly string[], met: readonly string[], owner: (repo: string) => string, self?: string): string[] {
  const seen = new Set(met)
  return pinned.filter((r) => r !== self && (seen.has(r) || seen.has(owner(r))))
}

/** weevils' own storage on GitHub (the weevbook vault and its raw copies): never a project of the person's. */
export const storageRepo = (r: { name: string; description?: string }) => /^weevbook-/.test(r.name) || r.description === 'Encrypted copy kept by weevils'

/** The person's most recently pushed GitHub repos (newest first), one per product, never weevils' own family nor its
 *  storage nor one switched off: what a fresh install pins. `self`: weevils' own repo here, when it has one. */
export function firstGithubPins(repos: { name: string; pushedAt: number; description?: string }[], hidden: string[], self: string | undefined, now: number): string[] {
  const seen = new Set<string>(self ? [familyOf(self)] : [])
  const out: string[] = []
  for (const r of [...repos].sort((a, b) => b.pushedAt - a.pushedAt)) {
    if (out.length >= GITHUB_PINS || now - r.pushedAt > GITHUB_RECENT) break
    const fam = familyOf(r.name)
    if (storageRepo(r) || seen.has(fam) || hidden.includes(r.name) || hidden.includes(fam)) continue
    seen.add(fam)
    out.push(r.name)
  }
  return out
}
