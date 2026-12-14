// La couche tmux : la frontière entre ce que le téléphone envoie et le terminal (saisie littérale, touches permises)
// et le registre des sessions wv-* partagé avec le lanceur server/wv. tmux est simulé : on regarde les arguments.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// calls : les arguments sans le choix du serveur ; sockets : le serveur visé (« -L <nom> », sinon « default »).
// firsts : le tout premier argument de chaque appel à tmux (« -u » : UTF-8 quelle que soit la locale, voir mux.ts).
const sh = vi.hoisted(() => ({ commands: [] as string[], calls: [] as string[][], sockets: [] as string[], firsts: [] as string[], out: '', by: {} as Record<string, string | null>, fail: false, stderr: 'no server running on /tmp/tmux-1000/default' }))
vi.mock('node:child_process', () => ({
  execFile: (_cmd: string, args: string[], _opts: unknown, cb: (err: Error | null, stdout: string, stderr: string) => void) => {
    sh.commands.push(_cmd)
    if (_cmd === 'systemd-run') args = args.slice(args.indexOf('--') + 2)
    sh.firsts.push(args[0])
    if (args[0] === '-u') args = args.slice(1)
    const socket = args[0] === '-L' ? args[1] : 'default'
    sh.calls.push(args[0] === '-L' ? args.slice(2) : args)
    sh.sockets.push(socket)
    const out = socket in sh.by ? sh.by[socket] : sh.out
    if (sh.fail || out === null) cb(new Error(sh.stderr || 'Command failed: tmux list-sessions'), '', sh.stderr)
    else cb(null, out, '')
  },
}))

const mux = await import('./mux.ts')

beforeEach(() => {
  sh.commands.length = 0
  sh.calls.length = 0
  sh.sockets.length = 0
  sh.firsts.length = 0
  sh.by = {}
  sh.out = ''
  sh.fail = false
  sh.stderr = 'no server running on /tmp/tmux-1000/default'
})
afterEach(() => {
  vi.useRealTimers()
})

describe('wvName', () => {
  it('« . » et « : » deviennent « _ » comme tmux le ferait : le nom retenu est celui de la session', () => {
    expect(mux.wvName('.ad9651b0c8', 'abc123')).toBe('wv-_ad9651b0c8-abc123')
    expect(mux.wvName('mon.site:v2', 'abc123')).toBe('wv-mon_site_v2-abc123')
    expect(mux.wvName('tic-tac-toe', 'abc123')).toBe('wv-tic-tac-toe-abc123')
    expect(mux.wvName('a-very-long-folder-name-indeed', 'f')).toBe('wv-a-very-long-folder-f')
  })
})

describe('sendText', () => {
  const sendsAndCaptures = () => sh.calls.filter((c) => c[0] !== 'capture-pane')
  it('saisie littérale (-l), retours à la ligne aplatis, puis Entrée à part, une fois l\'écran posé', async () => {
    vi.useFakeTimers()
    const p = mux.sendText('wv-a', 'a\n  b ')
    await vi.advanceTimersByTimeAsync(3000)
    await p
    expect(sendsAndCaptures()).toEqual([
      ['send-keys', '-t', '=wv-a:', '-l', 'a b'],
      ['send-keys', '-t', '=wv-a:', 'Enter'],
    ])
    expect(sh.calls.some((c) => c[0] === 'capture-pane')).toBe(true)
  })

  it('un texte qui ressemble à une touche reste du texte', async () => {
    vi.useFakeTimers()
    const p = mux.sendText('wv-a', 'C-c')
    await vi.advanceTimersByTimeAsync(3000)
    await p
    expect(sh.calls[0]).toEqual(['send-keys', '-t', '=wv-a:', '-l', 'C-c'])
  })

  // A user's weevboss on Codex, 2026-12-06: a long message typed key by key was folded into « [Pasted Content] » and the
  // Enter sent 150 ms later got lost in it. Now one bracketed paste, then Enter only once the box stopped changing.
  it('a long message goes as one bracketed paste, then Enter once the input box has settled', async () => {
    vi.useFakeTimers()
    const long = 'Please look at the relay and tell me what is left to do before tonight, '.repeat(30)
    const p = mux.sendText('wv-a', long)
    await vi.advanceTimersByTimeAsync(3000)
    await p
    const calls = sendsAndCaptures()
    expect(calls[0].slice(0, 2)).toEqual(['set-buffer', '-b'])
    expect(calls[0].at(-1)).toBe(long.trim())
    expect(calls[1]).toEqual(['paste-buffer', '-p', '-d', '-b', calls[0][2], '-t', '=wv-a:'])
    expect(calls[2]).toEqual(['send-keys', '-t', '=wv-a:', 'Enter'])
    // The screen was read between the paste and the Enter.
    const order = sh.calls.map((c) => c[0])
    expect(order.indexOf('capture-pane')).toBeGreaterThan(order.indexOf('paste-buffer'))
    expect(order.lastIndexOf('capture-pane')).toBeLessThan(order.lastIndexOf('send-keys'))
  })

  it('a slash command is still typed (its menu opens on the keys)', async () => {
    vi.useFakeTimers()
    const p = mux.sendText('wv-a', '/model gpt-6.2-sol high', 'Enter', 'type')
    await vi.advanceTimersByTimeAsync(3000)
    await p
    expect(sendsAndCaptures()[0]).toEqual(['send-keys', '-t', '=wv-a:', '-l', '/model gpt-6.2-sol high'])
  })
})

