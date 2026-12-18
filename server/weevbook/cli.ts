import { readQuotaContinuity, setQuotaContinuity } from '../quota-continuity.ts'
// `weevils weevbook backfill | check | compare | resume | sync status` (server/weevils-cli runs this file with
// weevils' own node).
// It works on this machine's files directly, in its own process: weevilsd keeps running, and the weevbook's lock
// lets one of them write at a time.
//
//   backfill            the Claude Code and Codex sessions of this machine into the weevbook (idempotent): those of
//                       the last 30 days by default, --all every one, --since <date> only those active since that day,
//                       --match <words> only those whose title or first request holds the words; it stops when the
//                       disk budget says so (budget.ts)
//   check [--repair]    every thread against the invariants of docs/spec; --repair rebuilds thread.md and meta.json
//   compare [--verbose] what the app shows for each session against what the weevbook holds; exit 1 on a loss
//   resume <thread> [--wait]   the thread continues on this machine, same provider (step 3, docs/spec/04-resume.md);
//                       the engine is started through the local weevilsd. With a vault and no hub (or a thread the hub
//                       never saw), its journal, slim raw lines and checkpoint come from the vault (07-vault.md, step 3)
//                       and its lease on the vault is taken (step 4); --force: even from a machine still at work on it
//   sync status         how the sync with the hub goes, as weevilsd last wrote it (step 2)
//   vault setup | push | restore | status | summary   the encrypted copy on the person's GitHub (07-vault.md, vault-cli.ts)
//   proposals | agree | decline | move | machines     moves between machines, accounts and providers, agreed or ordered
//                       (07-vault.md, step 4; move-cli.ts)
//   backfill --once     the first import: nothing when DATA_DIR/weevbook-backfilled is there, which it writes;
//                       it takes the --since or --match the join line left in CONFIG_DIR/backfill.json (server/join.sh),
//                       else the last 30 days
//   backfill --consent  only once the person said yes (consent.ts), and exactly what they chose; nothing without it
//
// Paths can be given for a copy: --data-dir, --claude-dir, --codex-dir (tests, or another machine's files).

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLAUDE_DIR, CODEX_DIR, CONFIG_DIR, DATA_DIR, HOME, MACHINE, PORT, PROJECTS_DIR, PROJECT_ROOTS, WEEVBOOK, WEEVBOOK_HUB } from '../config.ts'
import { tr } from '../i18n.ts'
import M from '../i18n/weevbook.ts'
import S from '../i18n/weevbook-sync.ts'
import MV from '../i18n/weevbook-move.ts'
import type { HubStatus } from './hub.ts'
import { resumeThread, type Launch } from './resume.ts'
import { backfill, backfillMarker, backfillProgressFile, type BackfillFilter, type BookPaths } from './backfill.ts'
import { consentFilter, readConsent } from './consent.ts'
import { vaultHere, vaultMain } from './vault-cli.ts'
import { moveMain } from './move-cli.ts'
import { vaultSource } from './vault-raw.ts'
import { check } from './check.ts'
import { compare } from './compare.ts'
import { Locked } from './store.ts'

export function paths(args: string[]): BookPaths {
  const opt = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const data = opt('--data-dir') ?? DATA_DIR
  return {
    dir: path.join(data, 'weevbook'),
    sessions: path.join(data, 'weevbook-sessions.jsonl'),
    claudeDir: opt('--claude-dir') ?? CLAUDE_DIR,
    codexDir: opt('--codex-dir') ?? CODEX_DIR,
    home: HOME,
    machine: MACHINE.id,
    roots: PROJECT_ROOTS,
  }
}

/** What an import takes when nothing says otherwise: the conversations of the last 30 days (2026-11-30). A long
 *  history filled a laptop's disk; older ones come with `--all` or `--since`. */
export const RECENT_DAYS = 30

