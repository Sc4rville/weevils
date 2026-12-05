// On a Mac, the agents weevils starts keep out of the folders macOS guards (server/mac-guard.mjs): each look there
// would be a permission prompt naming weevils (2026-12-04, a friend's new Mac: « weevils asks 100000 things, even
// Apple Music »). Decided here on Linux with a Mac's paths; the hook itself is run as Claude Code runs it.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs (the hook Claude Code runs), no types
import { guardedPlace, latestAsks, refusal, shellRefusal } from './mac-guard.mjs'
import { codexMacGuard, MAC_GUARD, withMacGuard } from './agent-launch.ts'

const home = '/Users/alex'
const own = `${home}/projects/shop`
const o = (extra: Record<string, string> = {}) => ({ home, cwd: own, own, asked: '', ...extra })
const sh = (cmd: string, extra: Record<string, string> = {}) => shellRefusal(cmd, o(extra))

describe('the guard on agents’ commands', () => {
  it('refuses a walk from the home folder or above, whatever the command', () => {
    for (const c of ['find ~ -name "*.mp3"', 'find $HOME -maxdepth 3 -name .git', 'du -sh ~/*', 'ls -R ~', 'rg --files ~', 'grep -r token ~', 'tree /Users', 'find / -name x 2>/dev/null', 'cd ~ && find . -type d', 'cd && rg foo', 'fd . ~', 'cp -R ~ /tmp/x', 'zip -r /tmp/h.zip ~', 'du -sh ~/Library/Caches', 'du -sh ~/Library/Caches/*'])
      expect(sh(c), c).toMatchObject({ why: 'walk' })
    // The session opened in the home folder itself: a plain search there walks it too.
    expect(shellRefusal('rg TODO', { home, cwd: home, own: '', asked: '' })).toMatchObject({ why: 'walk' })
    expect(shellRefusal('git status', { home, cwd: home, own: '', asked: '' })).toBeNull() // no repository at home here
  })

  it('refuses a look into a guarded folder, unless the person named it', () => {
    for (const [c, place] of [
      ['ls ~/Music', 'Music'], ['cat ~/Documents/notes.txt', 'Documents'], ['ls -la /Users/alex/Desktop', 'Desktop'], ['open ~/Downloads/a.pdf', 'Downloads'],
      ['ls "$HOME/Pictures/Photos Library.photoslibrary"', 'Pictures'], ['sqlite3 ~/Library/Messages/chat.db .tables', 'Messages'], ['ls ~/Library/Containers', 'Containers'],
      ['ls "/Users/alex/Library/Mobile Documents"', 'Mobile Documents'], ['ls /Volumes/USB', 'USB'], ['du -sh ~/.Trash', 'Trash'], ['ls ~/Library/Caches/com.apple.Music', 'com.apple.Music'],
    ] as const) expect(sh(c), c).toMatchObject({ why: 'guarded', place: expect.stringContaining(place) })
    expect(sh('ls ~/Downloads', { asked: 'regarde dans mes téléchargements le pdf de la banque' })).toBeNull()
    expect(sh('ls ~/Music', { asked: 'put the new song in my music folder' })).toBeNull()
    expect(sh('ls ~/Music', { asked: 'look in my downloads' })).toMatchObject({ why: 'guarded' })
  })

  it('lets the work through: the session’s own folder (even in Documents), the rest of home, ~/Library’s open parts', () => {
    for (const c of ['ls ~', 'git status', 'rg TODO src', 'find . -name "*.ts"', 'du -sh node_modules', 'npm test', 'cat ~/.zshrc', 'ls ~/.claude/projects', 'ls ~/Library/LaunchAgents', 'cat "$HOME/Library/Application Support/Code/User/settings.json"', 'tail ~/Library/Logs/x.log', 'du -sh ~/Library/Caches/ms-playwright', 'grep -rn foo .', 'ls ~/projects'])
      expect(sh(c), c).toBeNull()
    const docs = `${home}/Documents/My Shop`
    expect(shellRefusal('rg --files . && cat README.md', { home, cwd: docs, own: docs, asked: '' })).toBeNull()
    expect(shellRefusal('ls ../Taxes', { home, cwd: docs, own: docs, asked: '' })).toMatchObject({ why: 'guarded' })
  })

  it('refuses AppleScript, a Keychain secret and a screenshot unless asked', () => {
    expect(sh(`osascript -e 'tell application "Music" to play'`)).toMatchObject({ why: 'automation' })
    expect(sh(`osascript -e 'tell application "System Events" to …'`, { asked: 'automate it with applescript' })).toBeNull()
    expect(sh('security find-generic-password -s "Chrome Safe Storage" -w')).toMatchObject({ why: 'keychain' })
    expect(sh('security find-generic-password -s "x"')).toBeNull() // existence only: no dialog
    expect(sh('screencapture /tmp/s.png')).toMatchObject({ why: 'screen' })
    expect(sh('tccutil reset All')).toMatchObject({ why: 'privacy' })
  })

  it('reads the tools’ own paths: Read, Glob, Grep, LS', () => {
    expect(refusal('Read', { file_path: `${home}/Documents/x.txt` }, o())).toMatchObject({ why: 'guarded' })
    expect(refusal('Read', { file_path: `${own}/src/a.ts` }, o())).toBeNull()
    expect(refusal('Glob', { pattern: '**/*.mp3', path: home }, o())).toMatchObject({ why: 'walk' })
    expect(refusal('Glob', { pattern: '~/Music/**/*.mp3' }, o())).toMatchObject({ why: 'guarded' })
    expect(refusal('Glob', { pattern: '**/*.ts' }, o())).toBeNull()
    expect(refusal('Grep', { pattern: 'token', path: '/Users' }, o())).toMatchObject({ why: 'walk' })
    expect(refusal('Grep', { pattern: 'token' }, o({ cwd: home, own: '' }))).toMatchObject({ why: 'walk' })
    expect(refusal('LS', { path: `${home}/Desktop` }, o())).toMatchObject({ why: 'guarded' })
    expect(refusal('Edit', { file_path: `${home}/Desktop/todo.md` }, o({ asked: 'add a line to the todo on my desktop' }))).toBeNull()
    // Codex's shell call.
    expect(refusal('Bash', { command: 'find ~ -name "*.key"' }, o())).toMatchObject({ why: 'walk' })
  })

  it('knows which places are guarded', () => {
    expect(guardedPlace(`${home}/Library/Application Support/AddressBook/x`, home)?.place).toContain('AddressBook')
    expect(guardedPlace(`${home}/Library/Application Support/Claude/config.json`, home)).toBeNull()
    expect(guardedPlace(`${home}/Library`, home)).toBeNull()
    expect(guardedPlace('/Volumes', home)).toBeNull()
  })
})