describe('sendKey', () => {
  it('touches nommées traduites pour tmux', async () => {
    await mux.sendKey('wv-a', 'enter')
    await mux.sendKey('wv-a', 'shift-tab')
    await mux.sendKey('wv-a', 'esc')
    expect(sh.calls).toEqual([
      ['send-keys', '-t', '=wv-a:', 'Enter'],
      ['send-keys', '-t', '=wv-a:', 'BTab'],
      ['send-keys', '-t', '=wv-a:', 'Escape'],
    ])
  })

  it('chiffres 1–9 et y/n en saisie littérale', async () => {
    await mux.sendKey('wv-a', '3')
    await mux.sendKey('wv-a', 'y')
    expect(sh.calls).toEqual([
      ['send-keys', '-t', '=wv-a:', '-l', '3'],
      ['send-keys', '-t', '=wv-a:', '-l', 'y'],
    ])
  })

  it.each(['rm', 'C-c', '0', 'Enter', '12', ''])('refuse %j sans rien envoyer', async (key) => {
    await expect(mux.sendKey('wv-a', key)).rejects.toThrow()
    expect(sh.calls).toEqual([])
  })
})

describe('listWv', () => {
  const line = (...f: string[]) => f.join('\u001f')

  it('ne garde que les sessions wv-* et lit leurs options', async () => {
    sh.out = [
      line('wv-demo-abc123', 'codex', '', '', '', '/home/u/projects/demo', '1700000000'),
      line('perso', 'claude', 'x', 't', '/x', '/x', '1700000000'),
      line('wv-other-def456', 'claude', 'uuid-1', 'fix the menu', '/home/u/projects/other', '/tmp', '1700000100'),
      '',
    ].join('\n')
    const list = await mux.listWv()
    expect(sh.calls[0][0]).toBe('list-sessions')
    expect(list).toEqual([
      { name: 'wv-demo-abc123', tool: 'codex', sessionId: undefined, title: 'new session', cwd: '/home/u/projects/demo', createdAt: 1_700_000_000_000 },
      { name: 'wv-other-def456', tool: 'claude', sessionId: 'uuid-1', title: 'fix the menu', cwd: '/home/u/projects/other', createdAt: 1_700_000_100_000 },
    ])
  })

  it('tmux 3.4 (Ubuntu 24.04) rend le séparateur en octal « \\037 » : lu pareil', async () => {
    sh.out = ['wv-orchestrateur-64f403', 'claude', 'aa62', 'weevboss', '/home/u/.local/share/weevils/orchestrateur', '/home/u', '1794200000'].join('\\037') + '\n'
    expect(await mux.listWv()).toEqual([{ name: 'wv-orchestrateur-64f403', tool: 'claude', sessionId: 'aa62', title: 'weevboss', cwd: '/home/u/.local/share/weevils/orchestrateur', createdAt: 1_794_200_000_000 }])
  })

  it('pid de la pane (l’agent lui-même) quand tmux le donne', async () => {
    sh.out = line('wv-x-000000', 'claude', 'id', 't', '/d', '/d', '1', '4242') + '\n'
    expect((await mux.listWv())[0].pid).toBe(4242)
    sh.out = line('wv-x-000000', 'claude', 'id', 't', '/d', '/d', '1', '') + '\n'
    expect((await mux.listWv())[0].pid).toBeUndefined()
    expect(sh.calls[0][2]).toContain('#{pane_pid}')
  })

  it('un outil inconnu est claude', async () => {
    sh.out = line('wv-x-000000', 'bash', 'id', 't', '/d', '/d', '1') + '\n'
    expect((await mux.listWv())[0].tool).toBe('claude')
  })

  it('pas de serveur tmux : aucune session', async () => {
    sh.fail = true
    expect(await mux.listWv()).toEqual([])
  })

  it('server socket gone or refusing: no session either', async () => {
    sh.fail = true
    sh.stderr = 'error connecting to /tmp/tmux-1000/weevils (No such file or directory)'
    expect(await mux.listWv()).toEqual([])
    sh.stderr = 'error connecting to /tmp/tmux-1000/weevils (Connection refused)'
    expect(await mux.listWv()).toEqual([])
  })

  it('any other failure (a timeout under load) throws instead of answering « no session » (21/11: every live pump forgotten)', async () => {
    sh.fail = true
    sh.stderr = ''
    await expect(mux.listWv()).rejects.toThrow(/list-sessions failed/)
  })
})

