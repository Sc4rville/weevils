#!/usr/bin/env node
// On a Mac, every program weevils starts counts as weevils for macOS: the server, and every agent in its tmux with
// all its commands. When one of them looks into a folder macOS guards (Music, Photos, Documents, Desktop, Downloads,
// iCloud, other apps' data, a USB drive), macOS shows the person a permission prompt naming weevils, one per kind of
// folder, and an agent that searches the whole home folder (find ~, du ~/*, rg over ~, a Glob or Grep there) trips
// them all in one go (2026-12-04, a friend's new Mac: « weevils asks 100000 things, even Apple Music »).
//
// Claude Code runs this file before each tool call of the agents weevils starts on a Mac (a PreToolUse hook given
// with --settings: server/agent-launch.ts macGuardSettings). Refused, with a reason the agent reads and passes on:
//  - walking from the home folder, from above it (/, /Users), from /Volumes or from ~/Library as a whole;
//  - reading or listing inside a guarded folder;
//  - AppleScript (osascript: « weevils wants to control Music / System Settings… »), a Keychain secret, a screenshot.
// Goes through: anything inside the session's own folder (a project the person keeps in Documents), and a guarded
// folder the person named in their latest messages (« look in my Downloads »): then the prompt is theirs to answer.
// Any error: the call goes (this guard keeps prompts away, it must never stop work by itself).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Folders of a Mac's home that macOS guards, and the words a person uses for them (en, fr). */
const TOP = {
  Desktop: ['desktop', 'bureau'],
  Documents: ['documents'],
  Downloads: ['downloads', 'download', 'téléchargements', 'telechargements', 'téléchargement'],
  Pictures: ['pictures', 'photos', 'photo', 'images'],
  Movies: ['movies', 'videos', 'vidéos', 'films'],
  Music: ['music', 'musique', 'itunes', 'apple music'],
  '.Trash': ['trash', 'corbeille'],
}
/** Inside ~/Library: what macOS guards (other apps' data, iCloud and cloud drives, mail, messages, contacts…). */
const LIBRARY = {
  Containers: ['container'], 'Group Containers': ['container'], 'Daemon Containers': ['container'],
  'Mobile Documents': ['icloud'], CloudStorage: ['dropbox', 'onedrive', 'google drive', 'icloud'],
  Mail: ['mail'], Messages: ['messages', 'imessage'], Safari: ['safari'], Cookies: ['cookies', 'safari'],
  Calendars: ['calendar', 'calendrier', 'agenda'], Reminders: ['reminders', 'rappels'], HomeKit: ['homekit', 'maison'],
  Photos: ['photos'], Accounts: ['accounts', 'comptes'], Suggestions: [], Biome: [], IdentityServices: [], Metadata: [],
  PersonalizationPortrait: [], Sharing: [], DuetExpertCenter: [], Trial: [], Shortcuts: ['shortcuts', 'raccourcis'],
  'Application Scripts': [], 'Autosave Information': [], Assistant: ['siri'], FrontBoard: [], 'Saved Application State': [],
}
const APP_SUPPORT = { AddressBook: ['contacts'], CallHistoryDB: ['calls', 'appels'], 'com.apple.TCC': [], Knowledge: [], MobileSync: ['iphone', 'backup', 'sauvegarde'], FaceTime: ['facetime'], 'com.apple.sharedfilelist': [] }

const expandHome = (w, home) => w === '~' ? home : w.startsWith('~/') ? path.join(home, w.slice(2)) : w.replace(/^\$\{?HOME\}?(?=\/|$)/, home)

