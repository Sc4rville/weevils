// The facts the talks' scout reads (server/talks-scout.ts), gathered from the live server: the request ledger, the
// projects and their real conversations, git in the repos this machine holds, spend, the automations' runs, outside
// messages, the AI engines and the machines. Nothing is guessed: a figure this machine cannot read is left out.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Session, Snapshot } from '../shared/api.ts'
import { ENGINE_NAME } from '../shared/engines.ts'
import type { Ask, Goal } from '../shared/ledger.ts'
import type { AskFact, Facts, ProjectFacts, ShippedFact } from './talks-scout.ts'
import { ACTIVE_MS } from '../shared/talks.ts'
import type { Talks } from './talks.ts'

const DAY = 86_400_000
const WEEK = 7 * DAY

export interface FactsHost {
  now?: () => number
  snapshot(): Snapshot
  /** A real conversation of the person's (never a test, a probe, weevboss itself: ForYou.eligible). */
  eligible(s: Session): boolean
  ledger(): { asks(f: 'all'): Ask[]; goals(all?: boolean): Goal[] } | null | undefined
  repoDir(repo: string): string
  /** The automations and their runs (optimizers.recapAutos). */
  autos(): { id: string; title: string; runs: { at: number; ok: boolean; note?: string }[] }[]
  /** Outside messages of the stream (kind mail). */
  mails(): { who: string; subject: string; at: number }[]
  /** Work landed on main by itself (For you items carrying a land win). */
  landed(): ShippedFact[]
  /** Spend entries of the last days (server/spend.ts entries). */
  spend(): { at: number; sid: string; cost: number }[]
  /** Machines with their kind, load (0-100) and online state (server/your-factory.ts factoryView). */
  machines(): Promise<{ id: string; name: string; kind: 'pc' | 'server' | null; load: number | null; online: boolean }[]>
  talks: Pick<Talks, 'observe' | 'observed'>
  git?: (dir: string, args: string[]) => Promise<string>
}

const runGit = (dir: string, args: string[]) => new Promise<string>((resolve, reject) => {
  execFile('git', ['-C', dir, ...args], { timeout: 8000, maxBuffer: 1 << 20 }, (err, out) => (err ? reject(err) : resolve(String(out))))
})