describe('spawnWv', () => {
  it('commande en arguments (sans shell), environnement calme, puis options @wv_*', async () => {
    await mux.spawnWv('wv-x', '/d', 'claude', 't', ['claude', '--session-id', 'u', 'hi'], 'u')
    const [first, ...opts] = sh.calls
    expect(first.slice(0, 10)).toEqual(['new-session', '-d', '-s', 'wv-x', '-x', '120', '-y', '40', '-c', '/d'])
    for (const [k, v] of Object.entries(mux.QUIET_ENV)) {
      const i = first.indexOf(`${k}=${v}`)
      expect(i, k).toBeGreaterThan(0)
      expect(first[i - 1]).toBe('-e')
    }
    // L'agent part sans TMUX ni TMUX_PANE : son tmux de test ne peut pas viser le serveur de weevils.
    expect(first.slice(-11)).toEqual(['env', '-u', 'TMUX', '-u', 'TMUX_PANE', '-u', 'WEEVILS_TMUX_TOKEN', 'claude', '--session-id', 'u', 'hi'])
    expect(opts).toEqual([
      ['set-option', '-t', '=wv-x:', '@wv_tool', 'claude'],
      ['set-option', '-t', '=wv-x:', '@wv_title', 't'],
      ['set-option', '-t', '=wv-x:', '@wv_cwd', '/d'],
      ['set-option', '-t', '=wv-x:', '@wv_session_id', 'u'],
    ])
  })

  it('sans identifiant (codex) : pas de @wv_session_id', async () => {
    await mux.spawnWv('wv-x', '/d', 'codex', 't', ['codex', 'hi'])
    expect(sh.calls.map((c) => c[3])).not.toContain('@wv_session_id')
    expect(sh.calls).toHaveLength(4)
  })

  it('argv exact : env -u TMUX -u TMUX_PANE juste avant la commande, après l’environnement calme (pas de shell)', async () => {
    await mux.spawnWv('wv-x', '/d', 'codex', 't', ['codex', 'resume', 'id', 'go'])
    // Then what the money cap leaves this month (Tempo): nothing by default, so fast mode is off.
    const quiet = Object.entries({ ...mux.QUIET_ENV, ...mux.moneyEnv() }).flatMap(([k, v]) => ['-e', `${k}=${v}`])
    expect(quiet).toContain('CLAUDE_CODE_DISABLE_FAST_MODE=1')
    expect(sh.calls[0]).toEqual(['new-session', '-d', '-s', 'wv-x', '-x', '120', '-y', '40', '-c', '/d', ...quiet, '-e', 'WEEVILS_FROM=codex', 'env', '-u', 'TMUX', '-u', 'TMUX_PANE', '-u', 'WEEVILS_TMUX_TOKEN', 'codex', 'resume', 'id', 'go'])
  })

  it('assigns the orchestrator author at launch for either agent tool', async()=>{
    const {ORCH_DIR}=await import('./config.ts')
    for(const tool of ['claude','codex'] as const){
      sh.calls.length=0
      await mux.spawnWv('wv-boss',ORCH_DIR,tool,'weevboss',[tool])
      expect(sh.calls[0]).toContain('WEEVILS_FROM=weevboss')
    }
  })

  it("on someone's own computer a session runs gently (nice, idle I/O, the core cap asked), weevboss never", async () => {
    const before = process.env.WEEVILS_GENTLE
    try {
      mux.setPersonal(() => true)
      delete process.env.WEEVILS_GENTLE
      await mux.spawnWv('wv-x', '/d', 'claude', 't', ['claude', 'hi'])
      const first = sh.calls[0]
      const at = first.indexOf('WEEVILS_TMUX_TOKEN') + 1
      expect(first.slice(at, at + 3)).toEqual(['nice', '-n', '10'])
      if (process.platform === 'linux') expect(first.slice(at + 3, at + 6)).toEqual(['ionice', '-c', '3'])
      expect(first.slice(-2)).toEqual(['claude', 'hi'])
      // A core cap: affinity on the last cores, and the build tools told the job count.
      sh.calls.length = 0
      process.env.WEEVILS_GENTLE = 'cores:1'
      await mux.spawnWv('wv-x', '/d', 'claude', 't', ['claude', 'hi'])
      expect(sh.calls[0]).toContain('MAKEFLAGS=-j1')
      if (process.platform === 'linux' && os.availableParallelism() > 1) expect(sh.calls[0]).toContain('taskset')
      // weevboss is the one the user talks to: never lowered.
      const { ORCH_DIR } = await import('./config.ts')
      sh.calls.length = 0
      await mux.spawnWv('wv-boss', ORCH_DIR, 'claude', 'weevboss', ['claude'])
      expect(sh.calls[0]).not.toContain('nice')
      // A server (auto): unchanged.
      mux.setPersonal(() => false)
      delete process.env.WEEVILS_GENTLE
      sh.calls.length = 0
      await mux.spawnWv('wv-x', '/d', 'claude', 't', ['claude', 'hi'])
      expect(sh.calls[0]).not.toContain('nice')
    } finally {
      mux.setPersonal(() => undefined)
      if (before === undefined) delete process.env.WEEVILS_GENTLE
      else process.env.WEEVILS_GENTLE = before
    }
  })

  it('un texte avec des caractères de shell reste un seul argument', async () => {
    await mux.spawnWv('wv-x', '/d', 'claude', 't', ['claude', 'hi; rm -rf ~ $(id)'])
    expect(sh.calls[0].at(-1)).toBe('hi; rm -rf ~ $(id)')
  })
})