/** The guarded place a path is in (a name to say), or null. Paths inside `own` (the session's folder) are its own. */
export function guardedPlace(p, home) {
  const abs = path.resolve(p)
  if (abs.startsWith('/Volumes/') && abs.split('/').length > 2) return { place: `the drive ${abs.split('/')[2]}`, words: ['volume', 'usb', 'drive', 'disque', 'clé', 'cle', abs.split('/')[2].toLowerCase()] }
  const rel = path.relative(home, abs)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  const [top, next, third] = rel.split(path.sep)
  if (TOP[top]) return { place: `the ${top.replace('.', '')} folder`, words: TOP[top] }
  if (top !== 'Library' || next === undefined) return null
  if (LIBRARY[next]) return { place: `~/Library/${next} (other apps’ or the system’s data)`, words: LIBRARY[next] }
  if (next === 'Application Support' && third && APP_SUPPORT[third]) return { place: `~/Library/Application Support/${third}`, words: APP_SUPPORT[third] }
  // Apple's own apps' caches: their sandbox asks for them (com.apple.Music, AMPLibraryAgent, iTunesCloud: « Apple Music »).
  if (next === 'Caches' && third && appleCache(third)) return { place: `~/Library/Caches/${third} (Apple's apps' data)`, words: [] }
  return null
}

/** A cache folder of Apple's own apps and services, in ~/Library/Caches. */
export const appleCache = (name) => /^(com\.apple\.|apple|cloudkit)/i.test(name)

/** A folder from which listing everything runs through the guarded ones: home, above it, /Volumes, ~/Library, its
 *  Application Support and Caches (Apple Music's caches are there: a `du` of it asks for « Apple Music »). */
export function walkRoot(p, home) {
  const abs = path.resolve(p)
  return abs === home || abs === '/' || home.startsWith(abs.endsWith('/') ? abs : abs + '/') || abs === '/Volumes' || abs === path.join(home, 'Library') || abs === path.join(home, 'Library', 'Application Support') || abs === path.join(home, 'Library', 'Caches')
}

const inside = (p, dir) => !!dir && (path.resolve(p) === path.resolve(dir) || path.resolve(p).startsWith(path.resolve(dir) + path.sep))

/** What the person wrote lately (their last two messages), lower case: the transcript's tail, Claude's or Codex's. */
export function latestAsks(transcript, max = 2) {
  let text = ''
  try {
    const fd = fs.openSync(transcript, 'r')
    const size = fs.fstatSync(fd).size
    const len = Math.min(size, 512 * 1024)
    const buf = Buffer.alloc(len)
    fs.readSync(fd, buf, 0, len, size - len)
    fs.closeSync(fd)
    text = buf.toString('utf8')
  } catch {
    return ''
  }
  const said = []
  for (const line of text.split('\n').reverse()) {
    if (said.length >= max) break
    if (!line.includes('"user"') && !line.includes('user_message')) continue
    let o
    try { o = JSON.parse(line) } catch { continue }
    let t = ''
    if (o.type === 'user' && o.message?.role === 'user') {
      const c = o.message.content
      t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : ''
    } else if (o.type === 'event_msg' && o.payload?.type === 'user_message') t = String(o.payload.message ?? '')
    else if (o.payload?.type === 'message' && o.payload.role === 'user') t = (o.payload.content ?? []).map((b) => b?.text ?? '').join('\n')
    if (t.trim() && !t.startsWith('<')) said.push(t)
  }
  return said.join('\n').toLowerCase()
}

