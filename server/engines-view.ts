/**
 * Which AI engines the app may name and offer: the ones the person connected on purpose (server/ai-consent.ts) and
 * that are still signed in. A sign-in found on the machine is never one of them until the tap (Reported 2026-12-05).
 */
import type { Tool } from '../shared/api.ts'
import { allowedEngines } from './ai-consent.ts'

/** The connected engines, from each engine's sign-in as the setup flags already read it (no second read). */
export function connectedEngines(signedIn: Record<Tool, boolean>): Tool[] {
  return allowedEngines().filter((t) => signedIn[t])
}
