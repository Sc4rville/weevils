// Project session agents (Claude Code and Codex) start with the plain-voice rule; weevboss never does.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { bossClaude, bossCodexFlags, DOCS_HOOK, plainVoice, projectInstructions, projectClaude, projectCodexFlags, projectSettings, withMacGuard } from './agent-launch.ts'
import PlainVoice from './i18n/plain-voice.ts'

const CLAUDE = bossClaude()
const CODEX_FLAGS = bossCodexFlags()
const src = (f: string) => fs.readFileSync(path.join(import.meta.dirname, f), 'utf8')

describe('the plain-voice rule', () => {
  it('is short, plain, and in the app language', () => {
    expect(plainVoice('fr')).toBe(PlainVoice.fr.rule)
    expect(plainVoice('en')).toBe(PlainVoice.en.rule)
    expect(plainVoice('fr')).toMatch(/en français/)
    expect(plainVoice('en')).toMatch(/in English/)
    for (const l of ['fr', 'en'] as const) {
      expect(plainVoice(l)).toMatch(/2 (à|to) 4/)
      expect(plainVoice(l).length).toBeLessThan(700)
    }
  })

  it('Claude: appended to the system prompt of a project session, in either language', () => {
    for (const l of ['fr', 'en'] as const) {
      const c = projectClaude(l)
      expect(c.slice(0, CLAUDE.length)).toEqual([...CLAUDE])
      expect(c.slice(CLAUDE.length)).toEqual(['--settings', projectSettings(l), '--append-system-prompt', projectInstructions(l)])
    }
  })

  it('Claude: the documentation protocol as hooks added to the person\'s own, never in the system prompt', () => {
    for (const l of ['fr', 'en'] as const) {
      expect(projectInstructions(l)).not.toContain('docs/project')
      // tmux takes a whole launch in one message (16 KB): weevils' instructions go whole (core.ts spawn), the start
      // message is cut at TERMINAL_MAX, and the session's environment and the Mac guard need the rest.
      const size = (a: string[]) => a.reduce((n, x) => n + Buffer.byteLength(x) + 1, 0)
      const TERMINAL_MAX = Number(/export const TERMINAL_MAX = (\d+)/.exec(src('core.ts'))![1])
      expect(size(projectClaude(l)) + TERMINAL_MAX).toBeLessThan(14_000)
      expect(size(projectCodexFlags(l)) + TERMINAL_MAX).toBeLessThan(14_000)
      const s = JSON.parse(projectSettings(l, '/usr/bin/node'))
      expect(Object.keys(s.hooks)).toEqual(['SessionStart', 'Stop'])
      for (const e of ['SessionStart', 'Stop']) expect(s.hooks[e][0].hooks[0]).toEqual({ type: 'command', command: `'/usr/bin/node' '${DOCS_HOOK}' --lang ${l}`, timeout: 10 })
      expect(fs.existsSync(DOCS_HOOK)).toBe(true)
    }
    // A command that brings its own settings (an automation's deny list) gets none of these: never two --settings.
    expect(projectClaude('en', false, false)).not.toContain('--settings')
    expect(src('core.ts')).toMatch(/projectClaude\(undefined, undefined, !args\.includes\('--settings'\)\), \.\.\.args/)
    // On a Mac, the guard joins the same --settings (only one is read).
    const mac = withMacGuard(projectClaude('en'), 'darwin', '/opt/homebrew/bin/node')
    expect(mac.filter((a) => a === '--settings')).toHaveLength(1)
    expect(Object.keys(JSON.parse(mac[mac.indexOf('--settings') + 1]).hooks).sort()).toEqual(['PreToolUse', 'SessionStart', 'Stop'])
  })

  it('Codex: developer instructions, a TOML string that reads back as the rule', () => {
    for (const l of ['fr', 'en'] as const) {
      const f = projectCodexFlags(l)
      expect(f.slice(0, CODEX_FLAGS.length)).toEqual([...CODEX_FLAGS])
      const [flag, kv] = f.slice(CODEX_FLAGS.length)
      expect(flag).toBe('-c')
      const [key, value] = [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]
      expect(key).toBe('developer_instructions')
      // A JSON string with only \" \\ \n \t \uXXXX escapes is a valid TOML basic string.
      expect(value).toMatch(/^"(?:[^"\\]|\\["\\nt]|\\u[0-9a-f]{4})*"$/)
      expect(JSON.parse(value)).toBe(projectInstructions(l))
      expect(projectInstructions(l)).toContain('weevils page')
      expect(projectInstructions(l)).toContain('weevils post')
      // One product, one GitHub repo: a session never makes a satellite repo unless the person asks for one.
      expect(projectInstructions(l)).toContain('gh repo create')
      // Every session gives the exact page that does the thing (2026-12-15), never a homepage.
      expect(projectInstructions(l)).toContain('(https://hpanel.hostinger.com/domain/example.com/dns)')
      // Every UI change fits the design system already there (the owner's TLOU rule, 2026-12-17).
      expect(projectInstructions(l)).toContain('docs/design/fit-the-system.md')
    }
  })

  it('weevboss keeps the bare commands', () => {
    const bare = [...CLAUDE, ...CODEX_FLAGS].join(' ')
    expect(bare).not.toContain('--append-system-prompt')
    expect(bare).not.toContain('developer_instructions')
    // boss-turns builds weevboss's own command from core's bare one.
    expect(src('boss-turns.ts')).not.toMatch(/projectClaude|projectCodexFlags|plain-voice/)
    const core = src('core.ts')
    const bossSpawns = core.split('\n').filter((l) => /this\.spawn\('(claude|codex)', ORCH_DIR/.test(l))
    expect(bossSpawns.length).toBeGreaterThanOrEqual(3)
    for (const l of bossSpawns) expect(l).not.toMatch(/project(Claude|CodexFlags)/)
    // ... and the commands they spawn (resumed or new, Claude or Codex) are built from the bare ones.
    for (const l of core.split('\n').filter((x) => /const command = known \?/.test(x))) expect(l).not.toMatch(/project(Claude|CodexFlags)/)
    expect(core).toContain('turns.prepare({ id, claude: bossClaude()')
  })
})

describe('permission prompts', () => {
  it('agents work on their own by default; only WEEVILS_SAFE=1 (« Ask me ») or root makes them ask', async () => {
    const { askPermissions } = await import('./agent-launch.ts')
    expect(askPermissions({}, false)).toBe(false)
    expect(askPermissions({ WEEVILS_SAFE: '' }, false)).toBe(false)
    expect(askPermissions({ WEEVILS_SAFE: '0' }, false)).toBe(false)
    expect(askPermissions({ WEEVILS_SAFE: '1' }, false)).toBe(true)
    expect(askPermissions({ WEEVILS_SAFE: ' 1 ' }, false)).toBe(true)
    // Claude Code refuses to skip its prompts as root: always asking there.
    expect(askPermissions({}, true)).toBe(true)
    expect(askPermissions({ WEEVILS_SAFE: '0' }, true)).toBe(true)
  })
  it('with nothing set (a test HOME, not root): sessions and weevboss start without prompts', () => {
    expect(CLAUDE).toEqual(['claude', '--dangerously-skip-permissions'])
    expect(CODEX_FLAGS).toEqual(['--dangerously-bypass-approvals-and-sandbox'])
    expect(projectClaude('en').slice(0, 2)).toEqual(['claude', '--dangerously-skip-permissions'])
    expect(projectCodexFlags('en')[0]).toBe('--dangerously-bypass-approvals-and-sandbox')
  })
  it('asking is said explicitly, so the person\'s own default mode cannot skip it', async () => {
    // No flag would let ~/.claude/settings.json (defaultMode: bypassPermissions) or ~/.codex/config.toml
    // (approval_policy = "never", sandbox_mode = "danger-full-access") decide, and the session would never ask.
    const { claudeCommand, codexFlags } = await import('./agent-launch.ts')
    expect(claudeCommand(true)).toEqual(['claude', '--permission-mode', 'default'])
    expect(codexFlags(true)).toEqual(['-a', 'on-request', '-s', 'workspace-write'])
    expect(claudeCommand(false)).toEqual(['claude', '--dangerously-skip-permissions'])
    expect(codexFlags(false)).toEqual(['--dangerously-bypass-approvals-and-sandbox'])
  })
  it('a session\'s own choice overrides the global one at launch', () => {
    expect(projectClaude('en', true).slice(0, 3)).toEqual(['claude', '--permission-mode', 'default'])
    expect(projectClaude('en', true).join(' ')).not.toMatch(/dangerously/)
    expect(projectCodexFlags('en', true).slice(0, 4)).toEqual(['-a', 'on-request', '-s', 'workspace-write'])
    expect(projectClaude('en', false).slice(0, 2)).toEqual(['claude', '--dangerously-skip-permissions'])
  })
  it('an unattended Codex run keeps its sandbox: never the bypass flag, never waiting for an approval', async () => {
    const { unattendedCodexFlags } = await import('./agent-launch.ts')
    expect(unattendedCodexFlags('en', false).slice(0, 4)).toEqual(['-a', 'never', '-s', 'workspace-write'])
    expect(unattendedCodexFlags('en', false).join(' ')).not.toMatch(/dangerously/)
    expect(unattendedCodexFlags('en', true)).toEqual(projectCodexFlags('en', true))
  })
  it('a Codex session on the shared app-server starts its thread in its own folder, not the server\'s', async () => {
    // 13/12: launched in ~/projects/moves, the thread took the server's folder (~/projects/weevils) and weevils showed
    // an empty row beside the conversation. The TUI connected with --remote only sends a folder given with -C.
    const { remoteCodexCommand } = await import('./agent-launch.ts')
    const cmd = remoteCodexCommand('/tmp/codex.sock', '/home/u/projects/moves', projectCodexFlags('en'), 'build it')
    expect(cmd.slice(0, 5)).toEqual(['codex', '--remote', 'unix:///tmp/codex.sock', '-C', '/home/u/projects/moves'])
    expect(cmd.at(-1)).toBe('build it')
    expect(remoteCodexCommand('/tmp/codex.sock', '/p', [], '')).toEqual(['codex', '--remote', 'unix:///tmp/codex.sock', '-C', '/p'])
  })
  it('a launched command says how it was launched', async () => {
    const { launchAsks } = await import('./agent-launch.ts')
    expect(launchAsks([...projectClaude('en', true), '--resume', 'x', 'hi'])).toBe(true)
    expect(launchAsks([...projectClaude('en', false), '--session-id', 'x'])).toBe(false)
    expect(launchAsks(['codex', ...projectCodexFlags('en', true), 'hi'])).toBe(true)
    expect(launchAsks(['codex', ...projectCodexFlags('en', false), 'hi'])).toBe(false)
    expect(launchAsks(['bash', '-lc', 'ls'])).toBeUndefined()
  })
  it('read at each launch: a switch in the app, or a machine that follows the main one, needs no restart', () => {
    const before = process.env.WEEVILS_SAFE
    try {
      process.env.WEEVILS_SAFE = '1'
      expect(bossClaude()).toEqual(['claude', '--permission-mode', 'default'])
      expect(bossCodexFlags()).toEqual(['-a', 'on-request', '-s', 'workspace-write'])
      expect(projectClaude('en').slice(0, 3)).toEqual(['claude', '--permission-mode', 'default'])
      process.env.WEEVILS_SAFE = '0'
      expect(bossClaude()).toEqual(['claude', '--dangerously-skip-permissions'])
    } finally {
      if (before === undefined) delete process.env.WEEVILS_SAFE
      else process.env.WEEVILS_SAFE = before
    }
  })
  it('wv, the terminal launcher, works the same way: on its own unless « Ask me » (or root)', () => {
    const wv = src('wv')
    expect(wv).toMatch(/if \[ "\$\{WV_SAFE:-\}" = 1 \] \|\| \[ "\$\(id -u\)" = 0 \]; then claude_flags=\(--permission-mode default\); codex_flags=\(-a on-request -s workspace-write\)/)
    expect(wv).toMatch(/else claude_flags=\(--dangerously-skip-permissions\); codex_flags=\(--dangerously-bypass-approvals-and-sandbox\); fi/)
  })
})