const named = (g, asked) => !!asked && g.words.some((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(asked))

// ---------------------------------------------------------------- shell commands

const WALKERS = new Set(['find', 'du', 'rg', 'ag', 'ack', 'fd', 'fdfind', 'tree', 'mdfind', 'locate'])
const PATTERN_FIRST = new Set(['rg', 'ag', 'ack', 'grep', 'egrep', 'fgrep', 'fd', 'fdfind'])
const recursiveFlag = (cmd, args) => {
  if (WALKERS.has(cmd)) return cmd !== 'mdfind' && cmd !== 'locate'
  const short = (letters) => args.some((a) => /^-[a-zA-Z]+$/.test(a) && [...letters].some((l) => a.includes(l)))
  if (cmd === 'grep' || cmd === 'egrep' || cmd === 'fgrep') return short('rR') || args.some((a) => a === '--recursive' || a.startsWith('--directories=recurse') || a === '--dereference-recursive')
  if (cmd === 'ls' || cmd === 'chmod' || cmd === 'chown' || cmd === 'chflags' || cmd === 'xattr') return short('R') || args.includes('--recursive') || (cmd === 'xattr' && short('r'))
  if (cmd === 'cp' || cmd === 'scp') return short('rRa') || args.includes('--recursive') || args.includes('--archive')
  if (cmd === 'rsync') return short('ra') || args.includes('--recursive') || args.includes('--archive')
  if (cmd === 'zip') return short('r')
  if (cmd === 'tar') return /c/.test(args[0] ?? '') || short('c') || args.includes('--create')
  if (cmd === 'git') return ['status', 'add', 'clean', 'stash', 'grep', 'ls-files'].includes(args.find((a) => !a.startsWith('-')) ?? '')
  return false
}

/** A shell line's words, quotes taken off; chains, pipes and substitutions split it into commands. */
function commands(line) {
  const out = []
  for (const seg of String(line).split(/&&|\|\||;|\||\n|\$\(|`|\)/)) {
    const words = (seg.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, ''))
    let w = words
    while (w.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || ['sudo', 'nice', 'time', 'command', 'exec', 'nohup', 'env', 'xargs', 'caffeinate'].includes(w[0]))) w = w.slice(1)
    if (w[0] === 'timeout') w = w.slice(2)
    if (w.length) out.push(w)
  }
  return out
}

/** The decision for a shell command run in `cwd`: null, or why it is refused. */
export function shellRefusal(line, o) {
  let cwd = o.cwd
  for (const w of commands(line)) {
    const cmd = w[0].split('/').pop()
    const args = w.slice(1)
    if (cmd === 'cd') {
      cwd = path.resolve(cwd, expandHome(args[0] ?? '~', o.home))
      continue
    }
    if (cmd === 'osascript' || cmd === 'automator' || (cmd === 'shortcuts' && args[0] === 'run')) {
      if (!/applescript|osascript|automat|raccourci|shortcut|contr[ôo]l/.test(o.asked)) return { why: 'automation', place: 'another app (AppleScript)' }
      continue
    }
    if (cmd === 'security' && (/^(dump-keychain|export|find-key|unlock-keychain)$/.test(args[0] ?? '') || (/^find-(generic|internet)-password$/.test(args[0] ?? '') && args.some((a) => a === '-w' || a === '-g')))) {
      if (!/keychain|trousseau|mot de passe|password/.test(o.asked)) return { why: 'keychain', place: 'the Keychain' }
      continue
    }
    if (cmd === 'screencapture' && !/screen|écran|ecran|capture/.test(o.asked)) return { why: 'screen', place: 'the screen' }
    if (cmd === 'tccutil') return { why: 'privacy', place: 'macOS’s privacy settings' }
    // The paths it names: a guarded place, or a glob over the home folder (du -sh ~/* runs through all of them).
    const paths = []
    for (const a of args) {
      const v = a.includes('=') && a.startsWith('-') ? a.slice(a.indexOf('=') + 1) : a
      if (v.startsWith('-')) continue
      const e = expandHome(v, o.home)
      if (e.startsWith('/') || e.startsWith('.') || v.startsWith('~') || v.startsWith('$HOME') || v.startsWith('${HOME}')) paths.push(path.resolve(cwd, e))
    }
    for (const p of paths) {
      const star = p.indexOf('*')
      const fixed = star >= 0 ? path.dirname(p.slice(0, star + 1)) : p
      if (star >= 0 && walkRoot(fixed, o.home)) return { why: 'walk', place: fixed }
      const g = guardedPlace(fixed, o.home)
      if (g && !inside(fixed, o.own) && !named(g, o.asked)) return { why: 'guarded', place: g.place }
    }
    // A walk: where from (its paths, else the folder it runs in).
    if (recursiveFlag(cmd, args)) {
      let roots = paths.filter((p) => !p.includes('*'))
      if (PATTERN_FIRST.has(cmd) && !args.some((a) => a === '-e' || a === '-f' || a.startsWith('--regexp') || a.startsWith('--file'))) {
        const firstPositional = args.find((a) => !a.startsWith('-'))
        if (firstPositional) roots = roots.filter((p) => p !== path.resolve(cwd, expandHome(firstPositional, o.home)))
      }
      if (cmd === 'git') {
        const c = args.indexOf('-C')
        const top = repoTop(c >= 0 ? path.resolve(cwd, expandHome(args[c + 1] ?? '.', o.home)) : cwd)
        if (top && walkRoot(top, o.home)) return { why: 'walk', place: top }
        continue
      }
      if (!roots.length) roots = [cwd]
      for (const r of roots) if (walkRoot(r, o.home)) return { why: 'walk', place: r }
    }
  }
  return null
}

/** The work tree a folder belongs to, '' when none (git then stops at once: nothing walked). */
function repoTop(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d
    if (d === path.dirname(d)) return ''
  }
}

// ---------------------------------------------------------------- tool calls

/** The decision for one tool call: null when it may go, else { why, place }. */
export function refusal(tool, input, o) {
  const at = (p) => path.resolve(o.cwd, expandHome(String(p), o.home))
  const guarded = (p) => {
    const g = guardedPlace(p, o.home)
    return g && !inside(p, o.own) && !named(g, o.asked) ? { why: 'guarded', place: g.place } : null
  }
  const shell = input?.command ?? input?.cmd
  if (tool === 'Bash' || tool === 'shell' || tool === 'local_shell' || tool === 'exec_command' || (shell !== undefined && !input?.file_path && !input?.pattern)) {
    return shellRefusal(Array.isArray(shell) ? shell.join(' ') : String(shell ?? ''), o)
  }
  if (tool === 'Glob' || tool === 'Grep' || tool === 'LS') {
    let root = at(input?.path || o.cwd)
    const pat = String(input?.pattern ?? '')
    if (tool === 'Glob' && (pat.startsWith('/') || pat.startsWith('~') || pat.startsWith('$HOME'))) {
      const star = pat.search(/[*?[{]/)
      const cut = star < 0 ? pat : pat.slice(0, star)
      root = at(star < 0 ? cut : cut.slice(0, cut.lastIndexOf('/') + 1) || '.')
    }
    const walks = tool === 'Grep' || (tool === 'Glob' && (pat.includes('**') || pat.includes('/')))
    if (walks && walkRoot(root, o.home)) return { why: 'walk', place: root }
    return guarded(root)
  }
  const file = input?.file_path ?? input?.notebook_path ?? input?.path
  if (file && typeof file === 'string') return guarded(at(file))
  return null
}

/** What the agent reads when refused (model context, never shown as is). */
export function reason(r, own) {
  const where = own ? ` Work in the session's folder (${own}).` : ''
  if (r.why === 'walk') return `Refused by weevils on this Mac: this would go through every folder under ${r.place}, and macOS asks the person's permission for each private one it meets (Music, Photos, Documents, Desktop, Downloads, iCloud, other apps' data): a flood of prompts naming weevils. Search where the work is, or ask the person where the file is.${where}` // i18n-ignore: model context
  if (r.why === 'automation') return 'Refused by weevils on this Mac: AppleScript makes macOS ask the person to let weevils control that app. Only when the person asks for it in their own words; otherwise say what you would do.' // i18n-ignore: model context
  if (r.why === 'keychain') return 'Refused by weevils on this Mac: reading a Keychain secret makes macOS ask the person for their password. Only when the person asks for it; for a key, `weevils setup key <NAME>` finds it without the Keychain.' // i18n-ignore: model context
  return `Refused by weevils on this Mac: ${r.place} is private to the person, and macOS asks their permission (a prompt naming weevils) before anyone looks there. Ask them first, naming that folder; once they say so in a message, it goes through.${where}` // i18n-ignore: model context
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let raw = ''
  process.stdin.on('data', (d) => (raw += d)).on('end', () => {
    try {
      const e = JSON.parse(raw)
      const home = path.resolve(process.env.HOME || os.homedir())
      const own = process.env.CLAUDE_PROJECT_DIR || e.cwd || ''
      const o = { home, cwd: e.cwd || own || home, own: own && !walkRoot(own, home) ? own : '', asked: '' }
      // The person's words are read only when needed (a refusal that their words may lift).
      let r = refusal(String(e.tool_name ?? ''), e.tool_input ?? {}, o)
      if (r && e.transcript_path) r = refusal(String(e.tool_name ?? ''), e.tool_input ?? {}, { ...o, asked: latestAsks(e.transcript_path) })
      if (r) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason(r, o.own) } }))
    } catch {
      /* the call goes */
    }
  })
}
