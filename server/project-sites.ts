// Which of the person's running programs are sites to open in the app (GET /api/web/sites, server/site-proxy.ts): a
// program weevils already found running on a port (server/softwares.ts), whose page answers in HTML. The main machine
// gathers every machine's, ties each to its project, and gives each its address with a fresh key.
import http from 'node:http'
import type { Project } from '../shared/api.ts'
import type { Software } from '../shared/softwares.ts'
import type { LocalSite, RunningSite } from '../shared/sites.ts'

const PROBE_MS = 20_000
const probes = new Map<number, { at: number; ok: boolean }>()

/** Whether 127.0.0.1:<port> (or [::1]) answers its root with a page, or a redirect to one: a site, not an API. */
export async function answersHtml(port: number, now = Date.now()): Promise<boolean> {
  const known = probes.get(port)
  if (known && now - known.at < PROBE_MS) return known.ok
  let ok = false
  for (const host of ['127.0.0.1', '::1']) {
    const got = await new Promise<boolean | null>((resolve) => {
      const req = http.get({ host, port, path: '/', headers: { host: `localhost:${port}`, accept: 'text/html' } }, (res) => {
        const status = res.statusCode ?? 0
        const type = String(res.headers['content-type'] ?? '')
        res.resume()
        resolve((status >= 200 && status < 300 && /html/i.test(type)) || (status >= 300 && status < 400 && !!res.headers.location) || (status === 401 && /html/i.test(type)))
      })
      req.setTimeout(1500, () => req.destroy())
      req.on('error', () => resolve(null))
    })
    if (got !== null) {
      ok = got
      break
    }
  }
  probes.set(port, { at: now, ok })
  return ok
}

/** A software's address the whole web reaches (https or http, a host of its own), never an app path (« /… »). */
export function publicAddress(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url)
    return (u.protocol === 'https:' || u.protocol === 'http:') && !/^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(u.hostname) ? u.href : undefined
  } catch {
    return undefined
  }
}

/** This machine's running sites, from its software catalog: running, on a port, never weevils' own. */
export async function localSites(items: readonly Software[], forbidden: readonly number[], probe: (port: number) => Promise<boolean> = answersHtml): Promise<LocalSite[]> {
  const candidates = items.filter((s) => s.run === 'running' && !!s.port && !forbidden.includes(s.port))
  const seen = new Set<number>()
  const out: LocalSite[] = []
  for (const s of candidates) {
    if (seen.has(s.port!)) continue
    seen.add(s.port!)
    const url = publicAddress(s.url)
    if (await probe(s.port!)) out.push({ id: s.id, name: s.name, machine: s.machine, port: s.port!, repo: s.repo, repos: s.repos, ...(url ? { url } : {}) })
  }
  return out
}

/** The project a site belongs to: one holding its repo (its main copy first) on the machine that runs it. */
export function projectOf(site: LocalSite, projects: readonly Project[]): string | undefined {
  const repos = [site.repo, ...site.repos].filter(Boolean)
  for (const repo of repos) {
    const here = projects.find((p) => p.repos.includes(repo) && (!p.where[repo] || p.where[repo] === site.machine))
    if (here) return here.id
  }
  return undefined
}

/** Every machine's sites, each with its project and its address in the app. */
export function runningSites(found: readonly LocalSite[], projects: readonly Project[], open: (s: LocalSite) => string): RunningSite[] {
  return found.map((s) => {
    const projectId = projectOf(s, projects)
    const url = publicAddress(s.url)
    return { id: s.id, name: s.name, machine: s.machine, port: s.port, ...(projectId ? { projectId } : {}), open: open(s), ...(url ? { url } : {}) }
  })
}
