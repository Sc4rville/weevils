// The commands server/install.sh copies into ~/.local/bin (`weevils`, from server/weevils-cli; `weevils-hook`, from
// server/hook.sh) are refreshed by weevilsd itself when it starts, from the code it runs: a restart or an update then
// always brings the command up to date with the server (a new subcommand like `weevils talk` works at once), on every
// install, without a re-run of the installer.
//
// Only a copy this install made is rewritten: the file must exist and point to this server's port (the installer writes
// the port in it). A test copy on another port, under the same user, leaves the person's real command alone.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

interface Copy { src: string; dest: string; variable: string; fallback: number; port: number }

/** The installer's `sed "s/VAR:-fallback/VAR:-port/"`: the first match on each line. */
export const withPort = (text: string, variable: string, fallback: number, port: number) => {
  const from = `${variable}:-${fallback}`
  return text.split('\n').map((l) => l.replace(from, `${variable}:-${port}`)).join('\n')
}

/** 'updated' when the copy was rewritten, 'same' when it already matched, 'skipped' when it is not this install's. */
export function refreshCopy(c: Copy): 'updated' | 'same' | 'skipped' {
  let now: string
  try {
    now = fs.readFileSync(c.dest, 'utf8')
  } catch {
    return 'skipped'
  }
  if (!now.includes(`${c.variable}:-${c.port}`)) return 'skipped'
  const want = withPort(fs.readFileSync(c.src, 'utf8'), c.variable, c.fallback, c.port)
  if (want === now) return 'same'
  fs.writeFileSync(`${c.dest}.tmp`, want, { mode: 0o755 })
  fs.chmodSync(`${c.dest}.tmp`, 0o755)
  fs.renameSync(`${c.dest}.tmp`, c.dest)
  return 'updated'
}

/** At start: the `weevils` command and the session hook, from this checkout. Never throws. */
export function refreshCommands(o: { repo: string; port: number; hookPort: number; binDir?: string }): string[] {
  const bin = o.binDir ?? path.join(process.env.HOME || os.homedir(), '.local', 'bin')
  const copies: Copy[] = [
    { src: path.join(o.repo, 'server', 'weevils-cli'), dest: path.join(bin, 'weevils'), variable: 'WEEVILS_PORT', fallback: 4179, port: o.port },
    { src: path.join(o.repo, 'server', 'hook.sh'), dest: path.join(bin, 'weevils-hook'), variable: 'WEEVILS_HOOK_PORT', fallback: 4180, port: o.hookPort },
  ]
  const updated: string[] = []
  for (const c of copies) {
    try {
      if (refreshCopy(c) === 'updated') updated.push(path.basename(c.dest))
    } catch (e) {
      console.error(`[commands] ${path.basename(c.dest)} not refreshed (${(e as Error).message})`) // i18n-ignore: server log
    }
  }
  return updated
}
