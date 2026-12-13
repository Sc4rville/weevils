// How weevils starts an agent: the base command (with or without permission prompts) and, for project sessions only,
// the standing plain-voice rule (server/i18n/plain-voice.ts). weevboss keeps the bare command: it has its own system
// prompt (server/boss-turns.ts, --append-system-prompt-file) and its own voice.
//
// Agents run on their own by default (no permission prompt); the person chooses in the app, once for every machine
// (Your factory > Intelligence > Agents, server/ask-follow.ts) and per session (server/agent-modes.ts).
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { installationLang, type Lang } from './i18n.ts'
import { which, type Platform } from './platform.ts'
import PlainVoice from './i18n/plain-voice.ts'
import LivingResults from './i18n/living-results.ts'
import ReadableReplies from './i18n/readable-replies.ts'
import AgentTools from './i18n/agent-tools.ts'

/** weevils runs as root here: Claude Code refuses to skip its permission prompts then, so agents always ask. */
export const runsAsRoot = (): boolean => process.getuid?.() === 0

/** The global choice: agents ask before acting (answered from the app) only when the person chose it (WEEVILS_SAFE=1,
 *  written by the app's « Ask me », or an older installer's default kept as it was), or as root. Unset, 0 or anything
 *  else: they run on their own. */
export const askPermissions = (env: NodeJS.ProcessEnv = process.env, root: boolean = runsAsRoot()): boolean => root || env.WEEVILS_SAFE?.trim() === '1'

/** Claude Code, asking or not. Asking is said explicitly (--permission-mode default): with no flag, a session would take
 *  the person's own default mode from ~/.claude/settings.json, bypassPermissions included, and never ask. */
export const claudeCommand = (ask: boolean): string[] => (ask ? ['claude', '--permission-mode', 'default'] : ['claude', '--dangerously-skip-permissions'])
/** Codex's flags, asking or not. Asking is said explicitly too (approvals on request, writes inside the folder only):
 *  with no flag, ~/.codex/config.toml's approval_policy = "never" or sandbox_mode = "danger-full-access" would win. */
export const codexFlags = (ask: boolean): string[] => (ask ? ['-a', 'on-request', '-s', 'workspace-write'] : ['--dangerously-bypass-approvals-and-sandbox'])

/** Whether a command weevils launches asks before acting: read from its own flags (undefined: not an agent command
 *  weevils built, nothing to say). */
export function launchAsks(command: readonly string[]): boolean | undefined {
  if (command.includes('--dangerously-skip-permissions') || command.includes('--dangerously-bypass-approvals-and-sandbox')) return false
  if (command.includes('--permission-mode') || command.includes('on-request')) return true
  return undefined
}

/** weevboss's Claude command, bare. Read at each launch (the global choice): a switch in the app, or a secondary
 *  machine following the main one's (server/ask-follow.ts), needs no restart. */
export const bossClaude = (ask: boolean = askPermissions()): string[] => claudeCommand(ask)
/** weevboss's Codex flags, bare. */
export const bossCodexFlags = (ask: boolean = askPermissions()): string[] => codexFlags(ask)

/** The rule, in the installation's language (the one picked in the app), read at launch time. */
export const plainVoice = (l: Lang = installationLang()): string => PlainVoice[l].rule

export const projectInstructions = (l: Lang = installationLang()): string => plainVoice(l) + '\n\n' + ReadableReplies[l].rule + '\n\n' + AgentTools[l].rule + '\n\n' + LivingResults[l].rule

/** The documentation protocol's hooks (server/docs-hook.mjs, docs/project-docs.md), only in a repo that has
 *  docs/project: a session starts knowing where the project stands, and one that landed commits without touching its
 *  docs is asked once to record the work before it stops. Not in the system prompt: the instructions above already
 *  take a good part of what tmux holds for a whole launch (agent-launch.test.ts), and a repo without the protocol pays
 *  nothing. */
export const DOCS_HOOK = path.join(import.meta.dirname, 'docs-hook.mjs')
/** The settings a project session's Claude gets on its command line: hooks from here are added to the person's own
 *  (weevils' state hooks keep running). */
export function projectSettings(l: Lang = installationLang(), node: string = guardNode()): string {
  const hook = [{ hooks: [{ type: 'command', command: `${quote(node)} ${quote(DOCS_HOOK)} --lang ${l}`, timeout: 10 }] }]
  return JSON.stringify({ hooks: { SessionStart: hook, Stop: hook } })
}

/** A project session's Claude command: the bare one plus the plain-voice rule appended to Claude Code's system prompt.
 *  ask: the session's own mode (server/agent-modes.ts), the global choice by default. docs: the documentation hooks'
 *  --settings; off for a command that brings its own (an automation's safety settings, optimizers.ts SAFETY_ARGS): with
 *  two, one would shadow the other. */
export const projectClaude = (l?: Lang, ask: boolean = askPermissions(), docs = true): string[] =>
  [...claudeCommand(ask), ...(docs ? ['--settings', projectSettings(l)] : []), '--append-system-prompt', projectInstructions(l)]

/** A project session's Codex flags (after « codex » or « codex resume »): the rule as developer instructions. The value
 *  is TOML; a JSON string is a valid TOML basic string. */