describe('cibles', () => {
  it('killWv et capture visent la session exacte (=nom:)', async () => {
    await mux.killWv('wv-x')
    sh.out = 'ligne 1\nligne 2  \n\n\n'
    expect(await mux.capture('wv-x')).toBe('ligne 1\nligne 2')
    expect(sh.calls).toEqual([
      ['kill-session', '-t', '=wv-x:'],
      ['capture-pane', '-p', '-J', '-t', '=wv-x:'],
    ])
  })

  it('une erreur tmux remonte avec son message', async () => {
    sh.fail = true
    await expect(mux.killWv('wv-x')).rejects.toThrow(/no server running/)
  })
})

describe('serveur tmux dédié (garde-fou contre « tmux kill-server »)', () => {
  const row = (name: string) => [name, 'claude', 'id', 't', '/d', '/d', '1', '42'].join('\u001f')

  it('les sessions sont lancées et réglées sur « tmux -L weevils », jamais sur le serveur par défaut', async () => {
    expect(mux.SOCKET).toBe('weevils')
    await mux.spawnWv('wv-new-000000', '/d', 'claude', 't', ['claude'], 'u')
    expect(sh.sockets.every((x) => x === 'weevils')).toBe(true)
    await mux.sendText('wv-new-000000', 'hi').catch(() => undefined)
    await mux.killWv('wv-new-000000')
    expect(sh.sockets.every((x) => x === 'weevils')).toBe(true)
  })

  it('relecture : le serveur dédié, puis les sessions d’avant restées sur le serveur par défaut (pilotées là où elles vivent)', async () => {
    sh.by = { weevils: row('wv-new-000000') + '\n', default: [row('wv-old-111111'), row('wv-new-000000'), 'perso: 1 windows'].join('\n') + '\n' }
    const list = await mux.listWv()
    expect(list.map((s) => s.name)).toEqual(['wv-new-000000', 'wv-old-111111'])
    expect(sh.sockets).toEqual(['weevils', 'default'])
    sh.calls.length = sh.sockets.length = 0
    await mux.capture('wv-old-111111')
    await mux.capture('wv-new-000000')
    expect(sh.sockets).toEqual(['default', 'weevils'])
  })

  it('pas encore de serveur dédié : les anciennes sessions restent visibles', async () => {
    sh.by = { weevils: null, default: row('wv-old-111111') + '\n' }
    expect((await mux.listWv()).map((s) => s.name)).toEqual(['wv-old-111111'])
  })
})

