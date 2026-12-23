// Only the daemon may acquire. CLI tools also load config.ts. No tool starts an election.
// Restore while the daemon is stopped, before any store or access credential is opened.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LEASE_MS, MARGIN_MS } from './lead-lease.ts'
import type { Ticket } from './lead-vault.ts'

export const sharedSetting = /^WEEVILS_(USER_NAME|LANG|THREADS|PUBLIC_URL|LINK_(HANDLE|TOKEN(?:_ALT)?|RELAY(?:_ALT)?)|GH_OWNER|OWN_NAME|PROVIDER|QUICK_MODEL|TTS_(RATE|VOICE_EN|VOICE_FR)|BOSS_PROACTIVE|SPEED_MODE|DONE_AFTER_MIN|KILL_AFTER_MIN|SHIPPED_BRANCHES)$/

export function acquire(data: string, me: string): Ticket | null {
  if (process.argv[1] !== fileURLToPath(new URL('./index.ts', import.meta.url))) return null
  const candidate = path.join(data, 'lead/candidate')
  if (!fs.existsSync(candidate)) return null
  try {
    const attempt = JSON.parse(fs.readFileSync(candidate, 'utf8'))
    fs.unlinkSync(candidate)
    if (attempt.me !== me || !/^[a-f0-9]{40}$/.test(attempt.tip)) return null
    const worker = fileURLToPath(new URL('./lead-vault.ts', import.meta.url))
    const result = execFileSync(process.execPath, [worker, 'take', attempt.tip, me], {
      encoding: 'utf8', timeout: 1_800_000, stdio: ['ignore', 'pipe', 'inherit'],
    })
    const t = JSON.parse(result) as Ticket
    if (t.holder === me && Date.now() < t.asked + LEASE_MS - MARGIN_MS) return t
  } catch { console.warn('[fleet] promotion refused') }
  return null
}
