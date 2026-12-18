// What weevboss is doing right now, beside its walking weevil (2026-12-18, the owner: « quand tu fais des recherches je
// veux voir les recherches apparaître à côté du perso »): its latest recorded action in the turn under way, from the
// transcript's own tool events (never guessed from its words), already redacted there (transcripts.ts toolSummary).
// The app says it in plain words in the person's language (src/i18n/presence.ts doing); the literal command stays in
// the thread's steps, one tap away. Searches have their own line (search-activity.ts); this covers the rest.
import type { BossDoing, Message } from '../shared/api.ts'

const base = (p: string) => p.replace(/[/\\]+$/, '').split(/[/\\]/).filter(Boolean).pop() ?? p
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
/** A Bash detail that already reads as words (Claude's own « description »), not a command line. */
const words = (d: string) => /^[A-Z][^|;&<>`$]*$/.test(d) && !/(^|\s)-{1,2}[a-z]/.test(d) && !d.includes('/')

/** One recorded tool event (« Name · detail »), as an action to say; nothing for bookkeeping tools. */
export function doingOfEvent(text: string, at: number): BossDoing | undefined {
  const i = text.indexOf(' · ')
  const name = (i < 0 ? text : text.slice(0, i)).trim()
  const detail = (i < 0 ? '' : text.slice(i + 3)).trim()
  if (!name || /^(TodoWrite|ToolSearch|Skill|ExitPlanMode|EnterPlanMode|AskUserQuestion|KillShell|BashOutput|Monitor|TaskStop)$/.test(name)) return undefined
  if (name === 'WebSearch') return detail ? { kind: 'search', detail: clip(detail, 60), at } : undefined
  if (name === 'WebFetch') return { kind: 'web', detail: host(detail) || clip(detail, 40), at }
  if (name === 'Read' || name === 'NotebookRead') return detail ? { kind: 'read', detail: clip(base(detail), 48), at } : undefined
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) return detail ? { kind: 'edit', detail: clip(base(detail), 48), at } : undefined
  if (name === 'Grep' || name === 'Glob') return { kind: 'code', detail: clip(detail, 40), at }
  if (name === 'Task' || name === 'Agent') return { kind: 'helper', detail: clip(detail, 60), at }
  if (name === 'Bash' || name === 'Shell' || /shell|exec_command|local_shell/i.test(name)) {
    if (!detail) return { kind: 'run', detail: '', at }
    if (words(detail)) return { kind: 'say', detail: clip(detail, 70), at }
    const weevils = /^weevils\s+([a-z-]+)/.exec(detail)?.[1]
    return { kind: 'run', detail: weevils ? `weevils ${weevils}` : clip(detail.split(/\s+/)[0] ?? '', 24), at }
  }
  if (name.startsWith('mcp__')) return { kind: 'tool', detail: name.split('__')[1] ?? '', at }
  return undefined
}

/** The latest action of the turn under way: the last tool event after the last message of the person. */
export function currentDoing(t: { phase: string; messages: readonly Message[] } | undefined, working: boolean): BossDoing | undefined {
  if (!working || !t || t.phase !== 'working') return undefined
  for (let i = t.messages.length - 1; i >= 0; i--) {
    const m = t.messages[i]
    if (m.role === 'user') return undefined
    if (m.role !== 'event' || m.stopped || !m.text) continue
    const d = doingOfEvent(m.text, m.at)
    if (d) return d
  }
  return undefined
}
