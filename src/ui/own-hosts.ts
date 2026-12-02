// The addresses of this same weevils (docs/LINKS.md, « Where it lives »): the one the app is open at, its public one
// (WEEVILS_PUBLIC_URL) and the new interface's (WEEVILS_NEXT_URL). A page or app link written with any of them is
// ours and opens in place, in the app: weevboss prints the public address, while the person may be on another one
// (2026-12-02: a report link on weevils.<domain>, tapped on next.<domain>, left the app for a bare web page).
import type { Snapshot } from '../../shared/api'

const known = new Set<string>()

/** Learns this weevils' other addresses from each snapshot (its config). */
export function noteOwnHosts(config?: Partial<Snapshot['config']>): void {
  if (config?.publicHost) known.add(config.publicHost.toLowerCase())
  if (config?.nextUrl) {
    try {
      known.add(new URL(config.nextUrl).host.toLowerCase())
    } catch {}
  }
}

/** Every address that is this weevils, the current one first. */
export function ownHosts(): string[] {
  const here = typeof location === 'undefined' ? [] : [location.host.toLowerCase()]
  return [...new Set([...here, ...known])]
}

/** Test seam. */
export function forgetOwnHosts(): void {
  known.clear()
}