/** « Winning looks like » of a project's PURPOSE.md (the documentation protocol), when its repo is here. */
export function purposeWinning(dir: string): string | undefined {
  let text = ''
  try { text = fs.readFileSync(path.join(dir, 'docs', 'project', 'PURPOSE.md'), 'utf8') } catch { return undefined }
  const lines = text.split('\n')
  const at = lines.findIndex((l) => /^#{1,4}\s*(?:winning|r[ée]ussite)/i.test(l))
  if (at < 0) return undefined
  const body: string[] = []
  for (const l of lines.slice(at + 1)) {
    if (/^#{1,4}\s/.test(l)) break
    const t = l.replace(/^\s*[-*]\s*/, '').trim()
    if (t && !/^<!--/.test(t)) body.push(t)
  }
  const goal = body.join(' ').replace(/\s+/g, ' ').trim()
  return goal || undefined
}

/** The repo dir on this machine, or null (another machine holds it, or it is not a repo). */
function localDir(host: FactsHost, repo: string): string | null {
  try {
    const dir = host.repoDir(repo)
    return fs.existsSync(path.join(dir, '.git')) ? dir : null
  } catch { return null }
}

export async function gatherFacts(host: FactsHost): Promise<Facts> {
  const now = host.now?.() ?? Date.now()
  const snap = host.snapshot()
  const git = host.git ?? runGit
  const real = snap.sessions.filter((s) => host.eligible(s))
  const sessionProject = new Map(snap.sessions.map((s) => [s.id, s.projectId]))
  const ledger = host.ledger()
  const asks = ledger?.asks('all') ?? []
  const goals = ledger?.goals(true) ?? []

  // Each project: its last real activity, its goal, its commits, its requests done, its share of the spend.
  const last = new Map<string, number>()
  for (const s of real) last.set(s.projectId, Math.max(last.get(s.projectId) ?? 0, s.lastActivityAt))
  const projectOf = (a: Ask) => a.dispatches.map((d) => sessionProject.get(d.session)).find(Boolean)
  const spend = host.spend().filter((e) => now - e.at <= WEEK)
  const total = spend.reduce((k, e) => k + (e.cost || 0), 0)
  const projects: ProjectFacts[] = []
  let purposeAnywhere = false
  for (const p of snap.projects) {
    const lastActivityAt = last.get(p.id) ?? 0
    if (!lastActivityAt) continue
    const f: ProjectFacts = { id: p.id, name: p.name, lastActivityAt }
    const live = now - lastActivityAt <= ACTIVE_MS
    const dir = p.repos[0] ? localDir(host, p.repos[0]) : null
    if (dir) {
      const won = purposeWinning(dir)
      if (won) { f.goal = won; purposeAnywhere = true }
      if (live) {
        try { f.commits7 = Number((await git(dir, ['rev-list', '--count', '--since=7.days', 'HEAD'])).trim()) || 0 } catch { /* not readable */ }
        try { f.commitsTotal = Number((await git(dir, ['rev-list', '--count', 'HEAD'])).trim()) || 0 } catch { /* not readable */ }
      }
    }
    if (!f.goal) {
      // The ledger's goal its requests served most (goals are not per project: only one its own requests point to).
      const count = new Map<string, number>()
      for (const a of asks) if (a.goal && projectOf(a) === p.id) count.set(a.goal, (count.get(a.goal) ?? 0) + 1)
      const best = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => goals.find((g) => g.id === id && g.status === 'active')).find(Boolean)
      if (best) f.goal = best.title
    }
    f.done7 = asks.filter((a) => a.status === 'done' && a.closedAt && now - a.closedAt <= WEEK && projectOf(a) === p.id).length
    if (total >= 1) {
      const mine = spend.filter((e) => sessionProject.get(e.sid) === p.id).reduce((k, e) => k + (e.cost || 0), 0)
      f.spendShare = (mine / total) * 100
    }
    projects.push(f)
  }

  const askFacts: AskFact[] = asks.map((a) => ({ id: a.id, text: a.text, quote: a.quote, at: a.at, progressAt: a.progressAt, from: a.from, status: a.status }))
  const shipped: ShippedFact[] = [
    ...asks
      .filter((a) => a.status === 'done' && a.closedAt && now - a.closedAt <= 2 * DAY && a.dispatches.some((d) => d.evidence))
      .map((a) => ({ key: a.id, title: a.title || a.text, at: a.closedAt!, ...(projectOf(a) ? { projectId: projectOf(a) } : {}) })),
    ...host.landed().filter((s) => now - s.at <= 2 * DAY),
  ]
  const autos = host.autos().map((o) => {
    const week = o.runs.filter((r) => now - r.at <= WEEK)
    const failed = week.filter((r) => !r.ok)
    return { id: o.id, title: o.title, fails7: failed.length, ...(failed.at(-1)?.note ? { lastNote: failed.at(-1)!.note } : {}) }
  })

  // The engines: the main one ran out (an episode of the relay), the other one connected.
  const connected = snap.connectedEngines ?? []
  const out = !!snap.relay?.limit && snap.relay.limit.kind !== 'down'
  host.talks.observe({ engineOut: out }, now)
  const engines = connected.includes('claude') && connected.includes('codex')
    ? { main: ENGINE_NAME.claude, other: ENGINE_NAME.codex, outs: host.talks.observed().outs, ...(snap.relay?.mode ? { mode: snap.relay.mode } : {}) }
    : undefined

  // The machines: a computer of yours carrying the work while a server sits idle.
  let machines: Facts['machines']
  const online = snap.machines.filter((m) => m.online !== false && !m.off)
  if (online.length >= 2) {
    const list = await host.machines().catch(() => [])
    const working = (id: string) => snap.sessions.filter((s) => s.machineId === id && s.status === 'working' && !s.archived).length
    const busyPc = list.find((m) => m.online && m.kind === 'pc' && ((m.load ?? 0) >= 70 || working(m.id) >= 2))
    const idleServer = list.find((m) => m.online && m.kind === 'server' && (m.load ?? 100) <= 30 && working(m.id) === 0)
    host.talks.observe({ imbalance: !!(busyPc && idleServer) }, now)
    const pc = busyPc ?? list.find((m) => m.kind === 'pc')
    const server = idleServer ?? list.find((m) => m.kind === 'server')
    if (pc && server) machines = { pc: pc.name, server: server.name, serverId: server.id, seen: host.talks.observed().machines }
  }

  return {
    now, projects, noGoals: !goals.length && !purposeAnywhere, asks: askFacts, shipped,
    requestsDone: asks.filter((a) => a.status === 'done').length, autos, mails: host.mails(), ...(engines ? { engines } : {}), ...(machines ? { machines } : {}),
  }
}

/** What the room's model reads of a project's documents: the start of PURPOSE.md and STATUS.md, short. */
export function docsExcerpt(dir: string, max = 1400): string {
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, 'docs', 'project', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim() } catch { return '' } }
  const parts = [read('PURPOSE.md'), read('STATUS.md')].filter(Boolean).map((t) => (t.length > max / 2 ? `${t.slice(0, max / 2)}…` : t))
  return parts.join('\n\n')
}
