import PumpMessages from './i18n/pump.ts'
import { tr } from './i18n.ts'
// Structured Claude sessions (server/claude-pump.mjs): weevilsd's side. Behind WEEVILS_STRUCTURED=1, for NEW Claude
// sessions only; every other session keeps the tmux screen path. If the structured session does not come up, the
// caller falls back to the ordinary tmux launch (see Core.create).
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import type {ClaudeQuotaEvent} from './quota-event.ts'
import { DATA_DIR } from './config.ts'

export const structuredOn = () => process.env.WEEVILS_STRUCTURED === '1'
export const PUMP_DIR = path.join(DATA_DIR, 'pumps')
export const PUMP_SCRIPT = path.join(import.meta.dirname, 'claude-pump.mjs')

export interface PumpState {
  pid: number
  sessionId: string
  ready: boolean
  working: boolean
  queued: number
  /** The messages written to Claude's input while a turn runs, not read yet, in order (absent: an older pump). */
  waiting?: { text: string; at: number }[]
  question: null | { id: string; name: string; question: string; detail?: string; options: { id: string; label: string }[] }
  exited: null | { code: number; at: number }
  /** Only the actual owned child's close event proves a one-shot source has ended. */
  closed?: {event:'close';at:number;pid?:number;code:number|null;signal:string|null}
  result?: {at:number;success:boolean;failed:boolean;kind?:string;text:string;quotaEvent?:ClaudeQuotaEvent}
  at: number
  /** With --include-partial-messages (weevboss's turns started ahead): the words of the text being written. */
  draft?: string
}

/** The pump's last written state, or undefined when it has none (not started, or its file is gone). */
export function pumpState(name: string): PumpState | undefined {
  try { return JSON.parse(fs.readFileSync(path.join(PUMP_DIR, `${name}.json`), 'utf8')) } catch { return undefined }
}

/** One request to the pump over its socket; rejects on any error, never retries (a retry could send twice). */
export function pumpCall(name: string, req: Record<string, unknown>, timeoutMs = 5000): Promise<PumpState> {
  return new Promise((resolve, reject) => {
    const c = net.createConnection(path.join(PUMP_DIR, `${name}.sock`))
    let out = ''
    const timer = setTimeout(() => { c.destroy(); reject(new Error(tr(PumpMessages).noAnswer)) }, timeoutMs)
    c.on('connect', () => c.write(JSON.stringify(req) + '\n'))
    c.on('data', (d) => { out += d })
    c.on('error', (e) => { clearTimeout(timer); reject(e) })
    c.on('end', () => {
      clearTimeout(timer)
      try {
        const r = JSON.parse(out)
        if (r.ok) resolve(r.state)
        else reject(new Error(r.error || 'refused'))
      } catch { reject(new Error(tr(PumpMessages).invalidAnswer)) }
    })
  })
}

/** The pane command for a structured Claude session; the first message goes through a file (no length or quoting limit). */
export function pumpCommand(name: string, claudeArgs: string[], first?: string): string[] {
  fs.mkdirSync(PUMP_DIR, { recursive: true, mode: 0o700 })
  let firstFile = '-'
  if (first?.trim()) {
    firstFile = path.join(PUMP_DIR, `${name}.first`)
    fs.writeFileSync(firstFile, first, { mode: 0o600 })
  }
  return [process.execPath, PUMP_SCRIPT, PUMP_DIR, name, firstFile, '--', ...claudeArgs, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio']
}

/** Waits until the pump says Claude answered its handshake; false after the deadline or if it exited. */
export async function pumpReady(name: string, deadlineMs = 20_000): Promise<boolean> {
  const end = Date.now() + deadlineMs
  while (Date.now() < end) {
    const s = pumpState(name)
    if (s?.exited) return false
    if (s?.ready) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

/** True while this pid is a running claude-pump (on Linux the command line is checked too: a pid can be reused). */
export function pumpAlive(pid: number | undefined): boolean {
  if (!pid || pid <= 0) return false
  try { process.kill(pid, 0) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EPERM') return false }
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('claude-pump') } catch { return true /* no /proc (a Mac): kill(0) said alive */ }
}

/** Leftover files of a pump whose pane is gone. Never those of a pump still running: removing its socket would leave a
 * live session unreachable (21/11: a tmux listing that failed under load looked like « every pane gone »). Returns
 * whether the files were removed. */
export function pumpForget(name: string): boolean {
  const st = pumpState(name)
  if (st && !st.exited && pumpAlive(st.pid)) {
    console.error(`[structured] ${name}: pane not listed but its pump (pid ${st.pid}) still runs, files kept`)
    return false
  }
  for (const ext of ['json', 'sock', 'first']) try { fs.unlinkSync(path.join(PUMP_DIR, `${name}.${ext}`)) } catch { /* already gone */ }
  return true
}
