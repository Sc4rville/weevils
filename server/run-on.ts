// « weevils run --on <machine> -- <command> »: one command on any connected machine, straight from weevboss's turn or a
// session, with no session spawned for it. The machines are one pool (2026-12-01: weevboss said « no direct access to
// your PC from the VPS » and started a whole session to open one app there). The main machine passes the command to
// the other machine through the link weevils already has (its local token, the same trust as starting a session there);
// that machine runs it as its user, in its home, with its desktop's display when it has one, so a window opens on its
// screen. The answer comes back when the command ends, or after the wait with what it printed so far: a program that
// keeps running (an app, a server) is left running and its pid said.
import { execFile, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface RunResult {
  /** Exit code; null while it still runs (left running). */
  code: number | null
  out: string
  /** Still running after the wait: its pid, left running. */
  pid?: number
}

export const RUN_WAIT_S = 30
export const RUN_WAIT_MAX_S = 600
const OUT_MAX = 64_000

/** The wait asked, in seconds, kept between 1 and 10 minutes (default 30 s). */
export const runWait = (s: unknown) => {
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), RUN_WAIT_MAX_S) : RUN_WAIT_S
}

/** The desktop session's variables a window needs (Linux): a weevilsd started before the desktop lacks them, the user's
 *  systemd manager has them once the desktop imported them. Only the ones missing here, only these names. */
export const DESKTOP_VARS = ['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE', 'HYPRLAND_INSTANCE_SIGNATURE', 'SWAYSOCK', 'XAUTHORITY']

export function desktopEnv(shown: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of shown.split('\n')) {
    const i = line.indexOf('=')
    if (i <= 0) continue
    const k = line.slice(0, i)
    if (DESKTOP_VARS.includes(k) && !env[k]) out[k] = line.slice(i + 1)
  }
  return out
}

const userManagerEnv = () =>
  new Promise<string>((resolve) => {
    if (process.platform !== 'linux') return resolve('')
    execFile('systemctl', ['--user', 'show-environment'], { timeout: 3000 }, (e, stdout) => resolve(e ? '' : String(stdout)))
  })

/** Runs the command here (a login shell, in the home folder), waits up to `waitS` seconds. Its output goes to a file in
 *  `dir`, never a pipe: a program left running keeps writing there instead of dying on a closed pipe. */
export async function runHere(cmd: string, dir: string, waitS = RUN_WAIT_S, extraEnv?: Record<string, string>): Promise<RunResult> {
  const env = { ...process.env, ...(extraEnv ?? desktopEnv(await userManagerEnv())) }
  const shell = process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  // Yesterday's outputs go.
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f)
    try {
      if (Date.now() - fs.statSync(p).mtimeMs > 86_400_000) fs.rmSync(p, { force: true })
    } catch {
      /* gone meanwhile */
    }
  }
  const file = path.join(dir, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.log`)
  const fd = fs.openSync(file, 'a', 0o600)
  const read = () => {
    try {
      const b = fs.readFileSync(file)
      return b.length > OUT_MAX ? `${b.subarray(0, OUT_MAX).toString('utf8')}\n[…cut]` : b.toString('utf8')
    } catch {
      return ''
    }
  }
  return new Promise((resolve) => {
    let done = false
    const child = spawn(shell, ['-lc', cmd], { cwd: os.homedir(), env, stdio: ['ignore', fd, fd], detached: true })
    fs.closeSync(fd)
    const finish = (r: Omit<RunResult, 'out'>, extra = '') => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ ...r, out: read() + extra })
      if (r.code !== null) fs.rmSync(file, { force: true })
    }
    child.on('error', (e) => finish({ code: 127 }, `${e.message}\n`))
    child.on('exit', (code, signal) => finish({ code: code ?? (signal ? 128 : 1) }))
    // Still running after the wait: left running on its own (an app, a server), never killed for having lasted.
    const timer = setTimeout(() => {
      child.unref()
      finish({ code: null, pid: child.pid })
    }, waitS * 1000)
  })
}

/** What the command line prints: the output, then a last line when it did not end well or still runs. */
export function runText(r: RunResult, machine: string): string {
  const tail = r.code === null ? `[still running on ${machine}, pid ${r.pid}: left running]` : r.code !== 0 ? `[exit ${r.code} on ${machine}]` : ''
  return [r.out.replace(/\n+$/, ''), tail].filter(Boolean).join('\n')
}