describe('tmux -u (a launchd service on a Mac has no UTF-8 locale)', () => {
  const row = (name: string, title: string, sep = '\u001f') => [name, 'claude', 'id', title, '/d', '/d', '1', '42'].join(sep)

  it('every call starts with -u, on the dedicated server and on the default one, before the socket choice', async () => {
    sh.by = { weevils: row('wv-new-000000', 't') + '\n', default: row('wv-old-111111', 't') + '\n' }
    await mux.listWv()
    await mux.spawnWv('wv-more-000000', '/d', 'claude', 't', ['claude'], 'u')
    await mux.sendKey('wv-new-000000', 'enter')
    await mux.capture('wv-old-111111')
    await mux.killWv('wv-new-000000')
    expect(sh.commands.every((c) => c === 'tmux')).toBe(true)
    expect(sh.firsts.length).toBeGreaterThan(5)
    expect(sh.firsts.every((a) => a === '-u')).toBe(true)
    expect(sh.sockets).toContain('default')
    expect(sh.sockets).toContain('weevils')
  })

  it('what -u prevents: without a UTF-8 locale tmux writes « _ » for the separator and the accents, and nothing is read right', async () => {
    sh.by = { weevils: row('wv-ok-000000', 'Thé glacé') + '\n' + row('wv-bad-111111', 'Th_ glac_', '_') + '\n', default: null }
    const [ok, bad] = await mux.listWv()
    expect(ok).toMatchObject({ name: 'wv-ok-000000', title: 'Thé glacé', cwd: '/d', createdAt: 1000, pid: 42 })
    expect(bad.name).toBe(row('wv-bad-111111', 'Th_ glac_', '_'))
    expect(bad.cwd).toBeUndefined()
    expect(Number.isNaN(bad.createdAt)).toBe(true)
  })
})

describe('Codex active approval menu', () => {
  it('ignores command output, quoted options and the ordinary composer during work', () => {
    expect(mux.codexDialogOnScreen('exec requires approval?\n› 1. Yes\n2. No\nEnter to confirm\n• Working (36s • esc to interrupt)\n› 111')).toBeUndefined()
    expect(mux.codexDialogOnScreen('• Ran rg needs_user approval\n› 111\nGPT-6.1-Sol default')).toBeUndefined()
  })
  it('recognizes an actual Codex approval selector', () => {
    expect(mux.codexDialogOnScreen('Would you like to run this command?\n› 1. Yes, proceed\n2. No, tell Codex what to do differently\nPress enter to confirm or esc to cancel')).toBe('Would you like to run this command?')
  })
})

describe('throwaway tmux isolation', () => {
  it('creates TMUX_TMPDIR before even listing the legacy socket, including after deletion', async () => {
    const dir = path.join(process.env.HOME!, 'missing-tmux')
    vi.stubEnv('TMUX_TMPDIR', dir)
    try {
      expect(fs.existsSync(dir)).toBe(false)
      await mux.listWv()
      expect(fs.statSync(dir).isDirectory()).toBe(true)
      fs.rmSync(dir, { recursive: true })
      await mux.listWv()
      expect(fs.statSync(dir).isDirectory()).toBe(true)
    } finally { vi.unstubAllEnvs() }
  })
})

it('recognizes settings menus as controls, never as user questions', () => {
 for (const title of ['Select Reasoning Level for GPT-6-Astra','Select Model']) {
  const screen = `${title}\n\n1. Low\n› 2. Medium (default)\n3. High\nenter select · esc back`
  expect(mux.screenDialog(screen)?.kind).toBe('settings')
  expect(mux.dialogOnScreen(screen)).toBeDefined()
  expect(mux.attentionFromScreen(screen)).toBeUndefined()
  expect(mux.codexDialogOnScreen(screen)).toBeUndefined()
 }
})
