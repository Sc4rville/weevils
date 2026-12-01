// A machine's screen in Your factory (factory.tsx MachineOverview): the one sentence at its top. Read from what the
// machine measures now (processor, memory, disk), the sessions at work on it and whether it answers; never guessed,
// never a figure it did not give. Its first words are the news (shown in the app's living colour), the rest says why
// or what to do. The order is the order of what matters: off, away, can't work, nearly full, busy, calm.
import type { MachineAway } from '../../shared/api.ts'

export interface MachineNow {
  online: boolean
  off: boolean
  /** weevboss runs on it. */
  here: boolean
  kind: 'pc' | 'server' | null
  away?: MachineAway
  claude?: { installed: boolean; logged: boolean }
  /** Sessions at work on it now. */
  working: number
  /** Percentages, 0 to 100 (absent: not measured). */
  cpu?: number
  mem?: number
  disk?: number
  /** Disk left, in bytes (absent: not measured). */
  diskFree?: number
}

export type LineTone = 'calm' | 'busy' | 'warn' | 'crit' | 'away'
export interface MachineLine {
  /** The news, in the living colour. */
  hot: string
  /** Why, or what to do: may be empty. */
  rest: string
  tone: LineTone
}

const GB = 1024 ** 3
const gb = (b: number) => (b >= 10 * GB ? `${Math.round(b / GB)} GB` : `${(b / GB).toFixed(1)} GB`)
const sessions = (n: number) => (n === 1 ? '1 session' : `${n} sessions`)
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** « since 14:03 » today, « since yesterday », « for 3 days ». */
function since(t: number, now: number): string {
  const days = Math.floor((now - t) / 86_400_000)
  if (days >= 2) return `for ${days} days`
  return new Date(t).toDateString() === new Date(now).toDateString() ? `since ${clock(t)}` : 'since yesterday'
}

export function machineLine(m: MachineNow, now = Date.now()): MachineLine {
  if (m.off) return { hot: 'Turned off.', rest: 'Nothing new starts here until you switch it back on.', tone: 'away' }
  if (!m.online && !m.here) {
    const a = m.away
    if (a?.why === 'joining') return { hot: 'Being plugged in…', rest: 'It shows up here as soon as its install ends.', tone: 'away' }
    if (a?.why === 'failed') return { hot: 'Its install stopped.', rest: a.detail ? `${a.detail}` : 'Its line, pasted on it again, picks up where it stopped.', tone: 'warn' }
    const asleep = m.kind === 'server' ? 'Not answering' : 'Asleep'
    const when = a?.since ? ` ${since(a.since, now)}` : ''
    return { hot: `${asleep}${when}.`, rest: m.kind === 'server' ? 'Its conversations stay readable here; work resumes once it answers again.' : 'Its conversations stay readable here; it comes back when the computer wakes up.', tone: 'away' }
  }
  if (!m.here && m.claude && !m.claude.logged) return { hot: m.claude.installed ? 'Claude isn’t signed in here.' : 'Claude Code isn’t here yet.', rest: 'Until it is, no work can start on this machine.', tone: 'warn' }
  const busy = m.working > 0
  const free = m.diskFree != null ? `${gb(m.diskFree)} left` : ''
  if (m.disk != null && m.disk >= 92) return { hot: 'Disk almost full.', rest: `${free || `${m.disk}% used`}: clear old builds and caches before it stops your sessions.`, tone: 'crit' }
  if (m.mem != null && m.mem >= 90) return { hot: 'Memory is tight.', rest: busy ? `${m.mem}% used with ${sessions(m.working)} running: close the ones you’re done with.` : `${m.mem}% used with nothing of yours at work: something else is holding it.`, tone: 'crit' }
  if (m.cpu != null && m.cpu >= 90) return { hot: 'Running hot.', rest: busy ? `${m.cpu}% of its processor, ${sessions(m.working)} at work: new work may wait a little.` : `${m.cpu}% of its processor, none of it your sessions.`, tone: 'warn' }
  const full = Math.max(m.cpu ?? 0, m.mem ?? 0)
  if (busy) {
    const room = m.cpu == null && m.mem == null ? '' : full >= 75 ? `Getting full at ${full}%: the next jobs may go elsewhere.` : 'Plenty of room left for more.'
    return { hot: `Busy with ${sessions(m.working)}.`, rest: room, tone: 'busy' }
  }
  if (m.disk != null && m.disk >= 85) return { hot: 'Calm, but the disk is filling.', rest: `${free || `${m.disk}% used`}: worth a clean-up soon.`, tone: 'warn' }
  const memFree = m.mem != null ? `${100 - m.mem}% of its memory free` : ''
  return { hot: 'Calm and ready.', rest: ['Nothing running', memFree].filter(Boolean).join(', ') + '.', tone: 'calm' }
}