export const projectCodexFlags = (l?: Lang, ask: boolean = askPermissions()): string[] => [...codexFlags(ask), '-c', `developer_instructions=${JSON.stringify(projectInstructions(l))}`]

/** A Codex session on Codex's shared app-server (WEEVILS_CODEX_SOCKET). The TUI connected with --remote does not send
 *  its own folder: without -C its thread starts in the server's folder, so the session works elsewhere and its
 *  transcript never matches its pane (13/12: a session launched in ~/projects/moves ran in ~/projects/weevils). */
export const remoteCodexCommand = (socket: string, cwd: string, flags: string[], text?: string): string[] =>
  ['codex', '--remote', `unix://${socket}`, '-C', cwd, ...flags, ...(text ? [text] : [])]

/** Codex in an unattended run (an automation, server/optimizers.ts): working on its own, it never waits for an approval
 *  nobody would give, and it keeps Codex's own sandbox (writes in its folder only), part of the run's jail with bwrap,
 *  the deny list and the barriers: never the bypass flag, whatever the global choice. Asking: as a project session. */
export const unattendedCodexFlags = (l?: Lang, ask: boolean = askPermissions()): string[] =>
  ask ? projectCodexFlags(l, true) : ['-a', 'never', '-s', 'workspace-write', '-c', `developer_instructions=${JSON.stringify(projectInstructions(l))}`]

// ---------------------------------------------------------------- on a Mac: agents keep out of the private folders

/** The guard Claude Code (and Codex) runs before each tool call of an agent weevils starts on a Mac (server/mac-guard.mjs):
 *  no walk from the home folder, no look into Music, Photos, Documents, Desktop, Downloads, iCloud or other apps' data
 *  unless the person names it, no AppleScript or Keychain secret unasked. Every program weevils starts counts as
 *  weevils for macOS, so each of those would be a permission prompt naming weevils (2026-12-04, a friend's new Mac). */
export const MAC_GUARD = path.join(import.meta.dirname, 'mac-guard.mjs')

/** node as the agent's shell finds it (Homebrew's link, which outlives an upgrade), else the one running now. */
const guardNode = (): string => which('node') ?? process.execPath
const quote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`
const guardCommand = (node: string): string => `${quote(node)} ${quote(MAC_GUARD)}`

/** A Claude command with the guard: merged into its own --settings when it has one (only one is read), else its own. */
export function withMacGuard(command: string[], platform: Platform = process.platform, node: string = guardNode()): string[] {
  if (platform !== 'darwin') return command
  const at = command.findIndex((a) => a === 'claude' || a.endsWith('/claude'))
  if (at < 0) return command
  const hook = { matcher: '*', hooks: [{ type: 'command', command: guardCommand(node), timeout: 10 }] }
  const s = command.indexOf('--settings', at)
  if (s >= 0 && s + 1 < command.length) {
    try {
      const v = JSON.parse(command[s + 1]) as { hooks?: Record<string, unknown[]> }
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        if (JSON.stringify(v.hooks?.PreToolUse ?? []).includes('mac-guard.mjs')) return command
        const hooks = { ...(v.hooks ?? {}), PreToolUse: [...(v.hooks?.PreToolUse ?? []), hook] }
        return [...command.slice(0, s + 1), JSON.stringify({ ...v, hooks }), ...command.slice(s + 2)]
      }
    } catch {
      /* a settings file: the guard comes in its own --settings below */
    }
  }
  return [...command.slice(0, at + 1), '--settings', JSON.stringify({ hooks: { PreToolUse: [hook] } }), ...command.slice(at + 1)]
}

/** Codex's flags for the same guard (Codex's hooks, same format), when this Codex has them. Autonomous sessions only:
 *  running its hooks takes --dangerously-bypass-hook-trust, which would also run a project's own hooks unasked, no
 *  more than such an agent may do anyway; a session that asks before acting keeps Codex's hook trust as it is. */
export function codexMacGuard(command: string[], platform: Platform = process.platform, help: (bin: string) => string = codexTopHelp, node: string = guardNode()): string[] {
  if (platform !== 'darwin' || !command.includes('--dangerously-bypass-approvals-and-sandbox')) return command
  const at = command.findIndex((a) => a === 'codex' || a.endsWith('/codex'))
  if (at < 0 || !/--dangerously-bypass-hook-trust\b/.test(help(command[at])) || command.some((a) => a.includes('mac-guard.mjs'))) return command
  const hooks = `hooks.PreToolUse=[{matcher="*",hooks=[{type="command",command=${JSON.stringify(guardCommand(node))}}]}]`
  return [...command.slice(0, at + 1), '--enable', 'codex_hooks', '--dangerously-bypass-hook-trust', '-c', hooks, ...command.slice(at + 1)]
}

const codexHelps = new Map<string, string>()
/** `codex --help`, once per binary: an older Codex refuses flags it does not know. */
function codexTopHelp(bin: string): string {
  let h = codexHelps.get(bin)
  if (h === undefined) {
    try {
      h = execFileSync(bin, ['--help'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
    } catch {
      h = ''
    }
    codexHelps.set(bin, h)
  }
  return h
}