/**
 * What a backfill takes: `--since <date>` and `--match <words>` of the command line; for the import at install
 * (`--once`) with neither, what the join line left on this machine (CONFIG_DIR/backfill.json); with none of them the
 * last RECENT_DAYS days, unless `--all`. Null: a date that is not one.
 */
export function backfillFilter(args: string[], configDir = CONFIG_DIR, now = Date.now()): BackfillFilter | null {
  const opt = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  let since = opt('--since')
  let match = opt('--match')
  let all = args.includes('--all')
  if (since === undefined && match === undefined && args.includes('--once')) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(opt('--config-dir') ?? configDir, 'backfill.json'), 'utf8')) as { since?: unknown; match?: unknown; all?: unknown }
      if (saved.all === true) all = true
      if (typeof saved.since === 'string') since = saved.since
      if (typeof saved.match === 'string') match = saved.match
    } catch {
      /* no choice left: everything */
    }
  }
  let at = since === undefined ? undefined : Date.parse(since)
  if (at !== undefined && !Number.isFinite(at)) return null
  if (at === undefined && match === undefined && !all) at = now - RECENT_DAYS * 86400_000
  return { ...(at !== undefined ? { since: at } : {}), ...(match?.trim() ? { match: match.trim() } : {}) }
}

/** Runs one command; its exit code. `out` receives each line (stdout by default). */
export async function main(args: string[], out: (line: string) => void = (l) => console.log(l)): Promise<number> {
  const t = tr(M)
  const p = paths(args)
  const verbose = args.includes('--verbose')
  try {
    switch (args[0]) {
      case 'quota-continuity': {
        const action = args[1] ?? 'status'
        if (!['on', 'off', 'status'].includes(action)) return 2
        const file = path.join(path.dirname(p.dir), 'quota-continuity.json')
        out(JSON.stringify(action === 'status' ? readQuotaContinuity(file) : setQuotaContinuity(action === 'on', Date.now(), file)))
        return 0
      }
      case 'backfill': {
        const marker = backfillMarker(path.dirname(p.dir))
        const once = args.includes('--once')
        if (once && fs.existsSync(marker)) return 0
        // weevilsd's own import: nothing until the person said yes, then exactly their choice (or, for an install that
        // kept its conversations before, the import's own default below).
        const consent = args.includes('--consent') ? readConsent(path.dirname(p.dir)) : undefined
        if (consent === null) return 0
        const filter = (consent && consentFilter(consent)) ?? backfillFilter(args)
        if (!filter) {
          out(t.badSince)
          return 2
        }
        // The import at install says how far it got (DATA_DIR/weevbook-backfill.json): the sync line of the onboarding.
        const progress = backfillProgressFile(path.dirname(p.dir))
        let noted = 0
        const note = (i: number, n: number) => {
          if (!once || (i < n && Date.now() - noted < 1000)) return
          noted = Date.now()
          try {
            fs.writeFileSync(progress, JSON.stringify({ done: i, total: n, at: noted }))
          } catch {
            /* a progress line is not worth failing the import */
          }
        }
        const r = await backfill(p, {
          ...filter,
          onSession: (_r, i, n) => {
            note(i, n)
            if (process.stderr.isTTY && i % 25 === 0) process.stderr.write(`\r${t.progress(i, n)}`)
          },
        })
        if (process.stderr.isTTY) process.stderr.write('\r')
        out(t.backfill(r.sessions, r.created, r.updated, r.unchanged, r.empty))
        if (r.skipped) out(t.skipped(r.skipped))
        if (r.stopped?.reason) out(t.stopped(r.stopped.reason, r.stopped.size, r.stopped.free))
        out(t.written(r.events, r.lines))
        if (r.refused) out(t.refused(r.refused))
        for (const f of r.failed) out(t.failed(f.file, f.error))
        out(t.main(r.main))
        // --report <file>: the figures for the welcome's pass (backfill.ts startImport), written at the end.
        const report = args.indexOf('--report')
        if (report >= 0 && args[report + 1]) fs.writeFileSync(args[report + 1], JSON.stringify({ sessions: r.sessions, created: r.created, updated: r.updated }))
        if (once) fs.writeFileSync(marker, `${new Date().toISOString()} ${r.sessions} sessions, ${r.failed.length} failed${r.stopped ? `, stopped (${r.stopped.reason})` : ''}\n`)
        return r.failed.length ? 1 : 0
      }
      case 'check': {
        const r = await check(p.dir, p.machine, { repair: args.includes('--repair') })
        out(t.checked(r.threads, r.events))
        if (r.repaired) out(t.repaired(r.repaired))
        const broken = Object.entries(r.byInvariant).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
        if (!broken.length) {
          out(t.sound)
          return 0
        }
        for (const [inv, n] of broken) out(t.broken(inv, n))
        for (const e of r.examples) out(`  ${e.thread} ${e.violation.invariant}${e.violation.seq ? ` seq ${e.violation.seq}` : ''}: ${e.violation.info}`)
        return 1
      }
      case 'compare': {
        const r = await compare(p)
        out(t.compared(r.sessions, r.compared, r.identical, r.empty))
        out(t.messages(r.messages, r.identicalMessages))
        out(t.intended(r.intended.redacted, r.intended.long, r.intended.error))
        if (r.withoutThread) out(t.withoutThread(r.withoutThread))
        for (const [k, n] of Object.entries(r.missing)) out(t.missing(k, n))
        for (const [k, n] of Object.entries(r.altered)) out(t.altered(k, n))
        for (const [k, n] of Object.entries(r.extra)) out(t.extra(k, n))
        const unread = r.diffs.reduce((s, d) => s + d.unread, 0)
        if (unread) out(t.unread(unread))
        if (verbose) {
          for (const d of r.diffs) {
            out(`  ${d.key} ${d.thread ?? '-'} ${d.file}`)
            for (const m of d.missing) out(`    - ${JSON.stringify(m).slice(0, 200)}`)
            for (const m of d.altered) out(`    ~ ${JSON.stringify(m.app).slice(0, 200)}\n      ${JSON.stringify(m.book).slice(0, 200)}`)
            for (const m of d.extra) out(`    + ${JSON.stringify(m).slice(0, 200)}`)
          }
        }
        out(r.losses ? t.losses(r.losses) : t.noLoss)
        return r.losses || r.withoutThread ? 1 : 0
      }
      case 'resume':
        return await resume(args, p, out)
      case 'vault':
        return await vaultMain(args, out)
      case 'proposals':
      case 'agree':
      case 'decline':
      case 'move':
      case 'machines':
        return await moveMain(args, out)
      case 'sync':
        if (args[1] === 'status') return status(args, out)
        out(tr(S).usage)
        return 2
      default:
        out(t.usage)
        out(tr(S).usage)
        out(tr(MV).usage)
        return 2
    }
  } catch (e) {
    out(e instanceof Locked ? t.locked : (e as Error).message)
    return 1
  }
}

