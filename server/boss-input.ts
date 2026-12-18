import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
/** Deliver the full bounded boss context on initial Codex launches without clipping it to tmux's argv limit. */
export function bossInput(command: string[], dir: string): string[] {
  if (!command.length) return command
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = path.join(dir, `${crypto.randomUUID()}.txt`)
  fs.writeFileSync(file, command.at(-1)!, { mode: 0o600 })
  // Only this fixed program is interpreted by a shell. File contents remain one quoted argv value.
  return ['bash', '-c', 'f=$1; shift; text=$(cat -- "$f") || exit; exec "$@" "$text"', 'weevboss-input', file, ...command.slice(0, -1)]
}
