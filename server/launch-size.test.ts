// An automation's session starts through tmux in one command: its jail (bwrap), its barriers (env), its deny list
// (--settings), weevils' instructions and its brief. tmux takes one command in one message of about 16 KB; past that it
// answers « command too long » and nothing starts (an automation with a 450-character brief, 2026-12-07). Here the
// launch goes to a real tmux (on this test file's own throwaway server) with a stand-in for bwrap: whatever the brief
// and the jail, the session starts, the jail arrives whole and the brief whole (in the terminal, or in a file the
// session can read).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const real = vi.hoisted(() => ({ spawnWv: undefined as undefined | ((...a: unknown[]) => Promise<void>) }))
const mux = vi.hoisted(() => ({
  names: [] as string[],
  commands: [] as string[][],
  // The real spawnWv (a real tmux), its command recorded.
  spawnWv: async (...args: unknown[]) => {
    mux.names.push(args[0] as string)
    mux.commands.push(args[4] as string[])
    await real.spawnWv!(...args)
  },
}))
vi.mock('./session-login.ts', async (orig) => ({ ...(await orig<typeof import('./session-login.ts')>()), signedInHere: async () => true }))
vi.mock('./mux.ts', async (orig) => {
  const m = await orig<typeof import('./mux.ts')>()
  real.spawnWv = m.spawnWv as never
  return { ...m, spawnWv: mux.spawnWv }
})
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', async (orig) => ({ ...(await orig<typeof import('./fast.ts')>()), smart: vi.fn(), setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { SAFETY_ARGS, guardEnv, jailArgs, jailWrap } = await import('./optimizers.ts')
const { TMUX_COMMAND_MAX, commandBytes } = await import('./mux.ts')
const { signAs } = await import('./authors.ts')
const O = (await import('./i18n/optimizers.ts')).default

// A real person's home: every hidden and read-only path of the jail exists there.
const HOME = '/home/user'
const jail = (o: { codex?: boolean } = {}) => jailArgs({
  home: HOME,
  hide: [path.join(HOME, '.local/share/weevils'), '/run/user/1000', '/tmp/tmux-1000', '/tmp/zellij-1000'],
  roots: [path.join(HOME, 'projects')],
  rw: [path.join(HOME, 'projects/.auto/weevils'), path.join(HOME, 'projects/.auto/.guard')],
  git: path.join(HOME, 'projects/weevils/.git'),
  show: o.codex ? ['.codex'] : [],
}, () => true)
const barriers = () => guardEnv(path.join(HOME, 'projects/.auto/.guard'), { GH_TOKEN: 'x', GITHUB_TOKEN: 'x', NPM_TOKEN: 'x', OPENAI_API_KEY: 'x', SSH_AUTH_SOCK: '/run/user/1000/ssh' }, 'linux')
/** The brief an automation starts with (the safety rules around the person's words), signed by it. */
const brief = (words: number) => signAs('0bf7d64159', O.en.brief({
  title: 'Mac & Linux hardening',
  branch: 'auto/mac-linux-hardening-0bf7',
  checkout: path.join(HOME, 'projects/weevils'),
  report: path.join(HOME, 'projects/.auto/weevils/0bf7d64159.md'),
  card: path.join(HOME, 'projects/.auto/weevils/0bf7d64159.run.json'),
  inRepo: true,
  writesReport: false,
  heavy: true,
  prompt: 'Check the install on a clean Mac and Linux, fix what breaks. '.repeat(Math.ceil(words / 60)).slice(0, words),
  minutes: 60,
  agreed: '',
}))

