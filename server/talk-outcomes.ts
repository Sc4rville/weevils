// Where a talk's outcome is written (docs/talks.md « Nothing said is lost »). One seam, so talks never invent a second
// documentation format: decisions, purpose and follow-ups go through the project documentation protocol
// (docs/project-docs.md: DECISIONS.md, PURPOSE.md, THREADS.md in the project's own repo, server/project-docs-http.ts
// projectDocs). A project with no repo, or a repo that has not adopted the protocol, falls back to weevboss's ledger
// (its decision trace and its notes), which every agent already reads. Requests always go to the ledger (the request
// list), with the person's own words as their quote; with a project, a thread in its docs links them.

import type { Ledger } from './boss-ledger.ts'
import type { PurposeSection, Written } from './project-docs.ts'

export type { PurposeSection }

/** The documentation protocol's calls this seam uses (server/project-docs-http.ts projectDocs(w)). */
export interface ProjectDocs {
  decide(projectId: string, d: { title: string; why: string; instead?: string; requests?: string[]; from?: string; by?: string; supersedes?: string }): Promise<Written>
  purpose(projectId: string, section: PurposeSection, text: string): Promise<Written>
  thread(projectId: string, t: { title: string; next: string; waits?: string; requests?: string[] }): Promise<Written>
}

/** What a settled talk writes with. Each call says where it wrote ('docs' or 'ledger') and the entry's id. */
export interface OutcomeWriter {
  decide(projectId: string | undefined, d: { title: string; why: string; from: string; requests?: string[] }): Promise<{ ref?: string; to: 'docs' | 'ledger' } | null>
  purpose(projectId: string | undefined, section: PurposeSection, text: string, from: string): Promise<{ ref?: string; to: 'docs' | 'ledger' } | null>
  ask(text: string, quote: string, from: string): { ref?: string } | null
  /** A follow-up left open in the project's docs (THREADS.md), linked to its request. */
  thread(projectId: string | undefined, t: { title: string; next: string; requests?: string[] }): Promise<{ ref?: string } | null>
  /** A rule weevboss follows from now on (its notes). */
  rule(text: string, from: string): boolean
  /** A request settled by the person in a talk (let it go). */
  drop(id: string, note: string): boolean
}

export function outcomeWriter(o: { ledger?: () => Ledger | null | undefined; docs?: () => Promise<ProjectDocs | null> }): OutcomeWriter {
  const ledger = () => o.ledger?.() ?? null
  const viaDocs = async <T>(fn: (d: ProjectDocs) => Promise<T> | T): Promise<T | undefined> => {
    const d = await (o.docs?.() ?? Promise.resolve(null)).catch(() => null)
    if (!d) return undefined
    try { return await fn(d) } catch (e) { console.error('[talks] docs', (e as Error).message); return undefined }
  }
  return {
    async decide(projectId, d) {
      if (projectId) {
        const r = await viaDocs((x) => x.decide(projectId, { title: d.title, why: d.why, requests: d.requests, from: d.from, by: 'owner' }))
        if (r) return { ...(r.id ? { ref: r.id } : {}), to: 'docs' }
      }
      const l = ledger()
      if (!l) return null
      l.decide(d.title, undefined, d.why || undefined)
      return { to: 'ledger' }
    },
    async purpose(projectId, section, text, from) {
      if (projectId) {
        const r = await viaDocs((x) => x.purpose(projectId, section, text))
        if (r) return { ...(r.id ? { ref: r.id } : {}), to: 'docs' }
      }
      const l = ledger()
      if (!l) return null
      const k = l.remember(section === 'never' ? 'rule' : 'fact', `${projectId ? `${projectId} · ` : ''}${LABEL[section]}: ${text}`, from)
      return { ref: k.id, to: 'ledger' }
    },
    ask(text, quote, from) {
      const l = ledger()
      if (!l) return null
      try { return { ref: l.add(text, { quote, from: 'user', src: from }).id } } catch { return null }
    },
    async thread(projectId, t) {
      if (!projectId) return null
      const r = await viaDocs((x) => x.thread(projectId, { title: t.title, next: t.next, waits: 'agent', requests: t.requests }))
      return r ? { ...(r.id ? { ref: r.id } : {}) } : null
    },
    rule(text, from) {
      const l = ledger()
      if (!l) return false
      try { l.remember('rule', text, from); return true } catch { return false }
    },
    drop(id, note) {
      const l = ledger()
      if (!l?.ask(id)) return false
      // i18n-ignore-next-line : status and author ids
      try { l.setStatus(id, 'dropped', 'user', note); return true } catch { return false }
    },
  }
}

// i18n-ignore-next-line : the notes' own labels, read by agents (the protocol's section names)
const LABEL: Record<PurposeSection, string> = { summary: 'what it is', forWhom: 'for whom', winning: 'winning looks like', never: 'never', principles: 'principles' }
