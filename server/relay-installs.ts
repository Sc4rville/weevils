// The relay operator's view of the installs it carries (docs/stable-address.md « Which version each install runs »):
// one row per stable address, with the version its weevils reports (server/link-proto.ts InstallReport), when it last
// updated, whether it is online, and whether it is stuck. No name but the address's, no network address, nothing of
// the person's. Pure: the relay (server/link-relay.ts) writes it as a page and a JSON file next to its data.
import type { InstallReport } from './link-proto.ts'

export interface InstallRecord {
  created: number
  seen: number
  /** When its last connection ended; absent while connected (or never recorded by an older relay). */
  left?: number
  report?: InstallReport & { at: number }
  /** Asked, and got no report: a weevils from before reports (7 Dec 2026). */
  noReport?: number
  /** Asked, and it keeps its version to itself (WEEVILS_LINK_REPORT=0). */
  private?: number
}

export interface InstallRow {
  name: string
  online: boolean
  /** Since when it is offline (ms); absent while online. */
  offlineSince?: number
  version?: string
  channel?: 'stable' | 'edge'
  updatedAt?: number
  checkedAt?: number
  /** What to look at, in plain words; empty when all is well. */
  attention: string
  /** The words of its state. */
  status: string
  stuck: boolean
}

const DAY = 86_400_000
/** Offline this long: it cannot have taken the versions out since. */
export const OFFLINE_STUCK_MS = 3 * DAY

const WHY: Record<string, string> = {
  unreachable: 'cannot reach where new versions come from',
  signature: 'new versions fail their signature check',
  manifest: 'the release note it gets is unreadable',
  missing: 'the new version is missing from its copy',
  sideways: 'its copy went another way than the releases',
  download: 'the new version does not download',
  'own-changes': 'its own changes block the update',
  nodir: 'its weevils folder is gone',
  failed: 'new versions do not start there',
  busy: 'agents never stop working long enough',
  'no-check': 'its update check does not run',
  worktree: 'a copy being worked on (other worktrees)',
  branch: 'a copy being worked on (another branch)',
  nokey: 'no key to check new versions',
}

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const ago = (now: number, t: number) => {
  const d = Math.floor((now - t) / DAY)
  return d >= 2 ? `${d} days` : d === 1 ? '1 day' : `${Math.max(1, Math.floor((now - t) / 3_600_000))} h`
}
/** « 0.4 » for a release, the short commit otherwise (as Settings → Version shows it). */
export function versionName(v?: string): string {
  if (!v) return ''
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(v)
  return m ? (m[3] === '0' ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`) : v.slice(0, 7)
}

export function installRows(records: [string, InstallRecord][], online: Set<string>, now: number): InstallRow[] {
  const rows = records.map(([name, r]): InstallRow => {
    const on = online.has(name)
    const offlineSince = on ? undefined : r.left ?? r.seen ?? r.created
    const rep = r.report
    const words: string[] = []
    let stuck = false
    if (!on && offlineSince && now - offlineSince > OFFLINE_STUCK_MS) {
      stuck = true
      words.push(`offline for ${ago(now, offlineSince)}: it cannot update while off`)
    }
    if (rep?.state === 'stuck') {
      stuck = true
      words.push(`${WHY[rep.why ?? ''] ?? 'not getting new versions'}${rep.since ? ` (since ${day(rep.since)})` : ''}`)
    }
    // Connected and asked, no report: a weevils older than reports, so one that has not updated since they came.
    if (!rep && r.noReport) {
      stuck = true
      words.push('runs a weevils from before 7 Dec 2026: it has not updated since')
    }
    const status = !rep
      ? r.private ? 'keeps its version to itself' : r.noReport ? 'no report (older weevils)' : 'not reported yet'
      : rep.state === 'ok' ? 'up to date'
      : rep.state === 'waiting' ? 'a version waits for their « Update now »' // i18n-ignore: the relay operator's page has no translation tables (link-relay.ts)
      : rep.state === 'off' ? 'updates turned off'
      : rep.state === 'blocked' ? WHY[rep.why ?? ''] ?? 'a copy being worked on'
      : 'stuck'
    return {
      name,
      online: on,
      ...(offlineSince !== undefined ? { offlineSince } : {}),
      ...(rep ? { version: rep.version, channel: rep.channel, ...(rep.updatedAt ? { updatedAt: rep.updatedAt } : {}), ...(rep.checkedAt ? { checkedAt: rep.checkedAt } : {}) } : {}),
      attention: words.join('; '),
      status,
      stuck,
    }
  })
  // What needs a look first, then the most recently seen.
  const seenAt = (x: InstallRow) => (x.online ? now : x.offlineSince ?? 0)
  return rows.sort((a, b) => Number(b.stuck) - Number(a.stuck) || seenAt(b) - seenAt(a) || a.name.localeCompare(b.name))
}

/** A name matches one of the operator's patterns (`mac*,runner-*`): left off the page (test benches, say). */
export function hidden(name: string, patterns: string[]): boolean {
  return patterns.some((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(name))
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page: calm, readable on a phone, no script, no outside resource. */
export function installsHtml(rows: InstallRow[], now: number): string {
  const stuck = rows.filter((r) => r.stuck).length
  const line = (r: InstallRow) => {
    const where = r.online ? 'online now' : r.offlineSince ? `offline since ${day(r.offlineSince)}` : 'never connected'
    const version = r.version ? `${esc(versionName(r.version))}${r.channel === 'edge' ? ' · edge' : ''}` : '—'
    const updated = r.updatedAt ? day(r.updatedAt) : '—'
    return `<tr class="${r.stuck ? 'stuck' : ''}"><td><b>${esc(r.name)}</b><small>${esc(where)}</small></td><td>${version}<small>${esc(r.status)}</small></td><td>${updated}</td></tr>` +
      (r.attention ? `<tr class="why"><td colspan="3">${esc(r.attention)}</td></tr>` : '')
  }
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>weevils installs</title>
<style>body{font:16px/1.45 system-ui,sans-serif;margin:0 auto;max-width:44rem;padding:1.2rem;color:#1d1d1f;background:#fafaf7}
h1{font-size:1.3rem;margin:.2rem 0}p{color:#555;margin:.2rem 0 1rem}table{width:100%;border-collapse:collapse}
th{text-align:left;font-weight:600;color:#666;font-size:.85rem;padding:.4rem .3rem;border-bottom:1px solid #ddd}
td{padding:.55rem .3rem;vertical-align:top;border-bottom:1px solid #eee}td small{display:block;color:#777;font-size:.82rem}
tr.stuck td{background:#fff6e5}tr.why td{background:#fff6e5;color:#7a4b00;font-size:.88rem;padding-top:0;border-bottom:1px solid #eedcb8}
@media (prefers-color-scheme:dark){body{background:#151515;color:#eee}p,td small,th{color:#aaa}td,th{border-color:#333}tr.stuck td,tr.why td{background:#2b2312}tr.why td{color:#f0c674}}</style>
<h1>weevils installs</h1>
<p>${rows.length} install${rows.length === 1 ? '' : 's'} on this relay${stuck ? `, <b>${stuck} need${stuck === 1 ? 's' : ''} a look</b>` : ', all fine'}. Updated ${esc(new Date(now).toISOString().slice(0, 16).replace('T', ' '))} UTC.</p>
<table><tr><th>Install</th><th>Version</th><th>Last update</th></tr>${rows.map(line).join('')}</table>
`
}