/** `sync status`: DATA_DIR/weevbook-hub.json, as weevilsd's hub sync last wrote it. */
function status(args: string[], out: (line: string) => void): number {
  const s = tr(S)
  const i = args.indexOf('--data-dir')
  const file = path.join(i >= 0 ? args[i + 1] : DATA_DIR, 'weevbook-hub.json')
  let st: HubStatus
  try {
    st = JSON.parse(fs.readFileSync(file, 'utf8')) as HubStatus
  } catch {
    out(WEEVBOOK && WEEVBOOK_HUB ? s.noStatus(file) : s.noHub)
    return 1
  }
  out(s.hub(st.hub, st.here, st.steals))
  out(s.state(st.state, st.at, st.reached))
  if (st.error) out(s.error(st.error))
  out(s.pending(st.pending, st.checkpoints))
  out(s.held(Object.keys(st.held).length, st.working))
  for (const l of st.lost) out(s.lost(l.thread, l.to, l.orphan, l.at))
  for (const x of st.stolen) out(s.stolen(x.thread, x.from, Math.round(x.delayMs / 1000), x.at))
  if (st.notes) out(s.notes(st.notes))
  if (st.composed) out(s.composed(st.composed))
  return st.state === 'ok' ? 0 : 1
}

/** The engine started by the local weevilsd (it owns the terminals): once it sees the rebuilt session, its request. */
async function launchThroughWeevilsd(l: Launch) {
  const s = tr(S)
  const token = /([0-9a-f]{32,128})\s*$/i.exec(fs.readFileSync(path.join(DATA_DIR, 'local-token'), 'utf8'))?.[1] ?? ''
  const headers = { 'content-type': 'application/json', 'x-weevils-local': token }
  const base = `http://127.0.0.1:${PORT}`
  for (let i = 0; ; i++) {
    const snap = (await fetch(`${base}/api/snapshot`, { headers }).then((r) => r.json())) as { sessions?: { id: string }[] }
    if (snap.sessions?.some((x) => x.id === l.session)) break
    if (i >= 60) throw new Error(s.notKnown(l.session))
    await new Promise((r) => setTimeout(r, 1000))
  }
  const r = await fetch(`${base}/api/sessions/${encodeURIComponent(l.session)}/send`, { method: 'POST', headers, body: JSON.stringify({ text: l.text }) })
  if (!r.ok) throw new Error(s.sendFailed(r.status, (await r.text()).slice(0, 300)))
}