let tmp: string
let stub: string
beforeAll(() => {
  // bwrap's stand-in: it records what it was given (its arguments, and the options it reads from fd 3) and waits.
  stub = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-size-bin-'))
  fs.writeFileSync(path.join(stub, 'bwrap'), `#!/bin/sh
out="${stub}/ran.$$"
{ cat <&3 2>/dev/null | tr '\\0' '\\n'; } > "$out.fd3"
for a in "$@"; do printf '%s\\0' "$a"; done > "$out.tmp" && mv "$out.tmp" "$out"
exec sleep 60
`, { mode: 0o755 })
  // The test's own tmux server (TMUX_TMPDIR is this file's throwaway home, test/setup-env.ts) starts with this PATH.
  process.env.PATH = `${stub}:${process.env.PATH}`
})
beforeEach(() => {
  mux.names.length = 0
  mux.commands.length = 0
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-size-'))
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
})
afterEach(() => {
  // Only this test's sessions, on its own server; never kill-server.
  for (const n of mux.names) try { execFileSync('tmux', ['-L', 'weevils', 'kill-session', '-t', `=${n}:`], { stdio: 'ignore' }) } catch { /* gone */ }
  for (const f of fs.readdirSync(stub).filter((f) => f.startsWith('ran.'))) fs.rmSync(path.join(stub, f))
  vi.restoreAllMocks()
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** What the stand-in bwrap received once tmux started it: its arguments and the jail options read from fd 3. */
async function ran(): Promise<{ args: string[]; fd3: string[] }> {
  for (let i = 0; i < 100; i++) {
    const f = fs.readdirSync(stub).find((x) => /^ran\.\d+$/.test(x))
    if (f) {
      const fd3 = path.join(stub, `${f}.fd3`)
      return { args: fs.readFileSync(path.join(stub, f), 'utf8').split('\0').slice(0, -1), fd3: fs.existsSync(fd3) ? fs.readFileSync(fd3, 'utf8').split('\n').filter(Boolean) : [] }
    }
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('bwrap never started')
}

/** The brief as the session gets it: whole in the terminal, or its start and the file that holds all of it. */
function briefOf(command: string[]): string {
  const last = command.at(-1)!
  const file = /\[message too long for the terminal, the rest and the full text are in (\S+): read all of it/.exec(last)?.[1]
  return file ? fs.readFileSync(file, 'utf8') : last
}

describe('an automation’s launch fits in one tmux command', () => {
  const cases = [
    { tool: 'claude' as const, words: 450 },
    { tool: 'claude' as const, words: 5000 },
    { tool: 'codex' as const, words: 450 },
    { tool: 'codex' as const, words: 5000 },
  ]
  for (const { tool, words } of cases) {
    it(`${tool}, a ${words}-character brief, its jail on bwrap's command line (the launch of 2026-12-07)`, async () => {
      const w = new Weevils()
      const text = brief(words)
      const args = tool === 'claude' ? SAFETY_ARGS : []
      const options = jail({ codex: tool === 'codex' })
      await w.createIn(tmp, 'Mac & Linux hardening', text, args, { ...barriers(), wrap: ['bwrap', ...options], unattended: true, inbox: tmp }, tool)
      const command = mux.commands[0]
      const got = await ran()
      // tmux took it: bwrap got the whole jail, then the agent with its barriers, deny list and brief.
      expect(got.args).toEqual(command.slice(1))
      expect(got.args.slice(0, options.length)).toEqual(options)
      expect(got.args).toEqual(expect.arrayContaining([tool, ...args]))
      expect(briefOf(command)).toBe(text)
    }, 20_000)

    it(`${tool}, a ${words}-character brief, its jail read from a file (jailWrap)`, async () => {
      const w = new Weevils()
      const text = brief(words)
      const args = tool === 'claude' ? SAFETY_ARGS : []
      const options = jail({ codex: tool === 'codex' })
      const wrap = jailWrap(options, path.join(tmp, 'jails', 'auto.args'))
      // A few dozen bytes on the command line, whatever the jail holds.
      expect(commandBytes(wrap)).toBeLessThan(200)
      await w.createIn(tmp, 'Mac & Linux hardening', text, args, { ...barriers(), wrap, unattended: true, inbox: tmp }, tool)
      const command = mux.commands[0]
      const got = await ran()
      // bwrap read the same jail, option for option, from its file; then the agent.
      expect(got.args.slice(0, 3)).toEqual(['--args', '3', '--'])
      expect(got.fd3).toEqual(options.slice(0, -1))
      expect(got.args.slice(3)).toEqual(command.slice(4))
      expect(got.args).toEqual(expect.arrayContaining([tool, ...args]))
      // A short brief now goes whole into the terminal; a long one whole into a file beside the task.
      if (words === 450) expect(command.at(-1)).toBe(text)
      expect(briefOf(command)).toBe(text)
    }, 20_000)
  }

  it('a jail file holds what the command line held: bwrap reads it as its own arguments', () => {
    const options = jail()
    const file = path.join(tmp, 'jails', 'x.args')
    expect(jailWrap(options, file)).toEqual(['/bin/sh', '-c', 'exec bwrap --args 3 -- "$@" 3<"$0"', file])
    expect(fs.readFileSync(file, 'utf8')).toBe(options.slice(0, -1).map((a) => a + '\0').join(''))
    expect(fs.statSync(file).mode & 0o077).toBe(0)
    // Rewritten whole on the next run (another jail, another file content), never appended to.
    jailWrap(['--dev-bind', '/', '/', '--'], file)
    expect(fs.readFileSync(file, 'utf8')).toBe('--dev-bind\0/\0/\0')
  })

  it('a launch that cannot fit is refused before tmux, with its size', async () => {
    const w = new Weevils()
    // Instructions no start message can make room for (they always go whole).
    const huge = ['--append-system-prompt', 'Be careful. '.repeat(1500)]
    await expect(w.createIn(tmp, 'Too big', 'hello', huge, { wrap: ['bwrap', '--dev-bind', '/', '/', '--'], unattended: true, inbox: tmp }, 'claude')).rejects.toThrow(/command too long: \d+ bytes for tmux/)
    expect(TMUX_COMMAND_MAX).toBeLessThan(16_384)
  }, 20_000)
})
