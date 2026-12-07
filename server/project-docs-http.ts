// The documentation protocol over weevils (server/project-docs.ts): a project named the way the app names it, wherever
// its repo lives. projectDocs(w) is the entry point for features of the server itself — For you's talks record what
// was decided there through decide() / purpose() / thread() — and the routes below serve `weevils docs --project` and
// weevboss's « where are we at » (`weevils docs <project>`). A project on another machine is answered by that machine:
// the call is forwarded with its repo name, never a path.
//
//   GET  /api/docs?project=<id|name|repo>[&repo=][&machine=]     → { digest, problems, repo }
//   POST /api/docs/decision { project, title, why, instead?, requests?, from?, by?, supersedes? } → { id, file, committed }
//   POST /api/docs/purpose  { project, section, text, replace? }                                    → { file, committed }
//   POST /api/docs/thread   { project, title, next, waits?, requests? }                              → { id, file, committed }
//
// A write lands in the repo's docs/project and is committed alone when the checkout is on its default branch with
// nothing else pending in that file; otherwise it waits for the next agent's commit. Never a push.

import type http from 'node:http'
import type { Project } from '../shared/api.ts'
import { lang as reqLang, type Lang } from './i18n.ts'
import T from './i18n/project-docs.ts'
import { userTz } from './user-time.ts'
import { checkDocs, digest, hasDocs, localDay, recordDecision, recordPurpose, recordThread, PURPOSE_SECTIONS, type DecisionInput, type PurposeSection, type ThreadInput, type Written } from './project-docs.ts'

interface Remote { call<R>(method: string, path: string, body?: unknown, timeout?: number): Promise<R> }
export interface DocsHost {
  snapshot(): { projects: Project[] }
  /** The machine by id; undefined for this one. */
  remoteById(machineId?: string): Remote | undefined
  repoDir(repo: string): string
}

export interface DocsView { repo: string; digest: string; problems: { file: string; text: string }[]; adopted: boolean }

const text = (v: unknown, max = 900) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[\s,]+/) : []).filter((r) => /^r\d+$/.test(r))

export function projectDocs(w: DocsHost, lang: () => Lang = reqLang) {
  /** Project id, name or repo → its repo and the machine that holds it. */
  const target = (project: string, repo?: string, machine?: string) => {
    const want = text(project, 200)
    const p = w.snapshot().projects.find((x) => x.id === want) ?? w.snapshot().projects.find((x) => x.name.toLowerCase() === want.toLowerCase() || x.repos.includes(want))
    const r = text(repo, 200) || p?.repos[0] || want
    if (!r) throw new Error(T[lang()].noProject(want))
    return { repo: r, remote: w.remoteById(text(machine, 200) || p?.where[r]) }
  }
  const dir = (repo: string) => w.repoDir(repo)
  /** The day it happened on the person's clock, decided here and carried to the machine that writes it. */
  const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : localDay(userTz()))
  const decisionOf = (b: Record<string, unknown>): DecisionInput => ({
    title: text(b.title ?? b.decision, 200),
    why: text(b.why),
    instead: text(b.instead) || undefined,
    requests: list(b.requests),
    from: text(b.from, 160) || undefined,
    by: text(b.by, 60) || undefined,
    supersedes: text(b.supersedes, 12) || undefined,
    date: day(b.date),
  })
  return {
    target,
    async read(project: string, o: { repo?: string; machine?: string } = {}): Promise<DocsView> {
      const t = target(project, o.repo, o.machine)
      if (t.remote) return t.remote.call<DocsView>('GET', `/api/docs?repo=${encodeURIComponent(t.repo)}`)
      const top = dir(t.repo)
      return { repo: t.repo, digest: digest(top, lang()), problems: hasDocs(top) ? checkDocs(top, lang()) : [], adopted: hasDocs(top) }
    },
    /** A decision settled with the person (a talk, weevboss's thread): appended to DECISIONS.md, its id returned. */
    async decide(project: string, d: DecisionInput & { repo?: string; machine?: string }): Promise<Written> {
      const t = target(project, d.repo, d.machine)
      if (t.remote) return t.remote.call<Written>('POST', '/api/docs/decision', { ...d, date: day(d.date), repo: t.repo, project: t.repo, machine: undefined })
      return recordDecision(dir(t.repo), decisionOf(d as unknown as Record<string, unknown>), lang(), true)
    },
    /** A section of PURPOSE.md: summary, forWhom, winning (with its horizon), never (one no-go more), principles. */
    async purpose(project: string, section: PurposeSection, value: string, o: { replace?: boolean; repo?: string; machine?: string } = {}): Promise<Written> {
      const t = target(project, o.repo, o.machine)
      if (t.remote) return t.remote.call<Written>('POST', '/api/docs/purpose', { project: t.repo, repo: t.repo, section, text: value, replace: o.replace })
      return recordPurpose(dir(t.repo), section, value, lang(), !!o.replace, true)
    },
    /** An open thread (something that waits on the person or an agent), linked to its request ids. */
    async thread(project: string, th: ThreadInput & { repo?: string; machine?: string }): Promise<Written> {
      const t = target(project, th.repo, th.machine)
      if (t.remote) return t.remote.call<Written>('POST', '/api/docs/thread', { ...th, date: day(th.date), repo: t.repo, project: t.repo, machine: undefined })
      return recordThread(dir(t.repo), { title: text(th.title, 160), next: text(th.next, 400), waits: text(th.waits, 60) || undefined, requests: list(th.requests), date: day(th.date) }, lang(), true)
    },
  }
}

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: string[]) => Promise<void> | void
type Json = (res: http.ServerResponse, status: number, body: unknown) => void

