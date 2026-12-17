/**
 * Which AI subscriptions the person chose for weevils (docs/onboarding.md « Consent »). Credentials found on the
 * machine (Claude Code's or Codex's sign-in) are a fact, never a choice: until the person taps to connect an engine,
 * nothing runs on that account — no model call, no token read, no usage asked, no process started under it — and
 * nothing says it is « connected ». Reported 2026-12-05 by a newcomer on a fresh Mac: the first message said
 * « Claude ✓ already connected, it just answered me. ChatGPT too ✓ », which felt like « I already hacked all your AIs ».
 *
 * An install from before this rule (installedAt() 0) keeps every engine it had: nothing changes for it.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Tool } from '../shared/api.ts'
import { DATA_DIR, installedAt } from './config.ts'

export interface AiConsent {
  /** Each engine the person connected, with when (ms). */
  engines: Partial<Record<Tool, number>>
}

const file = () => path.join(DATA_DIR, 'ai-consent.json')
let cache: { stamp: string; v: AiConsent } | null = null
const stamp = (f: string) => {
  try {
    const s = fs.statSync(f)
    return `${s.mtimeMs}:${s.size}`
  } catch {
    return ''
  }
}

/** What the person chose (an empty choice when nothing was chosen yet). */
export function readAiConsent(): AiConsent {
  const f = file()
  const st = stamp(f)
  if (cache && cache.stamp === st) return cache.v
  let v: AiConsent = { engines: {} }
  try {
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'))
    const engines: AiConsent['engines'] = {}
    for (const t of ['claude', 'codex'] as const) if (typeof raw?.engines?.[t] === 'number') engines[t] = raw.engines[t]
    v = { engines }
  } catch {
    /* nothing chosen yet */
  }
  cache = { stamp: st, v }
  return v
}

/** May weevils use this engine's account (call its model, read its token, ask its usage)? */
export function aiAllowed(tool: Tool): boolean {
  return installedAt() === 0 || !!readAiConsent().engines[tool]
}

/** The engines the person connected (every engine for an install from before the rule). */
export function allowedEngines(): Tool[] {
  return (['claude', 'codex'] as const).filter(aiAllowed)
}

/** Your factory's Intelligence switches (core.ts FactoryState.intelOff, server/your-factory.ts), read live once core
 *  gives them (`readSwitches`); none before. */
let switches: () => readonly string[] = () => []
export function readSwitches(read: () => readonly string[]): void {
  switches = read
}

/** Switched off in Your factory (whatever else is true of it). */
export const switchedOff = (tool: Tool): boolean => switches().includes(tool)

/** May new work go to this engine (a session, weevboss's turn, a helper, an automation): connected by the person and
 *  switched on in Your factory. Switched off, nothing new is handed to it, nothing of it is signed out or deleted, and
 *  what already runs on it goes on. A switch never leaves weevils with no AI: when the other engine cannot take
 *  anything either (not connected, or switched off too), the one switched off still does. */
export function engineOn(tool: Tool): boolean {
  if (!aiAllowed(tool)) return false
  if (!switchedOff(tool)) return true
  const other: Tool = tool === 'claude' ? 'codex' : 'claude'
  return !aiAllowed(other) || switchedOff(other)
}

/** Has the person connected at least one engine? */
export const aiChosen = (): boolean => allowedEngines().length > 0

/** The person tapped to connect this engine: from now on weevils may use its account. */
export function allowAi(tool: Tool, at = Date.now()): void {
  const v = readAiConsent()
  if (v.engines[tool]) return
  const next: AiConsent = { engines: { ...v.engines, [tool]: at } }
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = `${file()}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(next) + '\n', { mode: 0o600 })
  fs.renameSync(tmp, file())
  cache = null
}

/**
 * A machine of the person's that is not the main one takes the engines they connected on the main one (2026-12-17: a
 * 12-core server, signed in to Claude, refused every session the main machine sent it, « Claude is not installed or
 * connected on this machine », because its own app never ran the onboarding that asks; the work fell back to a
 * desktop at load 47). The main machine sends the engines connected there with each session it starts on this one
 * (`connected`) and when it signs Claude in here; the person linked this machine to it, so their choice there holds
 * here. Only on a machine that is not the main one; only the engine of that start. Returns whether it was taken now.
 */
export function takeFromMain(connected: unknown, tool: Tool, main: boolean): boolean {
  if (main || !Array.isArray(connected) || !connected.includes(tool) || aiAllowed(tool)) return false
  allowAi(tool)
  return true
}

/** Tests only: forget every choice. */
export function forgetAiConsent(): void {
  fs.rmSync(file(), { force: true })
  cache = null
}