let dir = ''
afterEach(() => dir && fs.rmSync(dir, { recursive: true, force: true }))

describe('the hook, run the way Claude Code runs it', () => {
  const run = (event: unknown, env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [MAC_GUARD], { input: JSON.stringify(event), encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: home, ...env } })

  it('denies with a reason the agent reads, lets the rest go silently, and lifts a refusal the person’s words cover', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-macguard-'))
    const transcript = path.join(dir, 't.jsonl')
    fs.writeFileSync(transcript, [
      JSON.stringify({ type: 'user', message: { role: 'user', content: 'fix the build' } }),
      JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok, music…' }] } }),
    ].join('\n') + '\n')
    const ev = (command: string) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: own, transcript_path: transcript })
    const denied = run(ev('find ~ -name "*.mp3"'), { CLAUDE_PROJECT_DIR: own })
    expect(denied.status).toBe(0)
    const out = JSON.parse(denied.stdout)
    expect(out.hookSpecificOutput).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' })
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/Music, Photos, Documents/)
    expect(run(ev('npm test'), { CLAUDE_PROJECT_DIR: own }).stdout).toBe('')
    // The assistant's « music » is not the person's: still refused; the person's own words lift it.
    expect(run(ev('ls ~/Music'), { CLAUDE_PROJECT_DIR: own }).stdout).toContain('deny')
    fs.appendFileSync(transcript, JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Copy the song from my Music folder' }] } }) + '\n')
    expect(run(ev('ls ~/Music'), { CLAUDE_PROJECT_DIR: own }).stdout).toBe('')
    // Unreadable input: the call goes (the guard never stops work by itself).
    expect(spawnSync(process.execPath, [MAC_GUARD], { input: 'not json', encoding: 'utf8' })).toMatchObject({ status: 0, stdout: '' })
  })

  it('reads Codex’s transcript too', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-macguard-'))
    const t = path.join(dir, 'rollout.jsonl')
    fs.writeFileSync(t, JSON.stringify({ type: 'event_msg', payload: { type: 'user_message', message: 'range mes Téléchargements' } }) + '\n')
    expect(latestAsks(t)).toContain('téléchargements')
  })
})