export function docsRoutes(w: DocsHost, json: Json, readBody: (req: http.IncomingMessage) => Promise<any>): [string, RegExp, Handler][] {
  const docs = projectDocs(w)
  /** A refusal (no such project or thread, no text, no protocol in that repo) is a 400 with its plain reason. */
  const run = async (res: http.ServerResponse, fn: () => Promise<unknown>) => {
    try {
      json(res, 200, await fn())
    } catch (e) {
      json(res, 400, { error: (e as Error).message })
    }
  }
  const projectOf = (b: Record<string, unknown>) => text(b.project ?? b.repo, 200)
  return [
    ['GET', /^\/api\/docs$/, (_req, res, url) => run(res, () => docs.read(url.searchParams.get('project') ?? url.searchParams.get('repo') ?? '', { repo: url.searchParams.get('repo') ?? undefined, machine: url.searchParams.get('machine') ?? undefined }))],
    ['POST', /^\/api\/docs\/decision$/, async (req, res) => {
      const b = (await readBody(req)) ?? {}
      await run(res, () => docs.decide(projectOf(b), { ...b, title: text(b.title ?? b.decision, 200), why: text(b.why), repo: b.repo, machine: b.machine, date: b.date }))
    }],
    ['POST', /^\/api\/docs\/purpose$/, async (req, res) => {
      const b = (await readBody(req)) ?? {}
      const section = String(b.section ?? '') as PurposeSection
      if (!PURPOSE_SECTIONS.includes(section)) return json(res, 400, { error: T[reqLang()].badSection(PURPOSE_SECTIONS.join(', ')) })
      await run(res, () => docs.purpose(projectOf(b), section, String(b.text ?? ''), { replace: !!b.replace, repo: b.repo, machine: b.machine }))
    }],
    ['POST', /^\/api\/docs\/thread$/, async (req, res) => {
      const b = (await readBody(req)) ?? {}
      await run(res, () => docs.thread(projectOf(b), { title: text(b.title, 160), next: text(b.next, 400), waits: b.waits, requests: list(b.requests), repo: b.repo, machine: b.machine, date: b.date }))
    }],
  ]
}