/** `resume <thread> [--wait]`: steps 3 of docs/spec, on this machine. */
async function resume(args: string[], p: ReturnType<typeof paths>, out: (line: string) => void): Promise<number> {
  const s = tr(S)
  const thread = args[1]
  if (!thread || thread.startsWith('-')) {
    out(s.usage)
    return 2
  }
  // The vault of this machine, when it has one: the source of what the hub does not hold, or the only one.
  const vault = WEEVBOOK && process.env.WEEVILS_VAULT?.trim() !== '0' ? vaultHere(args) : null
  if (!WEEVBOOK || (!WEEVBOOK_HUB && !vault)) {
    out(s.nowhere)
    return 1
  }
  const data = path.dirname(p.dir)
  const r = await resumeThread({
    thread, dir: p.dir, dataDir: data, sessions: p.sessions, machine: p.machine, home: p.home, claudeDir: p.claudeDir, codexDir: p.codexDir,
    roots: p.roots, projectsDir: PROJECTS_DIR, ...(WEEVBOOK_HUB ? { hub: WEEVBOOK_HUB } : {}), ...(vault ? { vault: vaultSource(vault) } : {}), wait: args.includes('--wait'), force: args.includes('--force'), launch: launchThroughWeevilsd,
  })
  if (!r.ok) {
    out(s.refused(r.why, r.detail))
    if (r.why === 'held' && r.wait !== undefined && Number.isFinite(r.wait)) out(s.wait(Math.ceil(r.wait / 1000)))
    return 1
  }
  if (r.stole) out(s.stole)
  out(r.turn === null ? s.placed(thread, r.leg) : s.resumed(r.turn, thread, r.engine, r.rung, r.rule, r.attempt ?? 1))
  out(r.restored ? s.folder(r.restored.dir, r.restored.mode) : s.noCheckpoint(r.cwd))
  out(s.session(r.file))
  out(s.took(r.ms))
  return 0
}

// Run as a program (weevils-cli), not imported: the path may come through a symlink (WEEVILS_DIR), node gives the real one.
const self = fileURLToPath(import.meta.url)
const invoked = (() => {
  try {
    return process.argv[1] ? fs.realpathSync(process.argv[1]) : ''
  } catch {
    return ''
  }
})()
if (invoked === self) process.exitCode = await main(process.argv.slice(2))