describe('the agents weevils starts on a Mac carry the guard', () => {
  const node = '/opt/homebrew/bin/node'
  it('Claude: its own --settings, or merged into the one it has (only one is read)', () => {
    expect(withMacGuard(['claude', '--dangerously-skip-permissions'], 'linux', node)).toEqual(['claude', '--dangerously-skip-permissions'])
    const plain = withMacGuard(['claude', '--dangerously-skip-permissions', '--resume', 'abc', 'hi'], 'darwin', node)
    expect(plain.slice(0, 2)).toEqual(['claude', '--settings'])
    expect(JSON.parse(plain[2]).hooks.PreToolUse[0].hooks[0].command).toBe(`'${node}' '${MAC_GUARD}'`)
    expect(plain.slice(3)).toEqual(['--dangerously-skip-permissions', '--resume', 'abc', 'hi'])
    const boss = ['env', '-u', 'X', 'claude', '-p', '--settings', JSON.stringify({ permissions: { allow: ['Read'] }, hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'side-guard' }] }] } }), '--model', 'opus']
    const merged = withMacGuard(boss, 'darwin', node)
    expect(merged.filter((a) => a === '--settings')).toHaveLength(1)
    const s = JSON.parse(merged[6])
    expect(s.permissions).toEqual({ allow: ['Read'] })
    expect(s.hooks.PreToolUse.map((h: { hooks: { command: string }[] }) => h.hooks[0].command)).toEqual(['side-guard', `'${node}' '${MAC_GUARD}'`])
    expect(withMacGuard(merged, 'darwin', node)).toEqual(merged) // never twice
  })

  it('Codex: its hooks, for autonomous sessions, when this Codex has them', () => {
    const help = () => '--enable <FEATURE>\n--dangerously-bypass-hook-trust'
    const auto = ['codex', '--dangerously-bypass-approvals-and-sandbox', 'resume', 'id', 'hi']
    const g = codexMacGuard(auto, 'darwin', help, node)
    expect(g.slice(0, 4)).toEqual(['codex', '--enable', 'codex_hooks', '--dangerously-bypass-hook-trust'])
    expect(g[5]).toBe(`hooks.PreToolUse=[{matcher="*",hooks=[{type="command",command=${JSON.stringify(`'${node}' '${MAC_GUARD}'`)}}]}]`)
    expect(codexMacGuard(auto, 'darwin', () => 'old codex', node)).toEqual(auto)
    expect(codexMacGuard(['codex', '-a', 'on-request', '-s', 'workspace-write'], 'darwin', help, node)).toEqual(['codex', '-a', 'on-request', '-s', 'workspace-write'])
    expect(codexMacGuard(auto, 'linux', help, node)).toEqual(auto)
  })
})
